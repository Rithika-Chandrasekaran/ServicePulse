import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage, monitorService, analyticsService } from '../services/api.js';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import DashboardCard from '../components/DashboardCard.jsx';
import { formatDateTime, formatPercent, formatResponseTime } from '../utils/formatters.js';

export default function ServiceDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [monitor, setMonitor] = useState(null);
  const [history, setHistory] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [checking, setChecking] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [detailRes, analyticsRes] = await Promise.all([
        monitorService.get(id, { historyLimit: 100 }),
        analyticsService.service(id).catch(() => null),
      ]);
      setMonitor(detailRes.data?.monitor || null);
      setHistory(detailRes.data?.history || []);
      setAnalytics(analyticsRes?.data?.data || analyticsRes?.data || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleCheckNow = async () => {
    setActionError('');
    setChecking(true);
    try {
      await monitorService.checkNow(id);
      await load();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Delete this service and its history?')) return;
    try {
      await monitorService.remove(id);
      navigate('/services', { replace: true });
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  if (loading) return <Loading label="Loading service…" />;
  if (error) {
    return (
      <div className="space-y-4">
        <ErrorMessage message={error} onRetry={load} />
        <Link to="/services" className="text-sm font-medium text-blue-600 hover:underline">
          ← Back to services
        </Link>
      </div>
    );
  }
  if (!monitor) {
    return (
      <EmptyState
        title="Service not found"
        subtitle="It may have been deleted, or you may not have access to it."
        action={
          <Link to="/services" className="text-sm font-medium text-blue-600 hover:underline">
            Back to services
          </Link>
        }
      />
    );
  }

  const checks = analytics?.checks || history;
  const uptime = analytics?.uptimePercent ?? monitor.uptime30d;
  const avgResponse = analytics?.avgResponseTimeMs ?? null;
  const recentAvg = checks.filter((c) => c.responseTimeMs != null);
  const computedAvg = recentAvg.length
    ? Math.round(recentAvg.reduce((a, c) => a + c.responseTimeMs, 0) / recentAvg.length)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/services" className="text-sm font-medium text-blue-600 hover:underline">
            ← Services
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{monitor.name}</h1>
          <p className="mt-1 break-all text-sm text-slate-500">{monitor.url}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={monitor.status} />
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/20">
            {monitor.active ? 'Monitoring active' : 'Monitoring paused'}
          </span>
        </div>
      </div>

      {actionError && <ErrorMessage message={actionError} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardCard title="Current status" value={monitor.status} subtitle={`HTTP ${monitor.lastHttpStatus ?? '—'}`} accent={monitor.status === 'UP' ? 'emerald' : monitor.status === 'DOWN' ? 'red' : 'navy'} />
        <DashboardCard title="Last response time" value={formatResponseTime(monitor.lastResponseTimeMs)} subtitle="Most recent check" accent="navy" />
        <DashboardCard title="Average response time" value={formatResponseTime(avgResponse ?? computedAvg)} subtitle="From check history" accent="blue" />
        <DashboardCard title="Uptime (30 days)" value={formatPercent(uptime)} subtitle="Successful checks / total" accent="emerald" />
      </div>

      <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-600">
            <p>
              <span className="font-medium text-slate-900">Created by</span>{' '}
              {monitor.createdBy?.name || '—'} · <span className="font-medium text-slate-900">Interval</span>{' '}
              {Math.round((monitor.intervalMs || 60000) / 1000)}s ·{' '}
              <span className="font-medium text-slate-900">Last checked</span> {formatDateTime(monitor.lastCheckedAt)}
            </p>
          </div>
          {isAdmin && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={checking}
                onClick={handleCheckNow}
                className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
              >
                {checking ? 'Checking…' : 'Check now'}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Monitoring history</h2>
          <p className="text-sm text-slate-500">Most recent checks recorded in MongoDB.</p>
        </div>
        {checks.length === 0 ? (
          <div className="px-5 py-8">
            <EmptyState
              title="No checks recorded yet"
              subtitle={
                monitor.active
                  ? 'The scheduler will check this URL on its interval. Use “Check now” to run one immediately.'
                  : 'Monitoring is paused. Resume it from the Services page to start recording checks.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Checked at</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">HTTP</th>
                  <th className="px-5 py-3 font-medium">Response time</th>
                  <th className="px-5 py-3 font-medium">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {checks.slice(0, 50).map((c) => (
                  <tr key={c._id || `${c.checkedAt}-${c.httpStatus}`} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-600">{formatDateTime(c.checkedAt)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-5 py-3 text-slate-600">{c.httpStatus ?? '—'}</td>
                    <td className="px-5 py-3 text-slate-600">{formatResponseTime(c.responseTimeMs)}</td>
                    <td className="max-w-xs truncate px-5 py-3 text-slate-500">{c.error || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
