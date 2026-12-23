import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Award, BookOpen, CheckCircle2, Search, X } from 'lucide-react';
import { INITIAL_NEXORA_COURSES, SUITE_IMAGES, type NexoraCourse } from '../shared/catalog';
import { courseFormSchema, slugifySafeId } from '../shared/security';
import {
  enrollInCourse,
  fetchCatalogOrFallback,
  fetchEnrollments,
  removeCatalogItem,
  updateEnrollmentProgress,
  upsertCatalogItem,
  type EnrollmentRecord,
} from '../lib/dataService';
import { useAuth } from '../context/AuthContext';
import { EmptyState, NoticeBanner, SafeImage, StatusText } from '../components/ui/Primitives';
import { AccountProfilePanel } from '../components/AccountProfilePanel';

const TRACKS = ['All', 'Security', 'Systems', 'Design', 'Quantum'] as const;
const LEVELS = ['All', 'Foundation', 'Intermediate', 'Advanced'] as const;

function buildSyllabus(course: NexoraCourse): string[] {
  return [
    `01. Foundations & threat assumptions for ${course.track}`,
    `02. Core architectural invariants and safe defaults`,
    `03. Hands-on implementation lab with ${course.instructor}`,
    `04. Verification, negative testing, and edge-case audits`,
  ];
}

export function NexoraApp({ activeTab }: { activeTab: 'explore' | 'dashboard' | 'admin' }) {
  const { user, isAdmin, emailVerified, openAuthModal } = useAuth();
  const [courses, setCourses] = useState<NexoraCourse[]>(INITIAL_NEXORA_COURSES);
  const [enrollments, setEnrollments] = useState<EnrollmentRecord[]>([]);
  const [track, setTrack] = useState<string>('All');
  const [level, setLevel] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [syllabusCourse, setSyllabusCourse] = useState<NexoraCourse | null>(null);
  const [certificate, setCertificate] = useState<EnrollmentRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);
  const [form, setForm] = useState({
    title: '',
    track: 'Security' as NexoraCourse['track'],
    level: 'Intermediate' as NexoraCourse['level'],
    instructor: '',
    lessonCount: '12',
    durationHours: '8',
    summary: '',
  });

  useEffect(() => {
    fetchCatalogOrFallback<NexoraCourse>('nexora_courses', INITIAL_NEXORA_COURSES).then(
      ({ items }) => setCourses(items),
    );
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchEnrollments(isAdmin)
      .then(setEnrollments)
      .catch(() => setEnrollments([]));
  }, [user, isAdmin, activeTab]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const tOk = track === 'All' || c.track === track;
      const lOk = level === 'All' || c.level === level;
      const qOk =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.instructor.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q);
      return tOk && lOk && qOk;
    });
  }, [courses, track, level, search]);

  const enrolledIds = new Set(enrollments.map((e) => e.courseId));

  const handleEnroll = async (course: NexoraCourse) => {
    if (!user) {
      openAuthModal();
      return;
    }
    if (!emailVerified) {
      setNotice({ msg: 'Verify your email before enrolling in courses.', tone: 'error' });
      return;
    }
    try {
      await enrollInCourse(course);
      setSyllabusCourse(null);
      setNotice({ msg: `Enrolled in ${course.title}.`, tone: 'success' });
      const next = await fetchEnrollments(isAdmin);
      setEnrollments(next);
    } catch {
      setNotice({ msg: 'Could not enroll right now.', tone: 'error' });
    }
  };

  const handleSaveCourse = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const parsed = courseFormSchema.safeParse({
      title: form.title,
      track: form.track,
      level: form.level,
      instructor: form.instructor,
      lessonCount: Number(form.lessonCount),
      durationHours: Number(form.durationHours),
      summary: form.summary,
    });
    if (!parsed.success) {
      setNotice({ msg: 'Please verify all course fields.', tone: 'error' });
      return;
    }
    const id = editingId ?? `nx-${slugifySafeId(parsed.data.title)}`;
    const item: NexoraCourse = { id, ...parsed.data };
    try {
      await upsertCatalogItem('nexora_courses', item, !editingId, 'nexora');
      setCourses((prev) =>
        editingId ? prev.map((c) => (c.id === id ? item : c)) : [item, ...prev],
      );
      setEditingId(null);
      setForm({ title: '', track: 'Security', level: 'Intermediate', instructor: '', lessonCount: '12', durationHours: '8', summary: '' });
      setNotice({ msg: `Saved course ${item.title}.`, tone: 'success' });
    } catch {
      setNotice({ msg: 'Permission denied saving course.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-10 animate-enter">
      {notice && <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />}

      {activeTab === 'explore' && (
        <div className="space-y-12 rounded-[36px] bg-orbital-rings border border-indigo-300/20 p-6 sm:p-10">
          {/* Orbital Observatory Hero + Interactive Constellation Track Map */}
          <section className="grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-medium text-indigo-300 tracking-wide">
                Orbital Learning Observatory · Interactive Curriculum Map
              </p>
              <h1 className="font-future text-4xl sm:text-5xl xl:text-6xl font-bold leading-[1.03] text-white">
                Map your mastery across tracks.
              </h1>
              <p className="text-sm sm:text-base text-indigo-100/65 max-w-lg leading-relaxed">
                Click any orbital node in the constellation map to illuminate its curriculum track and track your lesson rings directly in Cloud Firestore.
              </p>

              <div className="relative h-44 rounded-3xl overflow-hidden border border-indigo-300/20">
                <SafeImage
                  src={SUITE_IMAGES.nexoraHero}
                  alt="NEXORA minimalist research library studio"
                  fallbackTitle="NEXORA Academy"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#050514]/85 via-[#050514]/40 to-transparent" />
                <div className="absolute inset-y-0 left-6 flex flex-col justify-center">
                  <span className="font-tabular text-3xl font-bold text-white">
                    {courses.reduce((a, c) => a + c.lessonCount, 0)}
                  </span>
                  <span className="text-xs text-indigo-200/80">Structured lessons across {courses.length} active tracks</span>
                </div>
              </div>
            </div>

            {/* Interactive SVG Constellation Node Switcher */}
            <div className="lg:col-span-6 rounded-[32px] border border-indigo-300/20 bg-[#08091f]/85 backdrop-blur-xl p-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-indigo-200/75">
                <span>Interactive Track Constellation</span>
                <button
                  type="button"
                  onClick={() => setTrack('All')}
                  className={`hover:text-white underline-offset-2 ${track === 'All' ? 'text-white underline' : ''}`}
                >
                  Show All
                </button>
              </div>
              <div className="relative aspect-[16/10] w-full">
                <svg viewBox="0 0 400 240" className="w-full h-full">
                  <circle cx="200" cy="120" r="88" fill="none" stroke="rgba(165,180,252,0.14)" strokeDasharray="4 6" />
                  <circle cx="200" cy="120" r="52" fill="none" stroke="rgba(165,180,252,0.12)" />
                  <line x1="90" y1="70" x2="200" y2="120" stroke={track === 'Security' ? '#a5b4fc' : 'rgba(165,180,252,0.2)'} strokeWidth={track === 'Security' ? 2 : 1} />
                  <line x1="310" y1="70" x2="200" y2="120" stroke={track === 'Systems' ? '#a5b4fc' : 'rgba(165,180,252,0.2)'} strokeWidth={track === 'Systems' ? 2 : 1} />
                  <line x1="100" y1="180" x2="200" y2="120" stroke={track === 'Design' ? '#a5b4fc' : 'rgba(165,180,252,0.2)'} strokeWidth={track === 'Design' ? 2 : 1} />
                  <line x1="305" y1="180" x2="200" y2="120" stroke={track === 'Quantum' ? '#a5b4fc' : 'rgba(165,180,252,0.2)'} strokeWidth={track === 'Quantum' ? 2 : 1} />
                  <circle cx="200" cy="120" r="10" fill="#818cf8" />
                </svg>

                {(
                  [
                    { id: 'Security', cls: 'top-[18%] left-[10%]' },
                    { id: 'Systems', cls: 'top-[18%] right-[10%]' },
                    { id: 'Design', cls: 'bottom-[14%] left-[12%]' },
                    { id: 'Quantum', cls: 'bottom-[14%] right-[10%]' },
                  ] as const
                ).map((node) => {
                  const active = track === node.id;
                  const count = courses.filter((c) => c.track === node.id).length;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setTrack(node.id)}
                      className={`absolute ${node.cls} px-4 py-2 rounded-full border text-xs font-medium transition-all ${
                        active
                          ? 'bg-indigo-300 border-indigo-300 text-indigo-950 scale-105 shadow-lg shadow-indigo-400/30'
                          : 'bg-[#0c0e2a]/90 border-indigo-300/30 text-indigo-100 hover:border-indigo-300'
                      }`}
                    >
                      {node.id} · {count}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Horizontal Frosted Glass Curriculum Ribbons */}
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                {LEVELS.map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLevel(lv)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      level === lv
                        ? 'bg-indigo-300 border-indigo-300 text-indigo-950'
                        : 'border-indigo-300/20 text-indigo-100/70 hover:text-white'
                    }`}
                  >
                    {lv}
                  </button>
                ))}
              </div>
              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-indigo-200/50 absolute left-3.5 top-2.5" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tracks or instructors..."
                  className="w-full pl-10 pr-4 py-2 rounded-full bg-[#090b22] border border-indigo-300/20 text-sm text-white placeholder:text-indigo-200/40 focus:border-indigo-300 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-4">
              {filtered.map((course) => {
                const isEnrolled = enrolledIds.has(course.id);
                const enr = enrollments.find((e) => e.courseId === course.id);
                const pct = enr ? Math.round((enr.completedLessons / Math.max(1, enr.totalLessons)) * 100) : 0;
                const dash = 113 - (113 * pct) / 100;
                return (
                  <article
                    key={course.id}
                    className="rounded-3xl border border-indigo-300/20 bg-[#0b0d24]/80 backdrop-blur-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 transition-all hover:border-indigo-300/50"
                  >
                    <div className="flex items-center gap-5 min-w-0">
                      {/* Circular SVG Progress Ring */}
                      <div className="relative w-14 h-14 shrink-0">
                        <svg viewBox="0 0 44 44" className="w-full h-full -rotate-90">
                          <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(165,180,252,0.16)" strokeWidth="3" />
                          <circle
                            cx="22"
                            cy="22"
                            r="18"
                            fill="none"
                            stroke="#a5b4fc"
                            strokeWidth="3"
                            strokeDasharray="113"
                            strokeDashoffset={dash}
                            strokeLinecap="round"
                          />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center font-tabular text-[11px] font-semibold text-indigo-100">
                          {isEnrolled ? `${pct}%` : `${course.lessonCount}L`}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <p className="text-xs text-indigo-200/65">
                          {course.track} · {course.level} · {course.durationHours}h · {course.instructor}
                        </p>
                        <h3 className="font-future text-lg sm:text-xl font-semibold text-white">
                          {course.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-indigo-100/65 line-clamp-2 max-w-2xl">
                          {course.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSyllabusCourse(course)}
                        className="inline-flex items-center gap-1.5 text-xs text-indigo-200 hover:text-white underline-offset-2 hover:underline"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Syllabus</span>
                      </button>
                      <button
                        type="button"
                        disabled={isEnrolled}
                        onClick={() => handleEnroll(course)}
                        className="px-5 py-2.5 rounded-full bg-indigo-300 text-indigo-950 text-xs font-semibold hover:bg-indigo-200 disabled:opacity-50 whitespace-nowrap"
                      >
                        {isEnrolled ? 'Active Track' : 'Enroll Now'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <section className="space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-white">Learning Progress</h2>
            <p className="text-sm text-slate-400">Advance lessons to complete your track and preview your certificate.</p>
          </div>
          {user && <AccountProfilePanel />}
          {!user ? (
            <EmptyState
              title="Sign in to track your learning"
              description="Enrollments and lesson counts are securely tied to your account."
              action={<button type="button" onClick={openAuthModal} className="px-5 py-2.5 rounded-lg bg-indigo-400 text-slate-950 text-sm font-medium">Sign In</button>}
            />
          ) : enrollments.length === 0 ? (
            <EmptyState title="No active enrollments" description="Browse the curriculum to start your first engineering track." />
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {enrollments.map((enr) => {
                const pct = Math.round((enr.completedLessons / Math.max(1, enr.totalLessons)) * 100);
                return (
                  <div key={enr.id} className="rounded-2xl border border-white/10 bg-[#101222] p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold text-white">{enr.courseTitle}</h3>
                      {enr.status === 'completed' && <Award className="w-5 h-5 text-indigo-300 shrink-0" />}
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-400 font-tabular">
                        <span>{enr.completedLessons} of {enr.totalLessons} lessons</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-indigo-400 transition-all duration-200" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <StatusText label={enr.status} tone={enr.status === 'completed' ? 'positive' : 'neutral'} />
                      {enr.status !== 'completed' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const nextCount = enr.completedLessons + 1;
                            await updateEnrollmentProgress(enr.id, nextCount, enr.totalLessons);
                            setEnrollments((prev) =>
                              prev.map((x) =>
                                x.id === enr.id
                                  ? {
                                      ...x,
                                      completedLessons: nextCount,
                                      status: nextCount >= enr.totalLessons ? 'completed' : 'active',
                                    }
                                  : x,
                              ),
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 text-xs text-white hover:bg-indigo-400 hover:text-slate-950 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Complete Next Lesson
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCertificate(enr)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-400 text-slate-950 text-xs font-medium"
                        >
                          <Award className="w-3.5 h-3.5" /> View Certificate
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'admin' && (
        <section className="space-y-8">
          {!isAdmin ? (
            <EmptyState
              title="Administrator access required"
              description="Publishing and deleting courses is restricted to verified administrators."
            />
          ) : (
            <>
              <form onSubmit={handleSaveCourse} className="rounded-2xl border border-white/10 bg-[#101222] p-6 space-y-4">
                <h2 className="text-lg font-semibold text-white">
                  {editingId ? 'Edit Course' : 'Publish Course'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <input required maxLength={120} placeholder="Course title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white lg:col-span-2" />
                  <select value={form.track} onChange={(e) => setForm({ ...form, track: e.target.value as NexoraCourse['track'] })} className="px-3.5 py-2 rounded-lg bg-[#101222] border border-white/10 text-sm text-white">
                    {TRACKS.filter((t) => t !== 'All').map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as NexoraCourse['level'] })} className="px-3.5 py-2 rounded-lg bg-[#101222] border border-white/10 text-sm text-white">
                    {LEVELS.filter((l) => l !== 'All').map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                  <input required type="number" min="1" placeholder="Lessons" value={form.lessonCount} onChange={(e) => setForm({ ...form, lessonCount: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white font-tabular" />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <input required maxLength={80} placeholder="Instructor" value={form.instructor} onChange={(e) => setForm({ ...form, instructor: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                  <input required type="number" min="1" placeholder="Duration hours" value={form.durationHours} onChange={(e) => setForm({ ...form, durationHours: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white font-tabular" />
                </div>
                <textarea required rows={2} maxLength={400} placeholder="Course syllabus overview..." value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                <div className="flex items-center gap-3">
                  <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-400 text-slate-950 text-xs font-medium">
                    {editingId ? 'Save Changes' : 'Publish Course'}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setForm({ title: '', track: 'Security', level: 'Intermediate', instructor: '', lessonCount: '12', durationHours: '8', summary: '' });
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
                      <th className="py-3 px-4 font-medium">Track</th>
                      <th className="py-3 px-4 font-medium text-right">Lessons</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {courses.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 px-4 text-white font-medium">{c.title}</td>
                        <td className="py-3 px-4 text-slate-400">{c.track} · {c.level}</td>
                        <td className="py-3 px-4 text-right font-tabular text-slate-200">{c.lessonCount}</td>
                        <td className="py-3 px-4 text-right space-x-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(c.id);
                              setForm({
                                title: c.title,
                                track: c.track,
                                level: c.level,
                                instructor: c.instructor,
                                lessonCount: String(c.lessonCount),
                                durationHours: String(c.durationHours),
                                summary: c.summary,
                              });
                            }}
                            className="text-xs text-indigo-300 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeCatalogItem('nexora_courses', c.id, 'nexora');
                              setCourses((prev) => prev.filter((x) => x.id !== c.id));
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

              {enrollments.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-base font-semibold text-white">Enrollment Roster</h3>
                  <div className="overflow-x-auto rounded-2xl border border-white/10">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-3 px-4 font-medium">Course</th>
                          <th className="py-3 px-4 font-medium text-right">Progress</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {enrollments.map((enr) => (
                          <tr key={enr.id}>
                            <td className="py-3 px-4 text-white">{enr.courseTitle}</td>
                            <td className="py-3 px-4 text-right font-tabular text-slate-300">
                              {enr.completedLessons} / {enr.totalLessons}
                            </td>
                            <td className="py-3 px-4">
                              <StatusText label={enr.status} tone={enr.status === 'completed' ? 'positive' : 'neutral'} />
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

      {syllabusCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-lg rounded-2xl border border-white/15 bg-[#101222] p-6 space-y-5">
            <button
              type="button"
              onClick={() => setSyllabusCourse(null)}
              aria-label="Close syllabus"
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="space-y-1.5 pr-6">
              <p className="text-xs text-indigo-300">{syllabusCourse.track} · {syllabusCourse.level}</p>
              <h3 className="text-xl font-semibold text-white">{syllabusCourse.title}</h3>
              <p className="text-xs text-slate-400">
                Instructor: {syllabusCourse.instructor} · {syllabusCourse.lessonCount} lessons · {syllabusCourse.durationHours}h
              </p>
            </div>
            <ul className="divide-y divide-white/10 text-sm text-slate-200">
              {buildSyllabus(syllabusCourse).map((mod) => (
                <li key={mod} className="py-3">{mod}</li>
              ))}
            </ul>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setSyllabusCourse(null)} className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300">Close</button>
              <button
                type="button"
                disabled={enrolledIds.has(syllabusCourse.id)}
                onClick={() => handleEnroll(syllabusCourse)}
                className="px-4 py-2 rounded-lg bg-indigo-400 text-slate-950 text-xs font-medium disabled:opacity-50"
              >
                {enrolledIds.has(syllabusCourse.id) ? 'Already Enrolled' : 'Enroll in Track'}
              </button>
            </div>
          </div>
        </div>
      )}

      {certificate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-xl rounded-2xl border border-indigo-400/35 bg-[#0c0f1e] p-8 sm:p-10 text-center space-y-5">
            <Award className="w-10 h-10 text-indigo-300 mx-auto" />
            <p className="text-xs uppercase tracking-widest text-indigo-300">NEXORA Academy Certificate</p>
            <h3 className="text-2xl sm:text-3xl font-semibold font-display text-white">
              {certificate.courseTitle}
            </h3>
            <p className="text-sm text-slate-300">
              Awarded to <strong className="text-white">{user?.displayName || user?.email || 'Verified Learner'}</strong> for completing all {certificate.totalLessons} structured lessons.
            </p>
            <p className="text-xs font-mono text-slate-500">Record ID: {certificate.id}</p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-indigo-400 text-slate-950 text-xs font-medium"
              >
                Print Certificate
              </button>
              <button
                type="button"
                onClick={() => setCertificate(null)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
