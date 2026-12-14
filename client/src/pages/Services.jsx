import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage, monitorService } from '../services/api.js';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Modal from '../components/Modal.jsx';
import { formatDateTime, formatPercent, formatResponseTime } from '../utils/formatters.js';

const INTERVALS = [
  { label: 'Every minute', value: 60000 },
  { label: 'Every 5 minutes', value: 300000 },
  { label: 'Every 15 minutes', value: 900000 },
  { label: 'Every 30 minutes', value: 1800000 },
  { label: 'Every hour', value: 3600000 },
];

const emptyForm = { name: '', url: '', intervalMs: 60000, active: true };

export default function Services() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await monitorService.list();
    return res.data?.monitors ?? [];
  }, [user?._id]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');

  const monitors = data || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monitors.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.url.toLowerCase().includes(q);
    });
  }, [monitors, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (m) => {
    setEditing(m);
    setForm({
      name: m.name,
      url: m.url,
      intervalMs: m.intervalMs || 60000,
      active: Boolean(m.active),
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        url: form.url.trim(),
        intervalMs: Number(form.intervalMs),
        active: form.active,
      };
      if (editing) {
        await monitorService.update(editing._id, payload);
      } else {
        await monitorService.create(payload);
      }
      setFormOpen(false);
      refetch();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (m) => {
    setActionError('');
    setBusyId(m._id);
    try {
      await monitorService.update(m._id, { active: !m.active });
      refetch();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckNow = async (m) => {
    setActionError('');
    setBusyId(m._id);
    try {
      await monitorService.checkNow(m._id);
      refetch();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (m) => {
    if (!window.confirm(`Delete "${m.name}"? Its check history will also be removed.`)) return;
    setActionError('');
    setBusyId(m._id);
    try {
      await monitorService.remove(m._id);
      refetch();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Loading label="Loading services…" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Services</h1>
          <p className="mt-1 text-sm text-slate-500">
            {monitors.length} monitored service{monitors.length === 1 ? '' : 's'}
            {isAdmin ? '' : ' created by you'}
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400"
          >
            + Add service
          </button>
        )}
      </div>

      {error && <ErrorMessage message={error} onRetry={refetch} />}
      {actionError && <ErrorMessage message={actionError} />}

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or URL…"
          className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          aria-label="Filter by status"
        >
          <option value="ALL">All statuses</option>
          <option value="UP">UP</option>
          <option value="DOWN">DOWN</option>
          <option value="UNKNOWN">Unknown</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={monitors.length === 0 ? 'No services yet' : 'No services match your filters'}
          subtitle={
            monitors.length === 0
              ? 'Register a public website or API URL and ServicePulse will check it on a schedule.'
              : 'Try a different search or status filter.'
          }
          action={
            isAdmin && monitors.length === 0 ? (
              <button
                type="button"
                onClick={openCreate}
                className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-medium text-white hover:bg-pulse-400"
              >
                Add your first service
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Service</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="hidden px-5 py-3 font-medium md:table-cell">Response</th>
                <th className="hidden px-5 py-3 font-medium lg:table-cell">Uptime 30d</th>
                <th className="hidden px-5 py-3 font-medium xl:table-cell">Last checked</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <tr key={m._id} className="hover:bg-slate-50">
                  <td className="max-w-xs px-5 py-3.5">
                    <Link to={`/services/${m._id}`} className="font-medium text-slate-900 hover:underline">
                      {m.name}
                    </Link>
                    <p className="truncate text-xs text-slate-500">{m.url}</p>
                    {!m.active && <p className="text-xs font-medium text-slate-400">Monitoring paused</p>}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={m.status} />
                  </td>
                  <td className="hidden px-5 py-3.5 text-slate-600 md:table-cell">
                    {formatResponseTime(m.lastResponseTimeMs)}
                  </td>
                  <td className="hidden px-5 py-3.5 text-slate-600 lg:table-cell">{formatPercent(m.uptime30d)}</td>
                  <td className="hidden px-5 py-3.5 text-slate-600 xl:table-cell">{formatDateTime(m.lastCheckedAt)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Link
                        to={`/services/${m._id}`}
                        className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Details
                      </Link>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === m._id}
                            onClick={() => handleCheckNow(m)}
                            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Check now
                          </button>
                          <button
                            type="button"
                            disabled={busyId === m._id}
                            onClick={() => handleToggleActive(m)}
                            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {m.active ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busyId === m._id}
                            onClick={() => handleDelete(m)}
                            className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit service' : 'Add monitored service'}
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
              form="service-form"
              disabled={saving}
              className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
            >
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add service'}
            </button>
          </>
        }
      >
        <form id="service-form" onSubmit={handleSave} className="space-y-4">
          <ErrorMessage message={formError} />
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="svc-name">
              Service name
            </label>
            <input
              id="svc-name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="Production API"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="svc-url">
              Public URL
            </label>
            <input
              id="svc-url"
              required
              type="url"
              value={form.url}
              onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="https://example.com/health"
            />
            <p className="mt-1 text-xs text-slate-400">
              Only public http/https endpoints. Localhost and private IPs are blocked for security.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="svc-interval">
                Check interval
              </label>
              <select
                id="svc-interval"
                value={form.intervalMs}
                onChange={(e) => setForm((f) => ({ ...f, intervalMs: Number(e.target.value) }))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {INTERVALS.map((i) => (
                  <option key={i.value} value={i.value}>
                    {i.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="svc-active">
                Monitoring
              </label>
              <select
                id="svc-active"
                value={form.active ? 'active' : 'paused'}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.value === 'active' }))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
