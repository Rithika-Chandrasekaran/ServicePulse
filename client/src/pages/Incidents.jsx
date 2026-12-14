import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage, incidentService, monitorService, userService } from '../services/api.js';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import SeverityBadge from '../components/SeverityBadge.jsx';
import Modal from '../components/Modal.jsx';
import { formatDateTime } from '../utils/formatters.js';

export default function Incidents() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const { data, loading, error, refetch } = useAsync(async () => {
    const params = {};
    const res = await incidentService.list(params);
    return res.data?.incidents ?? [];
  }, [user?._id]);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [monitors, setMonitors] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [form, setForm] = useState({ monitor: '', title: '', description: '', severity: 'Medium', assignedTo: '' });

  const openCreate = async () => {
    setFormError('');
    setForm({ monitor: '', title: '', description: '', severity: 'Medium', assignedTo: '' });
    try {
      const [mRes, uRes] = await Promise.all([
        monitorService.list(),
        isAdmin ? userService.list() : Promise.resolve(null),
      ]);
      setMonitors(mRes.data?.monitors ?? []);
      const users = uRes?.data?.users ?? [];
      setTechnicians(users.filter((u) => u.role === 'technical'));
    } catch (err) {
      setFormError(getErrorMessage(err));
    }
    setFormOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const { data: created } = await incidentService.create({
        monitor: form.monitor,
        title: form.title.trim(),
        description: form.description.trim(),
        severity: form.severity,
      });
      if (form.assignedTo && created?.incident?._id) {
        await incidentService.assign(created.incident._id, form.assignedTo).catch(() => {});
      }
      setFormOpen(false);
      refetch();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const incidents = data || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (statusFilter !== 'ALL' && inc.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && inc.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        inc.title.toLowerCase().includes(q) ||
        (inc.monitor?.name || '').toLowerCase().includes(q)
      );
    });
  }, [incidents, statusFilter, severityFilter, search]);

  if (loading) return <Loading label="Loading incidents…" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Incidents</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin ? 'All incidents across services' : 'Incidents assigned to you'}
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400"
          >
            + New incident
          </button>
        )}
      </div>

      {error && <ErrorMessage message={error} onRetry={refetch} />}

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title or service…"
          className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          aria-label="Filter by status"
        >
          <option value="ALL">All statuses</option>
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          aria-label="Filter by severity"
        >
          <option value="ALL">All severities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
          <option value="Critical">Critical</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={incidents.length === 0 ? 'No incidents yet' : 'No incidents match your filters'}
          subtitle={
            incidents.length === 0
              ? 'When a monitored service goes down, an incident is created automatically.'
              : 'Try different filters.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Incident</th>
                <th className="hidden px-5 py-3 font-medium md:table-cell">Service</th>
                <th className="px-5 py-3 font-medium">Severity</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="hidden px-5 py-3 font-medium lg:table-cell">Assignee</th>
                <th className="hidden px-5 py-3 font-medium xl:table-cell">Opened</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inc) => (
                <tr key={inc._id} className="hover:bg-slate-50">
                  <td className="max-w-xs px-5 py-3.5">
                    <Link to={`/incidents/${inc._id}`} className="font-medium text-slate-900 hover:underline">
                      {inc.title}
                    </Link>
                    <p className="text-xs capitalize text-slate-400">{inc.source}</p>
                  </td>
                  <td className="hidden px-5 py-3.5 md:table-cell">
                    {inc.monitor?._id ? (
                      <Link to={`/services/${inc.monitor._id}`} className="text-slate-600 hover:underline">
                        {inc.monitor.name}
                      </Link>
                    ) : (
                      <span className="text-slate-500">{inc.monitor?.name || '—'}</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <SeverityBadge severity={inc.severity} />
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={inc.status} />
                  </td>
                  <td className="hidden px-5 py-3.5 text-slate-600 lg:table-cell">
                    {inc.assignedTo?.name || 'Unassigned'}
                  </td>
                  <td className="hidden px-5 py-3.5 text-slate-600 xl:table-cell">{formatDateTime(inc.openedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Create manual incident"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="incident-form"
              disabled={saving}
              className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
            >
              {saving ? 'Creating…' : 'Create incident'}
            </button>
          </>
        }
      >
        <form id="incident-form" onSubmit={handleCreate} className="space-y-4">
          <ErrorMessage message={formError} />
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="inc-monitor">
              Service
            </label>
            <select
              id="inc-monitor"
              required
              value={form.monitor}
              onChange={(e) => setForm((f) => ({ ...f, monitor: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">Select a service…</option>
              {monitors.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="inc-title">
              Title
            </label>
            <input
              id="inc-title"
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="API returning 500 errors"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="inc-desc">
              Description
            </label>
            <textarea
              id="inc-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="What was observed?"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="inc-sev">
                Severity
              </label>
              <select
                id="inc-sev"
                value={form.severity}
                onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="inc-assignee">
                Assign to
              </label>
              <select
                id="inc-assignee"
                value={form.assignedTo}
                onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">Unassigned</option>
                {technicians.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
