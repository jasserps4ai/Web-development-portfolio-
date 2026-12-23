import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ADMIN_BOOTSTRAP_EMAIL, type UserRole } from '../shared/catalog';
import { auth, db, googleProvider, testConnection } from '../lib/firebase';
import { recordAuditEvent } from '../lib/dataService';

interface AuthContextValue {
  user: User | null;
  role: UserRole;
  authReady: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  emailVerified: boolean;
  dbConnected: boolean;
  signInWithGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  refreshRole: () => Promise<void>;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with that email already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 8 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before retrying.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In or enable the provider under Authentication -> Sign-in method.';
    default:
      return 'Authentication could not be completed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('customer');
  const [authReady, setAuthReady] = useState(false);
  const [dbConnected, setDbConnected] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const syncUserRecord = useCallback(async (u: User) => {
    try {
      const profileRef = doc(db, 'users', u.uid);
      const profileSnap = await getDoc(profileRef);
      if (!profileSnap.exists()) {
        await setDoc(profileRef, {
          uid: u.uid,
          displayName: (u.displayName || u.email?.split('@')[0] || 'Member').slice(0, 80),
          role: 'customer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (u.email) {
        const piiRef = doc(db, 'users', u.uid, 'private', 'info');
        await setDoc(
          piiRef,
          {
            uid: u.uid,
            email: u.email.slice(0, 160),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }
    } catch {
      // Unverified email users may be restricted from profile writes by rules until verified.
    }
  }, []);

  const resolveUserRole = useCallback(async (u: User | null): Promise<UserRole> => {
    if (!u) return 'customer';
    if (u.emailVerified && u.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL) {
      return 'admin';
    }
    try {
      const adminSnap = await getDoc(doc(db, 'admins', u.uid));
      if (adminSnap.exists()) {
        const data = adminSnap.data();
        if (data.role === 'admin' || data.role === 'staff') {
          return data.role;
        }
      }
    } catch {
      return 'customer';
    }
    return 'customer';
  }, []);

  useEffect(() => {
    let active = true;
    testConnection().then((ok) => {
      if (active) setDbConnected(ok);
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      if (nextUser) {
        const resolved = await resolveUserRole(nextUser);
        if (active) setRole(resolved);
        void syncUserRecord(nextUser);
      } else {
        setRole('customer');
      }
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [resolveUserRole, syncUserRecord]);

  const signInWithGoogle = useCallback(async () => {
    const res = await signInWithPopup(auth, googleProvider);
    const resolved = await resolveUserRole(res.user);
    setRole(resolved);
    setAuthModalOpen(false);
    await recordAuditEvent({
      app: 'suite',
      action: 'auth_google_signin',
      targetPath: `users/${res.user.uid}`,
      severity: 'info',
      outcome: 'allowed',
      detail: 'Authenticated via Google popup.',
    });
  }, [resolveUserRole]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      const res = await signInWithEmailAndPassword(auth, email.trim(), password);
      const resolved = await resolveUserRole(res.user);
      setRole(resolved);
      setAuthModalOpen(false);
    },
    [resolveUserRole],
  );

  const registerEmail = useCallback(async (name: string, email: string, password: string) => {
    const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(res.user, { displayName: name.trim().slice(0, 80) });
    await sendEmailVerification(res.user);
    setRole('customer');
    setAuthModalOpen(false);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    if (auth.currentUser) {
      await recordAuditEvent({
        app: 'suite',
        action: 'auth_signout',
        targetPath: `users/${auth.currentUser.uid}`,
        severity: 'info',
        outcome: 'allowed',
        detail: 'User signed out cleanly.',
      });
    }
    await signOut(auth);
    setRole('customer');
  }, []);

  const refreshRole = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      const resolved = await resolveUserRole(auth.currentUser);
      setRole(resolved);
    }
  }, [resolveUserRole]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role,
      authReady,
      isAdmin: role === 'admin',
      isStaff: role === 'staff' || role === 'admin',
      emailVerified: Boolean(user?.emailVerified),
      dbConnected,
      signInWithGoogle,
      signInEmail,
      registerEmail,
      resetPassword,
      resendVerification,
      logout,
      refreshRole,
      authModalOpen,
      openAuthModal: () => setAuthModalOpen(true),
      closeAuthModal: () => setAuthModalOpen(false),
    }),
    [
      user,
      role,
      authReady,
      dbConnected,
      signInWithGoogle,
      signInEmail,
      registerEmail,
      resetPassword,
      resendVerification,
      logout,
      refreshRole,
      authModalOpen,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
