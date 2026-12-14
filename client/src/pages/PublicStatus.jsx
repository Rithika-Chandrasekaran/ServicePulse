import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync.js';
import { getErrorMessage, publicService } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import SeverityBadge from '../components/SeverityBadge.jsx';
import { formatDateTime, formatPercent, formatRelative, formatResponseTime } from '../utils/formatters.js';

export default function PublicStatus() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await publicService.status();
    return res.data?.data ?? res.data ?? {};
  }, []);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportForm, setReportForm] = useState({ monitor: '', title: '', description: '', reporterName: '', reporterEmail: '' });
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const services = data?.services || data?.monitors || [];
  const incidents = data?.activeIncidents || data?.incidents || data?.ongoingIncidents || [];
  const updates = data?.recentUpdates || data?.updates || incidents;

  const handleReport = async (e) => {
    e.preventDefault();
    setReportError('');
    setReportSuccess('');
    setSubmitting(true);
    try {
      await publicService.report({
        monitor: reportForm.monitor,
        title: reportForm.title.trim(),
        description: reportForm.description.trim(),
        reporterName: reportForm.reporterName.trim() || undefined,
        reporterEmail: reportForm.reporterEmail.trim() || undefined,
      });
      setReportSuccess('Thank you — your problem report has been submitted. Our team will review it.');
      setReportForm({ monitor: '', title: '', description: '', reporterName: '', reporterEmail: '' });
      refetch();
    } catch (err) {
      setReportError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Loading label="Loading system status…" />;

  const downCount = services.filter((s) => s.status === 'DOWN').length;
  const overallDown = downCount > 0;

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">System Status</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">
          Live health of monitored services, updated by automated checks. No account needed.
        </p>
        <div
          className={`mx-auto mt-5 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-inset ${
            overallDown ? 'bg-red-50 text-red-700 ring-red-600/20' : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
          }`}
        >
          <span className={`h-2.5 w-2.5 rounded-full ${overallDown ? 'bg-red-500' : 'bg-emerald-500'}`} />
          {services.length === 0
            ? 'No services are being monitored yet'
            : overallDown
              ? `${downCount} service${downCount === 1 ? '' : 's'} currently down`
              : 'All monitored services operational'}
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={refetch} />}

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Monitored services</h2>
        {services.length === 0 ? (
          <EmptyState title="No public services listed" subtitle="Check back soon — services will appear here once monitoring is configured." />
        ) : (
          <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
            <div className="divide-y divide-slate-100">
              {services.map((s) => (
                <div key={s._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{s.name}</p>
                    <p className="truncate text-sm text-slate-500">{s.url}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-sm text-slate-500">
                    <span>{formatResponseTime(s.lastResponseTimeMs)}</span>
                    <span className="hidden sm:inline">Uptime {formatPercent(s.uptime30d ?? s.uptimePercent)}</span>
                    <span className="hidden md:inline">Checked {formatRelative(s.lastCheckedAt)}</span>
                    <StatusBadge status={s.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
          <h2 className="text-base font-semibold text-slate-900">Ongoing incidents</h2>
          {incidents.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No ongoing incidents.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {incidents.map((inc) => (
                <article key={inc._id} className="rounded-lg border border-slate-100 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">{inc.title}</p>
                    <SeverityBadge severity={inc.severity} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {inc.monitor?.name || 'Service'} · Opened {formatDateTime(inc.openedAt)} ·{' '}
                    <span className="capitalize">{inc.status}</span>
                  </p>
                  {inc.description && <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">{inc.description}</p>}
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
          <h2 className="text-base font-semibold text-slate-900">Recent service updates</h2>
          {(!updates || updates.length === 0) ? (
            <p className="mt-3 text-sm text-slate-500">No recent updates.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {updates.slice(0, 6).map((u, idx) => (
                <div key={u._id || idx} className="flex gap-3">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${u.status === 'Resolved' || (u.monitor?.status === 'UP' && !u.title) ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  <div>
                    <p className="text-sm font-medium text-slate-800">{u.title || 'Service update'}</p>
                    <p className="text-xs text-slate-400">
                      {formatDateTime(u.resolvedAt || u.openedAt || u.createdAt)} · {u.monitor?.name || ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200/70">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Report a problem</h2>
            <p className="mt-1 text-sm text-slate-500">
              Tell us about an issue you are seeing. Reports become incidents for the technical team to review.
            </p>
          </div>
          {!reportOpen && (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400"
            >
              Report a problem
            </button>
          )}
        </div>

        {reportSuccess && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">
            {reportSuccess}
          </div>
        )}

        {reportOpen && (
          <form onSubmit={handleReport} className="mt-5 space-y-4 border-t border-slate-100 pt-5">
            <ErrorMessage message={reportError} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="rep-service">
                  Service
                </label>
                <select
                  id="rep-service"
                  required
                  value={reportForm.monitor}
                  onChange={(e) => setReportForm((f) => ({ ...f, monitor: e.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Select a service…</option>
                  {services.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="rep-title">
                  Problem summary
                </label>
                <input
                  id="rep-title"
                  required
                  value={reportForm.title}
                  onChange={(e) => setReportForm((f) => ({ ...f, title: e.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="e.g. Login page returns 500"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="rep-desc">
                Details
              </label>
              <textarea
                id="rep-desc"
                rows={3}
                value={reportForm.description}
                onChange={(e) => setReportForm((f) => ({ ...f, description: e.target.value }))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                placeholder="What happened, when, and how to reproduce it?"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="rep-name">
                  Your name (optional)
                </label>
                <input
                  id="rep-name"
                  value={reportForm.reporterName}
                  onChange={(e) => setReportForm((f) => ({ ...f, reporterName: e.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="rep-email">
                  Your email (optional)
                </label>
                <input
                  id="rep-email"
                  type="email"
                  value={reportForm.reporterEmail}
                  onChange={(e) => setReportForm((f) => ({ ...f, reporterEmail: e.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
              >
                {submitting ? 'Submitting…' : 'Submit report'}
              </button>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {user && (
          <p className="mt-4 text-sm text-slate-400">
            Logged in as {user.name} · <Link to="/dashboard" className="font-medium text-blue-600 hover:underline">Open dashboard</Link>
          </p>
        )}
      </section>
    </div>
  );
}
