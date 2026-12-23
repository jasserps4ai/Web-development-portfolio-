import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowRight, Briefcase, FileCheck2, MapPin, Search, ShieldCheck, Upload, X } from 'lucide-react';
import { INITIAL_CAREERLY_JOBS, SUITE_IMAGES, type CareerlyJob } from '../shared/catalog';
import { jobFormSchema, slugifySafeId, stripDangerousHtml } from '../shared/security';
import {
  createApplication,
  fetchApplications,
  fetchCatalogOrFallback,
  removeCatalogItem,
  updateApplicationStatus,
  upsertCatalogItem,
  type JobApplicationRecord,
} from '../lib/dataService';
import { useAuth } from '../context/AuthContext';
import { EmptyState, NoticeBanner, SafeImage, StatusText } from '../components/ui/Primitives';
import { AccountProfilePanel } from '../components/AccountProfilePanel';

const DEPARTMENTS = ['All', 'Security', 'Engineering', 'Design', 'Operations'] as const;
const WORK_MODES = ['All', 'Remote', 'Hybrid', 'Onsite'] as const;

async function readFirstBytesBase64(file: File, byteCount = 16): Promise<string> {
  const slice = file.slice(0, byteCount);
  const buffer = await slice.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function CareerlyApp({ activeTab }: { activeTab: 'explore' | 'dashboard' | 'admin' }) {
  const { user, isAdmin, emailVerified, openAuthModal } = useAuth();
  const [jobs, setJobs] = useState<CareerlyJob[]>(INITIAL_CAREERLY_JOBS);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [department, setDepartment] = useState<string>('All');
  const [workMode, setWorkMode] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [selectedJob, setSelectedJob] = useState<CareerlyJob | null>(null);
  const [detailJob, setDetailJob] = useState<CareerlyJob | null>(null);
  const [previewJobId, setPreviewJobId] = useState<string>(INITIAL_CAREERLY_JOBS[0]?.id ?? '');
  const [inspectApp, setInspectApp] = useState<JobApplicationRecord | null>(null);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [candidateName, setCandidateName] = useState('');
  const [coverNote, setCoverNote] = useState('');
  const [validatedCv, setValidatedCv] = useState<{
    safeObjectKey: string;
    verifiedMime: 'application/pdf';
    sizeBytes: number;
    originalName: string;
  } | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);
  const [form, setForm] = useState({
    title: '',
    department: 'Security' as CareerlyJob['department'],
    location: 'Remote',
    workMode: 'Remote' as CareerlyJob['workMode'],
    salaryRange: '$150k – $185k',
    summary: '',
    status: 'open' as CareerlyJob['status'],
  });

  useEffect(() => {
    fetchCatalogOrFallback<CareerlyJob>('careerly_jobs', INITIAL_CAREERLY_JOBS).then(({ items }) =>
      setJobs(items),
    );
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchApplications(isAdmin)
      .then(setApplications)
      .catch(() => setApplications([]));
  }, [user, isAdmin, activeTab]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      const dOk = department === 'All' || j.department === department;
      const wOk = workMode === 'All' || j.workMode === workMode;
      const qOk =
        !q ||
        j.title.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.summary.toLowerCase().includes(q);
      return dOk && wOk && qOk;
    });
  }, [jobs, department, workMode, search]);

  const activePreviewJob = useMemo(
    () => filtered.find((j) => j.id === previewJobId) ?? filtered[0] ?? null,
    [filtered, previewJobId],
  );

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setValidatedCv(null);
    if (!file) return;
    setUploadBusy(true);
    setNotice(null);
    try {
      const headerBase64 = await readFirstBytesBase64(file, 16);
      const res = await fetch('/api/uploads/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'cv',
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          headerBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.allowed) {
        setNotice({ msg: data.reason || 'CV rejected by upload security policy.', tone: 'error' });
        return;
      }
      setValidatedCv({
        safeObjectKey: data.safeObjectKey,
        verifiedMime: 'application/pdf',
        sizeBytes: data.sizeBytes,
        originalName: file.name,
      });
      setNotice({ msg: 'PDF verified by server magic-byte check. Private vault key generated.', tone: 'success' });
    } catch {
      setNotice({ msg: 'Could not validate file. Please try again.', tone: 'error' });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    if (!user) {
      openAuthModal();
      return;
    }
    if (!emailVerified) {
      setNotice({ msg: 'Verify your email before submitting an application.', tone: 'error' });
      return;
    }
    if (!validatedCv) {
      setNotice({ msg: 'Please upload a valid PDF CV that passes server inspection.', tone: 'error' });
      return;
    }
    try {
      await createApplication({
        ownerId: user.uid,
        jobId: selectedJob.id,
        jobTitle: selectedJob.title,
        candidateName: stripDangerousHtml(candidateName).slice(0, 100),
        coverNote: stripDangerousHtml(coverNote).slice(0, 600),
        cvObjectKey: validatedCv.safeObjectKey,
        cvMimeType: 'application/pdf',
        cvSizeBytes: validatedCv.sizeBytes,
        status: 'submitted',
      });
      setSelectedJob(null);
      setCandidateName('');
      setCoverNote('');
      setValidatedCv(null);
      setNotice({ msg: `Application submitted for ${selectedJob.title}.`, tone: 'success' });
      const next = await fetchApplications(isAdmin);
      setApplications(next);
    } catch {
      setNotice({ msg: 'Unable to submit application.', tone: 'error' });
    }
  };

  const handleSaveJob = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const parsed = jobFormSchema.safeParse({
      title: form.title,
      department: form.department,
      location: form.location,
      workMode: form.workMode,
      salaryRange: form.salaryRange,
      summary: form.summary,
    });
    if (!parsed.success) {
      setNotice({ msg: 'Please enter valid job details.', tone: 'error' });
      return;
    }
    const id = editingJobId ?? `cr-${slugifySafeId(parsed.data.title)}`;
    const item: CareerlyJob = { id, ...parsed.data, status: form.status };
    try {
      await upsertCatalogItem('careerly_jobs', item, !editingJobId, 'careerly');
      setJobs((prev) => (editingJobId ? prev.map((j) => (j.id === id ? item : j)) : [item, ...prev]));
      setEditingJobId(null);
      setForm({ title: '', department: 'Security', location: 'Remote', workMode: 'Remote', salaryRange: '$150k – $185k', summary: '', status: 'open' });
      setNotice({ msg: `Saved role ${item.title}.`, tone: 'success' });
    } catch {
      setNotice({ msg: 'Permission denied saving role.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-10 animate-enter">
      {notice && <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />}

      {activeTab === 'explore' && (
        <div className="bg-blueprint-dots rounded-2xl border border-emerald-400/15 p-4 sm:p-7 space-y-7">
          {/* Blueprint Technical Header Strip */}
          <section className="grid lg:grid-cols-12 gap-6 items-end border-b border-emerald-400/15 pb-7">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>ROLE MATRIX // MAGIC-BYTE PDF VERIFICATION</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-semibold leading-[1.06] tracking-tight text-white font-display">
                Engineering careers built on precision.
              </h1>
              <p className="text-sm sm:text-base text-slate-400 max-w-xl leading-relaxed">
                Select any role in the live ledger to inspect scope, compensation, and work mode before uploading your server-verified PDF resume.
              </p>
            </div>
            <div className="lg:col-span-5 grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-emerald-400/20 bg-[#07120e]/90 p-3.5">
                <p className="text-[11px] font-mono text-slate-400">OPEN</p>
                <p className="text-2xl font-semibold font-tabular text-emerald-300 mt-1">
                  {jobs.filter((j) => j.status === 'open').length}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-400/20 bg-[#07120e]/90 p-3.5">
                <p className="text-[11px] font-mono text-slate-400">PDF CAP</p>
                <p className="text-2xl font-semibold font-tabular text-white mt-1">2 MB</p>
              </div>
              <div className="rounded-lg border border-emerald-400/20 bg-[#07120e]/90 p-3.5">
                <p className="text-[11px] font-mono text-slate-400">VAULT</p>
                <p className="text-lg font-semibold text-white mt-2 leading-none">Private</p>
              </div>
            </div>
          </section>

          {/* Compact Filter Control Rail */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#07120e] border border-emerald-400/15 overflow-x-auto">
                {DEPARTMENTS.map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setDepartment(dept)}
                    className={`px-3 py-1.5 text-xs font-mono rounded-md whitespace-nowrap shrink-0 transition-colors ${
                      department === dept
                        ? 'bg-emerald-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {dept}
                  </button>
                ))}
              </div>
              <select
                value={workMode}
                onChange={(e) => setWorkMode(e.target.value)}
                aria-label="Filter by work mode"
                className="px-3 py-2 rounded-lg bg-[#07120e] border border-emerald-400/15 text-xs font-mono text-slate-200 focus:border-emerald-400 focus:outline-none"
              >
                {WORK_MODES.map((wm) => (
                  <option key={wm} value={wm}>{wm === 'All' ? 'All Modes' : wm}</option>
                ))}
              </select>
            </div>
            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-emerald-400/70 absolute left-3 top-2.5" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter roles, cities, stack..."
                className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-[#07120e] border border-emerald-400/20 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none font-mono"
              />
            </div>
          </section>

          {/* Dual-Pane Blueprint Matrix: Left Scrollable Ledger + Right Sticky Preview Terminal */}
          <section className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 px-1 pb-1">
                <span>ROLE LEDGER ({filtered.length})</span>
                <span>SELECT TO INSPECT</span>
              </div>
              {filtered.length === 0 ? (
                <div className="rounded-xl border border-emerald-400/15 bg-[#07120e]/85 p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-white">No matching positions</p>
                  <p className="text-xs text-slate-400">Clear your department, work mode, or search filter to see open roles.</p>
                </div>
              ) : (
                <div className="space-y-2.5 lg:max-h-[600px] lg:overflow-y-auto lg:pr-1">
                  {filtered.map((job, idx) => {
                    const isSelected = activePreviewJob?.id === job.id;
                    return (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => setPreviewJobId(job.id)}
                        onMouseEnter={() => setPreviewJobId(job.id)}
                        className={`w-full text-left rounded-xl border p-4 transition-all flex items-start justify-between gap-4 accent-ring ${
                          isSelected
                            ? 'bg-[#0b1f18] border-emerald-400/60 shadow-[0_0_0_1px_rgba(52,211,153,0.2)]'
                            : 'bg-[#07120e]/85 border-white/10 hover:border-emerald-400/30'
                        }`}
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                            <span className="text-emerald-300/80">0{idx + 1}</span>
                            <span>{job.department}</span>
                            <span>·</span>
                            <span>{job.workMode}</span>
                          </div>
                          <p className={`text-base font-semibold truncate ${isSelected ? 'text-white' : 'text-slate-100'}`}>
                            {job.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-emerald-400/70" />
                              {job.location}
                            </span>
                            <span className="font-tabular text-emerald-300">{job.salaryRange}</span>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                              job.status === 'open'
                                ? 'text-emerald-300 border-emerald-400/30 bg-emerald-400/10'
                                : 'text-slate-400 border-white/10 bg-white/5'
                            }`}
                          >
                            {job.status}
                          </span>
                          <ArrowRight
                            className={`w-4 h-4 transition-transform ${
                              isSelected ? 'text-emerald-300 translate-x-0.5' : 'text-slate-600'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-6 lg:sticky lg:top-24">
              {activePreviewJob ? (
                <div className="rounded-xl border border-emerald-400/30 bg-[#081511] overflow-hidden shadow-2xl">
                  <div className="relative h-44 w-full overflow-hidden border-b border-emerald-400/15">
                    <SafeImage
                      src={SUITE_IMAGES.careerlyHero}
                      alt="CAREERLY engineering workspace"
                      fallbackTitle="CAREERLY Studio"
                      className="w-full h-full object-cover opacity-80"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#081511] via-[#081511]/45 to-transparent" />
                    <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3">
                      <span className="text-[11px] font-mono text-emerald-300 bg-black/50 border border-emerald-400/25 rounded px-2.5 py-1">
                        {activePreviewJob.department.toUpperCase()} // {activePreviewJob.id.toUpperCase()}
                      </span>
                      <span className="text-xs font-mono text-slate-300">{activePreviewJob.workMode}</span>
                    </div>
                  </div>

                  <div className="p-6 space-y-5">
                    <div className="space-y-2">
                      <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight font-display">
                        {activePreviewJob.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                          {activePreviewJob.location}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-emerald-400" />
                          {activePreviewJob.workMode}
                        </span>
                        <span className="text-emerald-300 font-tabular">{activePreviewJob.salaryRange}</span>
                      </div>
                    </div>

                    <p className="text-sm text-slate-300 leading-relaxed">{activePreviewJob.summary}</p>

                    <div className="border-t border-emerald-400/15 pt-4 space-y-2.5">
                      <p className="text-[11px] font-mono text-emerald-300">BLUEPRINT REQUIREMENTS</p>
                      <ul className="space-y-2 text-xs text-slate-400">
                        <li className="flex items-start gap-2">
                          <span className="text-emerald-400 font-mono mt-0.5">+</span>
                          <span>Strong fundamentals in least-privilege architecture and defensive engineering.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="text-emerald-400 font-mono mt-0.5">+</span>
                          <span>Clear written communication and pragmatic security review mindset.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="text-emerald-400 font-mono mt-0.5">+</span>
                          <span>Verified PDF resume inspection with opaque private vault storage keys.</span>
                        </li>
                      </ul>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={activePreviewJob.status !== 'open'}
                        onClick={() => {
                          setSelectedJob(activePreviewJob);
                          setCandidateName(user?.displayName || '');
                        }}
                        className="flex-1 min-w-[180px] px-5 py-3 rounded-lg bg-emerald-400 text-slate-950 text-xs font-semibold hover:bg-emerald-300 transition-colors disabled:opacity-40"
                      >
                        {activePreviewJob.status === 'open' ? 'Apply with Verified PDF' : 'Position Closed'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailJob(activePreviewJob)}
                        className="px-4 py-3 rounded-lg border border-emerald-400/25 text-xs font-mono text-emerald-200 hover:bg-emerald-400/10 transition-colors"
                      >
                        Full Brief
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-400/15 bg-[#081511] p-10 text-center text-sm text-slate-400">
                  Select a position from the ledger to preview full details.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <section className="space-y-6">
          <div>
            <h2 className="text-2xl font-semibold text-white">Submitted Applications</h2>
            <p className="text-sm text-slate-400">CV object keys are never exposed publicly and remain accessible only to you and admins.</p>
          </div>
          {user && <AccountProfilePanel />}
          {!user ? (
            <EmptyState
              title="Sign in to track applications"
              description="Candidate records and CV metadata are restricted per user."
              action={<button type="button" onClick={openAuthModal} className="px-5 py-2.5 rounded-lg bg-emerald-400 text-slate-950 text-sm font-medium">Sign In</button>}
            />
          ) : applications.length === 0 ? (
            <EmptyState title="No applications submitted" description="Apply to an open role with a verified PDF resume." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-sm text-left">
                <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Candidate</th>
                    <th className="py-3 px-4 font-medium">Private Vault Key</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {applications.map((app) => (
                    <tr key={app.id}>
                      <td className="py-3 px-4 text-white font-medium">{app.jobTitle}</td>
                      <td className="py-3 px-4 text-slate-300">{app.candidateName}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-400">{app.cvObjectKey}</td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={app.status}
                          tone={app.status === 'hired' ? 'positive' : app.status === 'rejected' ? 'danger' : 'neutral'}
                        />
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
              description="Role creation and applicant review queues are locked to verified administrators."
            />
          ) : (
            <>
              <form onSubmit={handleSaveJob} className="rounded-2xl border border-white/10 bg-[#0d1714] p-6 space-y-4">
                <h2 className="text-lg font-semibold text-white">
                  {editingJobId ? 'Edit Role Posting' : 'Post Open Role'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <input required maxLength={120} placeholder="Job title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white lg:col-span-2" />
                  <select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value as CareerlyJob['department'] })} className="px-3.5 py-2 rounded-lg bg-[#0d1714] border border-white/10 text-sm text-white">
                    {DEPARTMENTS.filter((d) => d !== 'All').map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <select value={form.workMode} onChange={(e) => setForm({ ...form, workMode: e.target.value as CareerlyJob['workMode'] })} className="px-3.5 py-2 rounded-lg bg-[#0d1714] border border-white/10 text-sm text-white">
                    {WORK_MODES.filter((w) => w !== 'All').map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as CareerlyJob['status'] })} className="px-3.5 py-2 rounded-lg bg-[#0d1714] border border-white/10 text-sm text-white">
                    <option value="open">Open</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <input required maxLength={80} placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                  <input required maxLength={60} placeholder="Salary range" value={form.salaryRange} onChange={(e) => setForm({ ...form, salaryRange: e.target.value })} className="px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                </div>
                <textarea required rows={2} maxLength={500} placeholder="Role summary..." value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white" />
                <div className="flex items-center gap-3">
                  <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-400 text-slate-950 text-xs font-medium">
                    {editingJobId ? 'Save Changes' : 'Publish Role'}
                  </button>
                  {editingJobId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingJobId(null);
                        setForm({ title: '', department: 'Security', location: 'Remote', workMode: 'Remote', salaryRange: '$150k – $185k', summary: '', status: 'open' });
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
                      <th className="py-3 px-4 font-medium">Role</th>
                      <th className="py-3 px-4 font-medium">Department</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {jobs.map((j) => (
                      <tr key={j.id}>
                        <td className="py-3 px-4 text-white font-medium">{j.title}</td>
                        <td className="py-3 px-4 text-slate-400">{j.department} · {j.workMode}</td>
                        <td className="py-3 px-4">
                          <StatusText label={j.status} tone={j.status === 'open' ? 'positive' : 'neutral'} />
                        </td>
                        <td className="py-3 px-4 text-right space-x-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingJobId(j.id);
                              setForm({
                                title: j.title,
                                department: j.department,
                                location: j.location,
                                workMode: j.workMode,
                                salaryRange: j.salaryRange,
                                summary: j.summary,
                                status: j.status,
                              });
                            }}
                            className="text-xs text-emerald-300 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeCatalogItem('careerly_jobs', j.id, 'careerly');
                              setJobs((prev) => prev.filter((x) => x.id !== j.id));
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

              {applications.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-base font-semibold text-white">Candidate Pipeline</h3>
                  <div className="overflow-x-auto rounded-2xl border border-white/10">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                        <tr>
                          <th className="py-3 px-4 font-medium">Candidate</th>
                          <th className="py-3 px-4 font-medium">Role</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {applications.map((a) => (
                          <tr key={a.id}>
                            <td className="py-3 px-4 text-white">{a.candidateName}</td>
                            <td className="py-3 px-4 text-slate-400">{a.jobTitle}</td>
                            <td className="py-3 px-4">
                              <select
                                value={a.status}
                                onChange={async (e) => {
                                  const next = e.target.value as JobApplicationRecord['status'];
                                  await updateApplicationStatus(a.id, next);
                                  setApplications((prev) => prev.map((x) => (x.id === a.id ? { ...x, status: next } : x)));
                                }}
                                className="px-2.5 py-1 rounded bg-[#0d1714] border border-white/15 text-xs text-white"
                              >
                                {['submitted', 'reviewing', 'interview', 'rejected', 'hired'].map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button type="button" onClick={() => setInspectApp(a)} className="text-xs text-emerald-300 hover:underline">
                                Inspect
                              </button>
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

      {detailJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-lg rounded-2xl border border-white/15 bg-[#0d1714] p-6 space-y-4">
            <button type="button" onClick={() => setDetailJob(null)} aria-label="Close job details" className="absolute top-4 right-4 text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
            <p className="text-xs text-emerald-300">{detailJob.department} · {detailJob.location} · {detailJob.workMode}</p>
            <h3 className="text-2xl font-semibold text-white">{detailJob.title}</h3>
            <p className="text-sm font-tabular text-emerald-300">{detailJob.salaryRange}</p>
            <p className="text-sm text-slate-300 leading-relaxed">{detailJob.summary}</p>
            <ul className="space-y-1.5 text-xs text-slate-400 pt-2 border-t border-white/10">
              <li>Strong fundamentals in least-privilege architecture and defensive engineering</li>
              <li>Clear written communication and pragmatic security review mindset</li>
              <li>Comprehensive benefits, learning budget, and flexible hours</li>
            </ul>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setDetailJob(null)} className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300">Close</button>
              <button
                type="button"
                disabled={detailJob.status !== 'open'}
                onClick={() => {
                  const j = detailJob;
                  setDetailJob(null);
                  setSelectedJob(j);
                  setCandidateName(user?.displayName || '');
                }}
                className="px-4 py-2 rounded-lg bg-emerald-400 text-slate-950 text-xs font-medium disabled:opacity-40"
              >
                Apply Now
              </button>
            </div>
          </div>
        </div>
      )}

      {inspectApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" role="dialog" aria-modal="true">
          <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1714] p-6 space-y-4">
            <button type="button" onClick={() => setInspectApp(null)} aria-label="Close applicant details" className="absolute top-4 right-4 text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-semibold text-white">{inspectApp.candidateName}</h3>
            <p className="text-xs text-emerald-300">{inspectApp.jobTitle}</p>
            <div className="space-y-1 text-xs text-slate-400">
              <p>Vault key: <span className="font-mono text-slate-200">{inspectApp.cvObjectKey}</span></p>
              <p>Size: <span className="font-tabular">{Math.round(inspectApp.cvSizeBytes / 1024)} KB · {inspectApp.cvMimeType}</span></p>
            </div>
            <p className="text-sm text-slate-300 bg-white/[0.03] border border-white/10 rounded-xl p-3">
              {inspectApp.coverNote || 'No cover note provided.'}
            </p>
          </div>
        </div>
      )}

      {selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" role="dialog" aria-modal="true">
          <form onSubmit={handleApply} className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0d1714] p-6 space-y-4">
            <div>
              <p className="text-xs text-emerald-300">{selectedJob.department} · {selectedJob.location}</p>
              <h3 className="text-xl font-semibold text-white mt-1">{selectedJob.title}</h3>
            </div>
            <input
              required
              maxLength={100}
              placeholder="Full name"
              value={candidateName}
              onChange={(e) => setCandidateName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
            />
            <textarea
              rows={3}
              maxLength={600}
              placeholder="Brief note about relevant engineering or security experience..."
              value={coverNote}
              onChange={(e) => setCoverNote(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white"
            />
            <label className="flex flex-col items-center justify-center p-5 rounded-xl border border-dashed border-white/20 bg-white/[0.02] hover:bg-white/[0.04] cursor-pointer text-center gap-2">
              {validatedCv ? (
                <>
                  <FileCheck2 className="w-6 h-6 text-emerald-300" />
                  <span className="text-xs text-emerald-200">{validatedCv.originalName} verified</span>
                  <span className="text-[11px] font-mono text-slate-400">{validatedCv.safeObjectKey}</span>
                </>
              ) : (
                <>
                  <Upload className="w-6 h-6 text-slate-400" />
                  <span className="text-xs text-slate-300">
                    {uploadBusy ? 'Checking PDF signature...' : 'Upload PDF resume (max 2 MB, server magic-byte verified)'}
                  </span>
                </>
              )}
              <input type="file" accept=".pdf,application/pdf" onChange={handleFileChange} className="sr-only" />
            </label>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button type="button" onClick={() => { setSelectedJob(null); setValidatedCv(null); }} className="px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-300">Cancel</button>
              <button type="submit" disabled={uploadBusy || !validatedCv} className="px-5 py-2 rounded-lg bg-emerald-400 text-slate-950 text-xs font-medium disabled:opacity-50">
                Submit Application
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
