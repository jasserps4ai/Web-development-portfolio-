import { useEffect, useState, type FormEvent } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Lock, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { stripDangerousHtml } from '../shared/security';
import { NoticeBanner, StatusText } from './ui/Primitives';

export function AccountProfilePanel() {
  const { user, role, emailVerified } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName || user.email?.split('@')[0] || '');
    const load = async () => {
      try {
        const [pubSnap, piiSnap] = await Promise.all([
          getDoc(doc(db, 'users', user.uid)),
          getDoc(doc(db, 'users', user.uid, 'private', 'info')),
        ]);
        if (pubSnap.exists() && typeof pubSnap.data().displayName === 'string') {
          setDisplayName(pubSnap.data().displayName);
        }
        if (piiSnap.exists()) {
          const data = piiSnap.data();
          if (typeof data.phone === 'string') setPhone(data.phone);
          if (typeof data.address === 'string') setAddress(data.address);
        }
      } catch {
        // Keep defaults if offline or unverified
      }
    };
    void load();
  }, [user]);

  if (!user) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const safeName = stripDangerousHtml(displayName).slice(0, 80);
      const safePhone = stripDangerousHtml(phone).slice(0, 32);
      const safeAddress = stripDangerousHtml(address).slice(0, 240);

      await updateDoc(doc(db, 'users', user.uid), {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });

      await setDoc(
        doc(db, 'users', user.uid, 'private', 'info'),
        {
          uid: user.uid,
          email: (user.email || '').slice(0, 160),
          phone: safePhone,
          address: safeAddress,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      setNotice({ msg: 'Profile and isolated private contact details saved.', tone: 'success' });
    } catch {
      setNotice({
        msg: 'Could not save profile changes. Ensure your email is verified.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-white/10">
        <div>
          <h3 className="text-base font-semibold text-white inline-flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--app-accent)]" />
            <span>Account & Isolated Contact Details</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Phone and delivery address are stored in a separate private subdocument readable only by you and admins.
          </p>
        </div>
        <StatusText
          label={`${role} · ${emailVerified ? 'verified' : 'unverified'}`}
          tone={emailVerified ? 'positive' : 'warning'}
        />
      </div>

      {notice && <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="acc-name" className="text-xs text-slate-300">Display name</label>
          <input
            id="acc-name"
            required
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="acc-phone" className="text-xs text-slate-300">Private phone</label>
          <input
            id="acc-phone"
            maxLength={32}
            placeholder="+1 555 0100"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
          <label htmlFor="acc-address" className="text-xs text-slate-300">Private address</label>
          <input
            id="acc-address"
            maxLength={240}
            placeholder="Street, city, postal code"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 pt-1">
        <span className="text-xs text-slate-500">Email: {user.email || 'Unavailable'}</span>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--app-accent)] text-slate-950 text-xs font-medium hover:opacity-90 disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Private Profile'}</span>
        </button>
      </div>
    </form>
  );
}
