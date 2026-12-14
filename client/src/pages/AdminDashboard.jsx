import { Link } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../context/AuthContext.jsx';
import { analyticsService, monitorService, incidentService } from '../services/api.js';
import DashboardCard from '../components/DashboardCard.jsx';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import SeverityBadge from '../components/SeverityBadge.jsx';
import { formatDateTime, formatPercent, formatRelative, formatResponseTime } from '../utils/formatters.js';

const icon = (path) => (
  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
    <path strokeLinecap="round" strokeLinejoin="round" d={path} />
  </svg>
);

export default function AdminDashboard() {
  const { user } = useAuth();

  const { data, loading, error, refetch } = useAsync(async () => {
    const [dashRes, monitorsRes, incidentsRes] = await Promise.all([
      analyticsService.dashboard(),
      monitorService.list(),
      incidentService.list({ status: 'Open' }),
    ]);
    const dash = dashRes.data?.data ?? dashRes.data ?? {};
    const monitors = monitorsRes.data?.monitors ?? [];
    const recentIncidents = (incidentsRes.data?.incidents ?? []).slice(0, 6);
    return { ...dash, monitors, recentIncidents };
  }, [user?.role]);

  if (loading) return <Loading label="Loading dashboard…" />;
  if (error) {
    return (
      <div>
        <ErrorMessage message={error} onRetry={refetch} />
      </div>
    );
  }

  const s = data || {};
  const summary = s.summary || {};
  const monitors = s.monitors || [];
  const recentIncidents = s.recentIncidents || [];

  const totalServices = summary.totalServices ?? monitors.length;
  const operational = summary.operationalServices ?? monitors.filter((m) => m.status === 'UP').length;
  const down = summary.downServices ?? monitors.filter((m) => m.status === 'DOWN').length;
  const activeIncidents = summary.activeIncidents ?? recentIncidents.length;
  const avgResponse = summary.avgResponseTimeMs ?? null;
  const uptime = summary.overallUptimePercent ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">
            Live overview from MongoDB — {user?.role === 'admin' ? 'all monitored services' : 'your assigned work'}
          </p>
        </div>
        <button
          type="button"
          onClick={refetch}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <DashboardCard
          title="Total monitored services"
          value={totalServices}
          subtitle="Registered in ServicePulse"
          accent="blue"
          icon={icon('M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1h3a1 1 0 001-1V10')}
        />
        <DashboardCard
          title="Operational services"
          value={operational}
          subtitle="Currently reporting UP"
          accent="emerald"
          icon={icon('M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z')}
        />
        <DashboardCard
          title="Down services"
          value={down}
          subtitle="Currently reporting DOWN"
          accent="red"
          icon={icon('M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z')}
        />
        <DashboardCard
          title="Active incidents"
          value={activeIncidents}
          subtitle="Open or in progress"
          accent="amber"
          icon={icon('M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z')}
        />
        <DashboardCard
          title="Average response time"
          value={formatResponseTime(avgResponse)}
          subtitle="Across recent checks"
          accent="navy"
          icon={icon('M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z')}
        />
        <DashboardCard
          title="Uptime (30 days)"
          value={formatPercent(uptime)}
          subtitle="Across all services"
          accent="emerald"
          icon={icon('M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z M15 12a3 3 0 11-6 0 3 3 0 016 0z')}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Service health overview</h2>
            <Link to="/services" className="text-sm font-medium text-blue-600 hover:underline">
              Manage services →
            </Link>
          </div>
          {monitors.length === 0 ? (
            <EmptyState
              title="No services monitored yet"
              subtitle="Add your first service to start receiving health checks and automatic incident detection."
              action={
                user?.role === 'admin' ? (
                  <Link
                    to="/services"
                    className="inline-flex rounded-lg bg-pulse-500 px-4 py-2 text-sm font-medium text-white hover:bg-pulse-400"
                  >
                    Add a service
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {monitors.slice(0, 8).map((m) => (
                <div key={m._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link to={`/services/${m._id}`} className="font-medium text-slate-900 hover:underline">
                      {m.name}
                    </Link>
                    <p className="truncate text-sm text-slate-500">{m.url}</p>
                  </div>
                  <div className="flex items-center gap-4 text-sm text-slate-500">
                    <span>{formatResponseTime(m.lastResponseTimeMs)}</span>
                    <span className="hidden sm:inline">{formatRelative(m.lastCheckedAt)}</span>
                    <StatusBadge status={m.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent incidents</h2>
            <Link to="/incidents" className="text-sm font-medium text-blue-600 hover:underline">
              View all →
            </Link>
          </div>
          {recentIncidents.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No active incidents. All clear.</p>
          ) : (
            <div className="space-y-3">
              {recentIncidents.map((inc) => (
                <Link
                  key={inc._id}
                  to={`/incidents/${inc._id}`}
                  className="block rounded-lg border border-slate-100 p-3 hover:border-slate-200 hover:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">{inc.title}</p>
                    <SeverityBadge severity={inc.severity} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {inc.monitor?.name || 'Service'} · {formatDateTime(inc.openedAt)}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
