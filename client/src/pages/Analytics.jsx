import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../context/AuthContext.jsx';
import { analyticsService, monitorService, incidentService } from '../services/api.js';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import DashboardCard from '../components/DashboardCard.jsx';
import { formatDateTime, formatPercent, formatResponseTime } from '../utils/formatters.js';

function BarChart({ title, subtitle, bars }) {
  const max = Math.max(1, ...bars.map((b) => b.value || 0));
  return (
    <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      {bars.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">No data in this range yet.</p>
      ) : (
        <div className="mt-5 flex h-44 items-end gap-2">
          {bars.map((b, i) => (
            <div key={`${b.label}-${i}`} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <div className="flex w-full items-end justify-center" style={{ height: '100%' }}>
                <div
                  className="w-full max-w-10 rounded-t-md bg-pulse-500 transition-all group-hover:bg-pulse-400"
                  style={{ height: `${Math.max(4, ((b.value || 0) / max) * 100)}%` }}
                  title={`${b.label}: ${b.display}`}
                />
              </div>
              <span className="w-full truncate text-center text-[11px] text-slate-400">{b.label}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function Analytics() {
  const { user } = useAuth();
  const [rangeDays, setRangeDays] = useState(30);

  const { data, loading, error, refetch } = useAsync(async () => {
    const [dashRes, monitorsRes, incidentsRes] = await Promise.all([
      analyticsService.dashboard().catch(() => null),
      monitorService.list(),
      incidentService.list(),
    ]);
    const dash = dashRes?.data?.data ?? dashRes?.data ?? {};
    const monitors = monitorsRes.data?.monitors ?? [];
    const incidents = incidentsRes.data?.incidents ?? [];

    // Per-service detail (uptime from monitor docs / analytics payload when available)
    const serviceDetails = await Promise.all(
      monitors.map(async (m) => {
        try {
          const res = await analyticsService.service(m._id);
          const d = res.data?.data ?? res.data ?? {};
          return {
            monitor: d.monitor || m,
            uptimePercent: d.uptimePercent ?? m.uptime30d,
            avgResponseTimeMs: d.avgResponseTimeMs ?? m.lastResponseTimeMs,
            checks: d.checks || d.history || [],
            incidents: d.incidents || [],
          };
        } catch {
          return {
            monitor: m,
            uptimePercent: m.uptime30d,
            avgResponseTimeMs: m.lastResponseTimeMs,
            checks: [],
            incidents: [],
          };
        }
      })
    );

    return { dash, monitors, incidents, serviceDetails };
  }, [user?._id, rangeDays]);

  const derived = useMemo(() => {
    if (!data) return null;
    const cutoff = Date.now() - rangeDays * 24 * 60 * 60 * 1000;

    const inRangeChecks = data.serviceDetails.flatMap((s) =>
      (s.checks || [])
        .filter((c) => new Date(c.checkedAt).getTime() >= cutoff)
        .map((c) => ({ ...c, monitorName: s.monitor.name }))
    );

    // Daily response-time trend (average ms per day) from gathered checks
    const byDay = new Map();
    for (const c of inRangeChecks) {
      if (c.responseTimeMs == null) continue;
      const d = new Date(c.checkedAt);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const cur = byDay.get(key) || { label, total: 0, count: 0 };
      cur.total += c.responseTimeMs;
      cur.count += 1;
      byDay.set(key, cur);
    }
    const responseBars = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([, v]) => {
        const avg = Math.round(v.total / Math.max(1, v.count));
        return { label: v.label, value: avg, display: formatResponseTime(avg) };
      });

    // Daily incident counts
    const incByDay = new Map();
    for (const inc of data.incidents) {
      const t = new Date(inc.openedAt).getTime();
      if (Number.isNaN(t) || t < cutoff) continue;
      const d = new Date(inc.openedAt);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const cur = incByDay.get(key) || { label, count: 0 };
      cur.count += 1;
      incByDay.set(key, cur);
    }
    const incidentBars = [...incByDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([, v]) => ({ label: v.label, value: v.count, display: String(v.count) }));

    const totalChecks = inRangeChecks.length;
    const upChecks = inRangeChecks.filter((c) => c.status === 'UP').length;
    const computedUptime = totalChecks ? (upChecks / totalChecks) * 100 : null;
    const resp = inRangeChecks.filter((c) => c.responseTimeMs != null);
    const computedAvg = resp.length
      ? Math.round(resp.reduce((a, c) => a + c.responseTimeMs, 0) / resp.length)
      : null;

    return { responseBars, incidentBars, computedUptime, computedAvg, totalChecks };
  }, [data, rangeDays]);

  if (loading) return <Loading label="Loading analytics…" />;
  if (error) {
    return (
      <div>
        <ErrorMessage message={error} onRetry={refetch} />
      </div>
    );
  }

  const summary = data?.dash?.summary || {};
  const uptime = derived?.computedUptime ?? summary.overallUptimePercent ?? null;
  const avgResponse = derived?.computedAvg ?? summary.avgResponseTimeMs ?? null;
  const services = data?.serviceDetails || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Analytics</h1>
          <p className="mt-1 text-sm text-slate-500">Uptime, response trends, and incident history from live data.</p>
        </div>
        <div className="flex gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setRangeDays(d)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
                rangeDays === d
                  ? 'bg-navy-900 text-white'
                  : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <DashboardCard title="Overall uptime" value={formatPercent(uptime)} subtitle={`Last ${rangeDays} days (from checks)`} accent="emerald" />
        <DashboardCard title="Average response time" value={formatResponseTime(avgResponse)} subtitle={`Last ${rangeDays} days`} accent="blue" />
        <DashboardCard title="Checks in range" value={derived?.totalChecks ?? 0} subtitle="Recorded health checks" accent="navy" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <BarChart
          title="Response-time trend"
          subtitle="Average response time per day (last 14 days with data)"
          bars={derived?.responseBars || []}
        />
        <BarChart
          title="Incidents opened"
          subtitle="Incidents per day (last 14 days with data)"
          bars={derived?.incidentBars || []}
        />
      </div>

      <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Service-wise performance</h2>
          <p className="text-sm text-slate-500">Uptime and response per monitored service.</p>
        </div>
        {services.length === 0 ? (
          <div className="px-5 py-6">
            <EmptyState title="No services yet" subtitle="Add a monitored service to see its performance here." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Service</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Uptime</th>
                  <th className="px-5 py-3 font-medium">Avg response</th>
                  <th className="px-5 py-3 font-medium">Last check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {services.map((s) => (
                  <tr key={s.monitor._id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5">
                      <Link to={`/services/${s.monitor._id}`} className="font-medium text-slate-900 hover:underline">
                        {s.monitor.name}
                      </Link>
                      <p className="truncate text-xs text-slate-500">{s.monitor.url}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={s.monitor.status} />
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{formatPercent(s.uptimePercent)}</td>
                    <td className="px-5 py-3.5 text-slate-600">{formatResponseTime(s.avgResponseTimeMs)}</td>
                    <td className="px-5 py-3.5 text-slate-600">{formatDateTime(s.monitor.lastCheckedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
        <h2 className="text-base font-semibold text-slate-900">Incident history</h2>
        {(data?.incidents || []).length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No incidents recorded.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {(data.incidents || []).slice(0, 10).map((inc) => (
              <div key={inc._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <Link to={`/incidents/${inc._id}`} className="font-medium text-slate-900 hover:underline">
                  {inc.title}
                </Link>
                <div className="flex items-center gap-3 text-sm text-slate-500">
                  <span>{inc.monitor?.name || 'Service'}</span>
                  <span>{formatDateTime(inc.openedAt)}</span>
                  <StatusBadge status={inc.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
