import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, Clock, Search } from 'lucide-react';
import {
  AVAILABLE_TIME_SLOTS,
  INITIAL_BOOKIFY_SERVICES,
  SUITE_IMAGES,
  type BookifyService,
} from '../shared/catalog';
import { formatCurrency, serviceFormSchema, slugifySafeId, stripDangerousHtml } from '../shared/security';
import {
  createBooking,
  fetchBookings,
  fetchCatalogOrFallback,
  removeCatalogItem,
  updateBookingStatus,
  upsertCatalogItem,
  type BookingRecord,
} from '../lib/dataService';
import { useAuth } from '../context/AuthContext';
import { EmptyState, NoticeBanner, SafeImage, StatusText } from '../components/ui/Primitives';
import { AccountProfilePanel } from '../components/AccountProfilePanel';

const CATEGORIES = ['All', 'Security', 'Wellness', 'Architecture', 'Strategy'] as const;

export function BookifyApp({ activeTab }: { activeTab: 'explore' | 'dashboard' | 'admin' }) {
  const { user, isAdmin, emailVerified, openAuthModal } = useAuth();
  const [services, setServices] = useState<BookifyService[]>(INITIAL_BOOKIFY_SERVICES);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [selectedService, setSelectedService] = useState<BookifyService | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<BookingRecord | null>(null);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [slotDate, setSlotDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [slotTime, setSlotTime] = useState<string>(AVAILABLE_TIME_SLOTS[1]);
  const [notes, setNotes] = useState('');
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Security' as BookifyService['category'],
    durationMinutes: '60',
    priceDollars: '250',
    specialist: '',
    summary: '',
  });

  useEffect(() => {
    fetchCatalogOrFallback<BookifyService>('bookify_services', INITIAL_BOOKIFY_SERVICES).then(
      ({ items }) => setServices(items),
    );
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchBookings(isAdmin)
      .then(setBookings)
      .catch(() => setBookings([]));
  }, [user, isAdmin, activeTab]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      const catOk = category === 'All' || s.category === category;
      const qOk =
        !q ||
        s.title.toLowerCase().includes(q) ||
        s.specialist.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [services, category, search]);

  const takenSlots = useMemo(
    () =>
      new Set(
        bookings
          .filter(
            (b) =>
              b.status !== 'cancelled' &&
              b.slotDate === slotDate &&
              b.id !== rescheduleTarget?.id,
          )
          .map((b) => b.slotTime),
      ),
    [bookings, slotDate, rescheduleTarget],
  );

  const handleBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    if (!user) {
      openAuthModal();
      return;
    }
    if (!emailVerified) {
      setNotice({ msg: 'Please verify your email before confirming a booking.', tone: 'error' });
      return;
    }
    if (takenSlots.has(slotTime)) {
      setNotice({ msg: 'That time slot is already reserved. Please pick another.', tone: 'error' });
      return;
    }
    try {
      await createBooking({
        ownerId: user.uid,
        serviceId: selectedService.id,
        serviceTitle: selectedService.title,
        specialist: selectedService.specialist,
        slotDate,
        slotTime,
        priceCents: selectedService.priceCents,
        status: 'confirmed',
        notes: stripDangerousHtml(notes).slice(0, 300),
      });
      setSelectedService(null);
      setNotes('');
      setNotice({ msg: `Reserved ${selectedService.title} for ${slotDate} at ${slotTime}.`, tone: 'success' });
      const next = await fetchBookings(isAdmin);
      setBookings(next);
    } catch {
      setNotice({ msg: 'Unable to save reservation. Verify account access.', tone: 'error' });
    }
  };

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (takenSlots.has(slotTime)) {
      setNotice({ msg: 'Selected time slot is unavailable.', tone: 'error' });
      return;
    }
    try {
      await updateBookingStatus(rescheduleTarget.id, 'rescheduled', { slotDate, slotTime });
      setBookings((prev) =>
        prev.map((x) =>
          x.id === rescheduleTarget.id ? { ...x, status: 'rescheduled', slotDate, slotTime } : x,
        ),
      );
      setRescheduleTarget(null);
      setNotice({ msg: `Rescheduled reservation to ${slotDate} at ${slotTime}.`, tone: 'success' });
    } catch {
      setNotice({ msg: 'Unable to reschedule this reservation.', tone: 'error' });
    }
  };

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const parsed = serviceFormSchema.safeParse({
      title: form.title,
      category: form.category,
      durationMinutes: Number(form.durationMinutes),
      priceDollars: Number(form.priceDollars),
      specialist: form.specialist,
      summary: form.summary,
    });
    if (!parsed.success) {
      setNotice({ msg: 'Invalid service details provided.', tone: 'error' });
      return;
    }
    const id = editingServiceId ?? `bk-${slugifySafeId(parsed.data.title)}`;
    const item: BookifyService = {
      id,
      title: parsed.data.title,
      category: parsed.data.category,
      durationMinutes: parsed.data.durationMinutes,
      priceCents: Math.round(parsed.data.priceDollars * 100),
      specialist: parsed.data.specialist,
      summary: parsed.data.summary,
    };
    try {
      await upsertCatalogItem('bookify_services', item, !editingServiceId, 'bookify');
      setServices((prev) =>
        editingServiceId ? prev.map((s) => (s.id === id ? item : s)) : [item, ...prev],
      );
      setEditingServiceId(null);
      setForm({ title: '', category: 'Security', durationMinutes: '60', priceDollars: '250', specialist: '', summary: '' });
      setNotice({ msg: `Saved service ${item.title}.`, tone: 'success' });
    } catch {
      setNotice({ msg: 'Permission denied saving service.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-10 animate-enter">
      {notice && <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />}

      {activeTab === 'explore' && (
        <div className="space-y-12 rounded-[36px] bg-sanctuary-glow border border-amber-200/15 p-6 sm:p-10">
          {/* Centered Luxury Architectural Arch Hero */}
          <section className="max-w-4xl mx-auto text-center space-y-6">
            <p className="text-xs tracking-[0.25em] uppercase text-amber-300/90">
              Private Sanctuary · Architectural Reservations
            </p>
            <h1 className="font-serif-luxury text-5xl sm:text-6xl xl:text-7xl font-semibold leading-[0.98] text-amber-50">
              Unhurried time in quiet spaces.
            </h1>
            <p className="text-sm sm:text-base text-amber-100/65 max-w-xl mx-auto leading-relaxed">
              Choose an hourly sanctuary slot directly along today’s timeline and reserve private consultations with zero double-booking.
            </p>

            {/* Giant Organic Archway Image */}
            <div className="relative mx-auto max-w-3xl h-72 sm:h-96 rounded-t-[200px] rounded-b-[28px] overflow-hidden border border-amber-200/20 shadow-2xl">
              <SafeImage
                src={SUITE_IMAGES.bookifyHero}
                alt="BOOKIFY curved glass executive pavilion at dusk"
                fallbackTitle="BOOKIFY Pavilion"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0e0b07] via-transparent to-transparent" />
              <div className="absolute bottom-5 inset-x-0 flex items-center justify-center gap-6 text-xs text-amber-100/90">
                <span>{services.length} Private Suites</span>
                <span aria-hidden="true">·</span>
                <span>09:00 – 17:00 Daily</span>
                <span aria-hidden="true">·</span>
                <span>Owner-Isolated Schedule</span>
              </div>
            </div>
          </section>

          {/* Interactive Visual Day-Timeline Scrubber */}
          <section className="rounded-[28px] border border-amber-200/15 bg-[#16110b]/90 p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-serif-luxury text-3xl text-amber-50">Live Day Timeline</h2>
                <p className="text-xs text-amber-100/60 mt-0.5">Pick your preferred date and glowing hour slot before selecting a suite.</p>
              </div>
              <input
                type="date"
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
                aria-label="Select reservation date"
                className="px-4 py-2 rounded-full bg-black/40 border border-amber-200/25 text-xs text-amber-100 font-tabular focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div className="relative pt-2">
              <div className="hidden sm:block absolute left-4 right-4 top-7 h-px bg-amber-300/20" />
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 relative z-10">
                {AVAILABLE_TIME_SLOTS.map((t) => {
                  const taken = takenSlots.has(t);
                  const active = slotTime === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={taken}
                      onClick={() => setSlotTime(t)}
                      className={`rounded-2xl p-3.5 text-center border transition-all ${
                        taken
                          ? 'opacity-35 border-white/10 bg-black/20 cursor-not-allowed'
                          : active
                            ? 'bg-amber-300 border-amber-300 text-stone-950 shadow-lg shadow-amber-400/20 scale-[1.03]'
                            : 'bg-[#0e0b07] border-amber-200/20 text-amber-100 hover:border-amber-300/60'
                      }`}
                    >
                      <span className="block font-tabular text-base font-semibold">{t}</span>
                      <span className={`block text-[10px] mt-0.5 ${active ? 'text-stone-900' : 'text-amber-100/55'}`}>
                        {taken ? 'Reserved' : active ? 'Selected' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Curved Suite Rows */}
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-4 py-2 text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors ${
                      category === cat
                        ? 'bg-amber-300 border-amber-300 text-stone-950'
                        : 'border-amber-200/20 text-amber-100/75 hover:border-amber-300/50'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-amber-200/50 absolute left-3.5 top-2.5" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find suite or specialist..."
                  className="w-full pl-10 pr-4 py-2 rounded-full bg-black/35 border border-amber-200/20 text-sm text-amber-50 placeholder:text-amber-100/40 focus:border-amber-300 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-4">
              {filtered.map((svc, idx) => (
                <article
                  key={svc.id}
                  className="group rounded-[28px] border border-amber-200/15 bg-[#15100a] p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6 transition-all hover:border-amber-300/45"
                >
                  <div className="flex items-start gap-5">
                    <span className="font-serif-luxury text-4xl text-amber-300/45 font-semibold leading-none shrink-0">
                      0{idx + 1}
                    </span>
                    <div className="space-y-1.5">
                      <p className="text-xs text-amber-200/65 flex flex-wrap items-center gap-2">
                        <span>{svc.category}</span>
                        <span>·</span>
                        <span>{svc.specialist}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-tabular">
                          <Clock className="w-3.5 h-3.5" />
                          {svc.durationMinutes} min
                        </span>
                      </p>
                      <h3 className="font-serif-luxury text-2xl sm:text-3xl font-semibold text-amber-50">
                        {svc.title}
                      </h3>
                      <p className="text-sm text-amber-100/65 max-w-xl leading-relaxed">{svc.summary}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-5 self-start md:self-center shrink-0">
                    <span className="font-serif-luxury text-3xl font-tabular text-amber-200">{formatCurrency(svc.priceCents)}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedService(svc)}
                      className="px-5 py-2.5 rounded-full bg-amber-300 text-stone-950 text-xs font-semibold hover:bg-amber-200 transition-colors whitespace-nowrap"
                    >
                      Book {slotTime}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <section className="space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-white">Your Reservations</h2>
            <p className="text-sm text-slate-400">Reschedule or cancel upcoming sessions safely; completed records are locked.</p>
          </div>
          {user && <AccountProfilePanel />}
          {!user ? (
            <EmptyState
              title="Sign in to view your schedule"
              description="Reservations are private and restricted to the booking owner."
              action={
                <button type="button" onClick={openAuthModal} className="px-5 py-2.5 rounded-lg bg-amber-400 text-slate-950 text-sm font-medium">
                  Sign In
                </button>
              }
            />
          ) : bookings.length === 0 ? (
            <EmptyState title="No reservations yet" description="Choose a session from the directory to reserve your slot." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-sm text-left">
                <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-3 px-4 font-medium">Service</th>
                    <th className="py-3 px-4 font-medium">Specialist</th>
                    <th className="py-3 px-4 font-medium">Schedule</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 px-4 text-white font-medium">{b.serviceTitle}</td>
                      <td className="py-3 px-4 text-slate-400">{b.specialist}</td>
                      <td className="py-3 px-4 font-tabular text-slate-200">{b.slotDate} · {b.slotTime}</td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={b.status}
                          tone={b.status === 'cancelled' ? 'danger' : b.status === 'completed' ? 'positive' : 'neutral'}
                        />
                      </td>
                      <td className="py-3 px-4 text-right space-x-3">
                        {b.status === 'confirmed' || b.status === 'rescheduled' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSlotDate(b.slotDate);
                                setSlotTime(b.slotTime);
                                setRescheduleTarget(b);
                              }}
                              className="text-xs text-amber-300 hover:underline"
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await updateBookingStatus(b.id, 'cancelled');
                                setBookings((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: 'cancelled' } : x)));
                              }}
                              className="text-xs text-rose-300 hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">Locked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'admin' && (
        <section className="space-y-8">
          {!isAdmin ? (
            <EmptyState
              title="Administrator access required"
              description="Service catalog management and global schedules are locked to verified administrators."
            />
          ) : (
            <>
              <form onSubmit={handleSaveService} className="rounded-2xl border border-white/10 bg-[#14120e] p-6 space-y-4">
                <h2 className="text-lg font-semibold text-white">
                  {editingServiceId ? 'Edit Studio Service' : 'Add Studio Service'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <input required maxLength={100} placeholder="Service title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white lg:col-span-2" />
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as BookifyService['category'] })} className="px-3.5 py-2 rounded-lg bg-[#14120e] border border-white/10 text-sm text-white">
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input required maxLength={80} placeholder="Specialist name" value={form.specialist} onChange={(e) => setForm({ ...form, specialist: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                  <input required type="number" min="1" placeholder="Price USD" value={form.priceDollars} onChange={(e) => setForm({ ...form, priceDollars: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white font-tabular" />
                </div>
                <textarea required rows={2} maxLength={400} placeholder="Service summary..." value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                <div className="flex items-center gap-3">
                  <button type="submit" className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-medium">
                    {editingServiceId ? 'Save Changes' : 'Create Service'}
                  </button>
                  {editingServiceId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingServiceId(null);
                        setForm({ title: '', category: 'Security', durationMinutes: '60', priceDollars: '250', specialist: '', summary: '' });
                      }}
                      className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-white/10">
                <table className="w-full text-sm text-left">
                  <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-3 px-4 font-medium">Title</th>
                      <th className="py-3 px-4 font-medium">Specialist</th>
                      <th className="py-3 px-4 font-medium text-right">Fee</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {services.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4 text-white font-medium">{s.title}</td>
                        <td className="py-3 px-4 text-slate-400">{s.specialist}</td>
                        <td className="py-3 px-4 text-right font-tabular text-slate-200">{formatCurrency(s.priceCents)}</td>
                        <td className="py-3 px-4 text-right space-x-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingServiceId(s.id);
                              setForm({
                                title: s.title,
                                category: s.category,
                                durationMinutes: String(s.durationMinutes),
                                priceDollars: String(s.priceCents / 100),
                                specialist: s.specialist,
                                summary: s.summary,
                              });
                            }}
                            className="text-xs text-amber-300 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeCatalogItem('bookify_services', s.id, 'bookify');
                              setServices((prev) => prev.filter((x) => x.id !== s.id));
                            }}
                            className="text-xs text-rose-300 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {bookings.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-base font-semibold text-white">All Reservations Queue</h3>
                  <div className="overflow-x-auto rounded-2xl border border-white/10">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-3 px-4 font-medium">Service</th>
                          <th className="py-3 px-4 font-medium">Slot</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {bookings.map((b) => (
                          <tr key={b.id}>
                            <td className="py-3 px-4 text-white">{b.serviceTitle}</td>
                            <td className="py-3 px-4 font-tabular text-slate-300">{b.slotDate} · {b.slotTime}</td>
                            <td className="py-3 px-4">
                              <select
                                value={b.status}
                                onChange={async (e) => {
                                  const next = e.target.value as BookingRecord['status'];
                                  await updateBookingStatus(b.id, next);
                                  setBookings((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: next } : x)));
                                }}
                                className="px-2.5 py-1 rounded bg-[#14120e] border border-white/15 text-xs text-white"
                              >
                                {['confirmed', 'rescheduled', 'completed', 'cancelled'].map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {(selectedService || rescheduleTarget) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" role="dialog" aria-modal="true">
          <form onSubmit={rescheduleTarget ? handleReschedule : handleBook} className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#14120e] p-6 space-y-5">
            <div>
              <p className="text-xs text-amber-300">
                {rescheduleTarget ? `Reschedule · ${rescheduleTarget.specialist}` : `${selectedService?.specialist} · ${selectedService?.durationMinutes} min`}
              </p>
              <h3 className="text-xl font-semibold text-white mt-1">
                {rescheduleTarget ? rescheduleTarget.serviceTitle : selectedService?.title}
              </h3>
            </div>
            <div className="space-y-2">
              <label htmlFor="bk-date" className="text-xs text-slate-300 inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" /> Select date
              </label>
              <input id="bk-date" type="date" required value={slotDate} onChange={(e) => setSlotDate(e.target.value)} className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
            </div>
            <div className="space-y-2">
              <p className="text-xs text-slate-300">Available times</p>
              <div className="grid grid-cols-3 gap-2">
                {AVAILABLE_TIME_SLOTS.map((t) => {
                  const taken = takenSlots.has(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={taken}
                      onClick={() => setSlotTime(t)}
                      className={`py-2 rounded-lg text-xs font-tabular border transition-colors ${
                        taken
                          ? 'opacity-30 border-white/10 text-slate-500 cursor-not-allowed'
                          : slotTime === t
                            ? 'bg-amber-400 border-amber-400 text-slate-950 font-medium'
                            : 'border-white/15 text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
            {!rescheduleTarget && (
              <textarea
                maxLength={300}
                rows={2}
                placeholder="Optional preparation notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
              />
            )}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedService(null);
                  setRescheduleTarget(null);
                }}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-medium">
                {rescheduleTarget
                  ? 'Save New Slot'
                  : `Confirm Reservation (${formatCurrency(selectedService!.priceCents)})`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
