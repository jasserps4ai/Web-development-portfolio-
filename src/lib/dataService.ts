import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  INITIAL_BITE_MENU,
  INITIAL_BOOKIFY_SERVICES,
  INITIAL_CAREERLY_JOBS,
  INITIAL_ELECTROVA_PRODUCTS,
  INITIAL_NEXORA_COURSES,
  type AppId,
  type BiteMenuItem,
  type BookifyService,
  type CareerlyJob,
  type ElectrovaProduct,
  type NexoraCourse,
} from '../shared/catalog';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export interface OrderRecord {
  id: string;
  app: 'electrova' | 'bite';
  ownerId: string;
  itemCount: number;
  itemsSummary: string;
  subtotalCents: number;
  taxCents: number;
  shippingCents: number;
  totalCents: number;
  status: 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled';
  paymentMode: 'simulated_card' | 'simulated_credits';
  notes: string;
  verificationHash: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BookingRecord {
  id: string;
  ownerId: string;
  serviceId: string;
  serviceTitle: string;
  specialist: string;
  slotDate: string;
  slotTime: string;
  priceCents: number;
  status: 'confirmed' | 'rescheduled' | 'completed' | 'cancelled';
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EnrollmentRecord {
  id: string;
  ownerId: string;
  courseId: string;
  courseTitle: string;
  completedLessons: number;
  totalLessons: number;
  status: 'active' | 'completed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface JobApplicationRecord {
  id: string;
  ownerId: string;
  jobId: string;
  jobTitle: string;
  candidateName: string;
  coverNote: string;
  cvObjectKey: string;
  cvMimeType: 'application/pdf';
  cvSizeBytes: number;
  status: 'submitted' | 'reviewing' | 'interview' | 'rejected' | 'hired';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  app: AppId | 'suite';
  action: string;
  targetPath: string;
  severity: 'info' | 'warning' | 'critical';
  outcome: 'allowed' | 'denied';
  detail: string;
  createdAt?: Timestamp;
}

export async function recordAuditEvent(params: {
  app: AppId | 'suite';
  action: string;
  targetPath: string;
  severity: 'info' | 'warning' | 'critical';
  outcome: 'allowed' | 'denied';
  detail: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await addDoc(collection(db, 'audit_logs'), {
      actorId: uid,
      app: params.app,
      action: params.action.slice(0, 80),
      targetPath: params.targetPath.slice(0, 160),
      severity: params.severity,
      outcome: params.outcome,
      detail: params.detail.slice(0, 260),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit telemetry if user lacks verified email claim or is offline.
  }
}

export async function fetchCatalogOrFallback<T extends { id: string }>(
  collectionName: string,
  fallback: T[],
): Promise<{ items: T[]; source: 'firestore' | 'preview' }> {
  try {
    const snap = await getDocs(query(collection(db, collectionName), limit(50)));
    if (snap.empty) {
      return { items: fallback, source: 'preview' };
    }
    const items = snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id } as T));
    return { items, source: 'firestore' };
  } catch {
    return { items: fallback, source: 'preview' };
  }
}

export async function seedAllCatalogsOnce(): Promise<number> {
  let written = 0;
  const writeGroup = async (col: string, rows: Array<{ id: string } & Record<string, unknown>>) => {
    for (const row of rows.slice(0, 10)) {
      const ref = doc(db, col, row.id);
      const exists = await getDoc(ref);
      if (!exists.exists()) {
        await setDoc(ref, {
          ...row,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        written += 1;
      }
    }
  };

  try {
    await writeGroup(
      'electrova_products',
      INITIAL_ELECTROVA_PRODUCTS.map((p) => ({ ...p })),
    );
    await writeGroup(
      'bookify_services',
      INITIAL_BOOKIFY_SERVICES.map((s) => ({ ...s })),
    );
    await writeGroup(
      'nexora_courses',
      INITIAL_NEXORA_COURSES.map((c) => ({ ...c })),
    );
    await writeGroup(
      'careerly_jobs',
      INITIAL_CAREERLY_JOBS.map((j) => ({ ...j })),
    );
    await writeGroup(
      'bite_menu',
      INITIAL_BITE_MENU.map((m) => ({ ...m })),
    );
    await recordAuditEvent({
      app: 'suite',
      action: 'catalog_seed',
      targetPath: 'all_catalogs',
      severity: 'info',
      outcome: 'allowed',
      detail: `Seeded ${written} missing catalog records.`,
    });
    return written;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'catalogs');
  }
}

export async function upsertCatalogItem<T extends { id: string }>(
  collectionName: string,
  item: T,
  isNew: boolean,
  app: AppId,
): Promise<void> {
  const path = `${collectionName}/${item.id}`;
  try {
    const ref = doc(db, collectionName, item.id);
    if (isNew) {
      await setDoc(ref, {
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, ...updates } = item;
      void _id;
      await updateDoc(ref, {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditEvent({
      app,
      action: isNew ? 'catalog_create' : 'catalog_update',
      targetPath: path,
      severity: 'info',
      outcome: 'allowed',
      detail: `${isNew ? 'Created' : 'Updated'} item ${item.id}.`,
    });
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeCatalogItem(
  collectionName: string,
  id: string,
  app: AppId,
): Promise<void> {
  const path = `${collectionName}/${id}`;
  try {
    await deleteDoc(doc(db, collectionName, id));
    await recordAuditEvent({
      app,
      action: 'catalog_delete',
      targetPath: path,
      severity: 'warning',
      outcome: 'allowed',
      detail: `Deleted catalog record ${id}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrder(
  payload: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const path = 'orders';
  try {
    const ref = await addDoc(collection(db, path), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditEvent({
      app: payload.app,
      action: 'order_create',
      targetPath: `${path}/${ref.id}`,
      severity: 'info',
      outcome: 'allowed',
      detail: `Server-verified simulated order (${payload.itemCount} items).`,
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOrders(
  app: 'electrova' | 'bite',
  isAdmin: boolean,
): Promise<OrderRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'orders';
  try {
    const q = isAdmin
      ? query(collection(db, path), where('app', '==', app), limit(50))
      : query(collection(db, path), where('ownerId', '==', uid), where('app', '==', app), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderRecord['status'],
  app: 'electrova' | 'bite',
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), { status, updatedAt: serverTimestamp() });
    await recordAuditEvent({
      app,
      action: 'order_status_update',
      targetPath: path,
      severity: status === 'cancelled' ? 'warning' : 'info',
      outcome: 'allowed',
      detail: `Updated order status to ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createBooking(
  payload: Omit<BookingRecord, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const path = 'bookings';
  try {
    const ref = await addDoc(collection(db, path), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditEvent({
      app: 'bookify',
      action: 'booking_create',
      targetPath: `${path}/${ref.id}`,
      severity: 'info',
      outcome: 'allowed',
      detail: `Booked ${payload.serviceTitle} on ${payload.slotDate} ${payload.slotTime}.`,
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchBookings(isAdmin: boolean): Promise<BookingRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'bookings';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookingRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateBookingStatus(
  bookingId: string,
  status: BookingRecord['status'],
  extra?: { slotDate?: string; slotTime?: string },
): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      status,
      ...(extra ?? {}),
      updatedAt: serverTimestamp(),
    });
    await recordAuditEvent({
      app: 'bookify',
      action: 'booking_update',
      targetPath: path,
      severity: 'info',
      outcome: 'allowed',
      detail: `Booking changed to ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function enrollInCourse(course: NexoraCourse): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');
  const path = 'enrollments';
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      courseId: course.id,
      courseTitle: course.title,
      completedLessons: 1,
      totalLessons: course.lessonCount,
      status: course.lessonCount <= 1 ? 'completed' : 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditEvent({
      app: 'nexora',
      action: 'course_enroll',
      targetPath: `${path}/${ref.id}`,
      severity: 'info',
      outcome: 'allowed',
      detail: `Enrolled in ${course.title}.`,
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchEnrollments(isAdmin: boolean): Promise<EnrollmentRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'enrollments';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EnrollmentRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateEnrollmentProgress(
  enrollmentId: string,
  completedLessons: number,
  totalLessons: number,
): Promise<void> {
  const path = `enrollments/${enrollmentId}`;
  const clamped = Math.max(0, Math.min(totalLessons, completedLessons));
  const status = clamped >= totalLessons ? 'completed' : 'active';
  try {
    await updateDoc(doc(db, 'enrollments', enrollmentId), {
      completedLessons: clamped,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createApplication(
  payload: Omit<JobApplicationRecord, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const path = 'applications';
  try {
    const ref = await addDoc(collection(db, path), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditEvent({
      app: 'careerly',
      action: 'application_submit',
      targetPath: `${path}/${ref.id}`,
      severity: 'info',
      outcome: 'allowed',
      detail: `Submitted application for ${payload.jobTitle} with validated CV key.`,
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchApplications(isAdmin: boolean): Promise<JobApplicationRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'applications';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<JobApplicationRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateApplicationStatus(
  applicationId: string,
  status: JobApplicationRecord['status'],
): Promise<void> {
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditEvent({
      app: 'careerly',
      action: 'application_status_update',
      targetPath: path,
      severity: 'info',
      outcome: 'allowed',
      detail: `Updated application status to ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAuditLogs(): Promise<AuditLogRecord[]> {
  const path = 'audit_logs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export type { ElectrovaProduct, BookifyService, NexoraCourse, CareerlyJob, BiteMenuItem };
