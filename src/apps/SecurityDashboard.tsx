import { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Database, Play, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchAuditLogs, seedAllCatalogsOnce, type AuditLogRecord } from '../lib/dataService';
import { FIREBASE_META } from '../lib/firebase';
import { NoticeBanner, StatusText } from '../components/ui/Primitives';

interface PostureData {
  headers: { name: string; enabled: boolean; value: string }[];
  rateLimiting: { apiPerMinute: number; sensitivePerMinute: number };
  bodySizeLimit: string;
  serverPricingAuthority: boolean;
  hmacConfigured: boolean;
  uploadMagicByteCheck: boolean;
  adminSdkConfigured: boolean;
  note: string;
}

interface ProbeResult {
  name: string;
  category: string;
  passed: boolean;
  detail: string;
}

export function SecurityDashboard() {
  const { user, role, isAdmin, emailVerified, dbConnected, refreshRole, resendVerification } = useAuth();
  const [posture, setPosture] = useState<PostureData | null>(null);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [probes, setProbes] = useState<ProbeResult[]>([]);
  const [running, setRunning] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);

  useEffect(() => {
    fetch('/api/security/posture')
      .then((r) => r.json())
      .then(setPosture)
      .catch(() => setPosture(null));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    fetchAuditLogs().then(setLogs);
  }, [isAdmin]);

  const handleSeed = async () => {
    if (!isAdmin) return;
    setSeeding(true);
    try {
      const count = await seedAllCatalogsOnce();
      setNotice({ msg: `Synchronized ${count} missing catalog documents to Firestore.`, tone: 'success' });
      const nextLogs = await fetchAuditLogs();
      setLogs(nextLogs);
    } catch {
      setNotice({ msg: 'Seeding failed. Verify admin permissions and verified email.', tone: 'error' });
    } finally {
      setSeeding(false);
    }
  };

  const runLiveProbes = async () => {
    setRunning(true);
    const results: ProbeResult[] = [];

    // 1. Price tampering resistance
    try {
      const r = await fetch('/api/checkout/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app: 'electrova',
          items: [{ id: 'el-obsidian-workstation', quantity: 1, priceCents: 1 }],
        }),
      });
      const data = await r.json();
      results.push({
        name: 'Client Price Tampering Ignored',
        category: 'Business Logic',
        passed: r.ok && data.subtotalCents === 289900 && data.tamperedFieldsIgnored === true,
        detail: `Client sent $0.01; server computed $${(data.subtotalCents / 100).toLocaleString()}.`,
      });
    } catch {
      results.push({ name: 'Client Price Tampering Ignored', category: 'Business Logic', passed: false, detail: 'Probe failed to reach API.' });
    }

    // 2. Malicious double-extension upload rejected
    try {
      const r = await fetch('/api/uploads/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'cv',
          filename: 'resume.exe.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
          headerBase64: btoa('%PDF-1.7'),
        }),
      });
      results.push({
        name: 'Double-Extension Executable Blocked',
        category: 'File Upload',
        passed: r.status === 400,
        detail: `Server returned HTTP ${r.status}.`,
      });
    } catch {
      results.push({ name: 'Double-Extension Executable Blocked', category: 'File Upload', passed: false, detail: 'Probe failed.' });
    }

    // 3. Spoofed EXE magic bytes inside .pdf blocked
    try {
      const r = await fetch('/api/uploads/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'cv',
          filename: 'resume.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2048,
          headerBase64: btoa('MZ\x90\x00PE'),
        }),
      });
      results.push({
        name: 'Spoofed Magic Bytes Rejected',
        category: 'File Upload',
        passed: r.status === 400,
        detail: `Windows MZ header rejected with HTTP ${r.status}.`,
      });
    } catch {
      results.push({ name: 'Spoofed Magic Bytes Rejected', category: 'File Upload', passed: false, detail: 'Probe failed.' });
    }

    // 4. Path traversal filename blocked
    try {
      const r = await fetch('/api/uploads/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'cv',
          filename: '../../etc/passwd.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 512,
          headerBase64: btoa('%PDF-1.4'),
        }),
      });
      results.push({
        name: 'Path Traversal Filename Blocked',
        category: 'Input Validation',
        passed: r.status === 400,
        detail: `Traversal payload rejected with HTTP ${r.status}.`,
      });
    } catch {
      results.push({ name: 'Path Traversal Filename Blocked', category: 'Input Validation', passed: false, detail: 'Probe failed.' });
    }

    // 5. Unknown catalog SKU rejected
    try {
      const r = await fetch('/api/checkout/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app: 'bite',
          items: [{ id: 'fake-sql-injection', quantity: 1 }],
        }),
      });
      results.push({
        name: 'Unknown SKU & Injection Input Blocked',
        category: 'API Hardening',
        passed: r.status === 400,
        detail: `Invalid catalog reference returned HTTP ${r.status}.`,
      });
    } catch {
      results.push({ name: 'Unknown SKU & Injection Input Blocked', category: 'API Hardening', passed: false, detail: 'Probe failed.' });
    }

    setProbes(results);
    setRunning(false);
  };

  const chartData = ['electrova', 'bookify', 'nexora', 'careerly', 'bite', 'suite'].map((appKey) => ({
    app: appKey.toUpperCase(),
    events: logs.filter((l) => l.app === appKey).length,
  }));

  return (
    <div className="space-y-8 animate-enter">
      {notice && <NoticeBanner message={notice.msg} tone={notice.tone} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1">
          <p className="text-xs text-cyan-300">Defense-in-Depth Control Center</p>
          <h1 className="text-3xl font-semibold text-white">Security & Audit Console</h1>
          <p className="text-sm text-slate-400">
            Live session verification, HTTP hardening posture, append-only audit logs, and automated negative API probes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={running}
            onClick={runLiveProbes}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 text-xs font-medium hover:bg-cyan-300 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? 'Running Probes...' : 'Run Security Probes'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'Seeding...' : 'Seed Firestore Catalogs'}</span>
            </button>
          )}
        </div>
      </div>

      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-2xl border border-white/10 bg-[#0d131c] p-5 space-y-2">
          <p className="text-xs text-slate-400">Authentication</p>
          <p className="text-lg font-semibold text-white">{user ? 'Signed In' : 'Unauthenticated'}</p>
          <StatusText
            label={user ? (emailVerified ? 'Email verified' : 'Verification pending') : 'Public session'}
            tone={user ? (emailVerified ? 'positive' : 'warning') : 'neutral'}
          />
          {user && !emailVerified && (
            <div className="flex items-center gap-3 pt-1">
              <button type="button" onClick={() => resendVerification()} className="text-xs text-cyan-300 underline">
                Resend email
              </button>
              <button type="button" onClick={() => refreshRole()} className="text-xs text-slate-400 underline">
                Refresh
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0d131c] p-5 space-y-2">
          <p className="text-xs text-slate-400">Resolved Role (RBAC)</p>
          <p className="text-lg font-semibold text-white capitalize">{role}</p>
          <p className="text-xs text-slate-500">Checked via verified email & server-owned directory</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0d131c] p-5 space-y-2">
          <p className="text-xs text-slate-400">Firestore Database</p>
          <p className="text-lg font-semibold text-white">{dbConnected ? 'Connected' : 'Offline'}</p>
          <p className="text-xs font-mono text-slate-500 truncate">{FIREBASE_META.projectId}</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0d131c] p-5 space-y-2">
          <p className="text-xs text-slate-400">API Rate Limits</p>
          <p className="text-lg font-semibold font-tabular text-white">
            {posture ? `${posture.rateLimiting.sensitivePerMinute}/min` : '—'}
          </p>
          <p className="text-xs text-slate-500">Checkout & upload validation cap</p>
        </div>
      </section>

      {probes.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-white">Automated Security Probe Results</h2>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-sm text-left">
              <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-3 px-4 font-medium">Test Case</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Outcome</th>
                  <th className="py-3 px-4 font-medium">Observation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {probes.map((p) => (
                  <tr key={p.name}>
                    <td className="py-3 px-4 text-white font-medium">{p.name}</td>
                    <td className="py-3 px-4 text-slate-400">{p.category}</td>
                    <td className="py-3 px-4">
                      <StatusText label={p.passed ? 'Blocked / Passed' : 'Failed'} tone={p.passed ? 'positive' : 'danger'} />
                    </td>
                    <td className="py-3 px-4 text-slate-400 text-xs">{p.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0d131c] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-300" />
            <h2 className="text-base font-semibold text-white">HTTP Hardening & Safeguards</h2>
          </div>
          <div className="divide-y divide-white/5">
            {posture?.headers.map((h) => (
              <div key={h.name} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <span className="font-mono text-slate-300">{h.name}</span>
                <span className="text-slate-400 text-right">{h.value}</span>
              </div>
            ))}
          </div>
          {posture?.note && <p className="text-xs text-slate-500 pt-2 leading-relaxed">{posture.note}</p>}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0d131c] p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Audit Event Distribution</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="app" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e131b',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="events" fill="#22d3ee" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? `Showing ${logs.length} append-only records loaded from /audit_logs.`
              : 'Sign in as a verified administrator to inspect append-only audit logs.'}
          </p>
        </div>
      </div>

      {isAdmin && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-white">Recent Audit Logs (Append-Only)</h2>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-sm text-left">
              <thead className="bg-white/[0.03] text-xs text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-3 px-4 font-medium">App</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Target</th>
                  <th className="py-3 px-4 font-medium">Severity</th>
                  <th className="py-3 px-4 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-xs text-slate-500">
                      No audit events logged yet. Perform an authenticated action or seed catalogs to populate.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-4 text-xs uppercase tracking-wide text-slate-300">{l.app}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-white">{l.action}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{l.targetPath}</td>
                      <td className="py-2.5 px-4">
                        <StatusText
                          label={l.severity}
                          tone={l.severity === 'critical' ? 'danger' : l.severity === 'warning' ? 'warning' : 'neutral'}
                        />
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-400">{l.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
