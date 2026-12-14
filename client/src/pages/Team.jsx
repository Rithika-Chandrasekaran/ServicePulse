import { useState } from 'react';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage, userService } from '../services/api.js';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Modal from '../components/Modal.jsx';
import { formatDateTime } from '../utils/formatters.js';

const emptyForm = { name: '', email: '', password: '', role: 'technical' };

export default function Team() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await userService.list();
    return res.data?.users ?? [];
  }, []);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const users = data || [];

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({ name: u.name, email: u.email, password: '', role: u.role });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (editing) {
        const payload = { name: form.name.trim(), email: form.email.trim(), role: form.role };
        if (form.password.trim()) payload.password = form.password;
        await userService.update(editing._id, payload);
      } else {
        await userService.create({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
        });
      }
      setFormOpen(false);
      refetch();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u) => {
    setActionError('');
    setBusyId(u._id);
    try {
      await userService.update(u._id, { isActive: u.isActive === false ? true : false });
      refetch();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (u) => {
    if (u._id === user?._id) {
      setActionError('You cannot delete your own account.');
      return;
    }
    if (!window.confirm(`Delete ${u.name} (${u.email})?`)) return;
    setActionError('');
    setBusyId(u._id);
    try {
      await userService.remove(u._id);
      refetch();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Loading label="Loading team…" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Team Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Admins manage services; technical members work assigned incidents.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400"
        >
          + Add team member
        </button>
      </div>

      {error && <ErrorMessage message={error} onRetry={refetch} />}
      {actionError && <ErrorMessage message={actionError} />}

      {users.length === 0 ? (
        <EmptyState
          title="No team members yet"
          subtitle="Create a technical account so incidents can be assigned."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-medium text-white hover:bg-pulse-400"
            >
              Add team member
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Member</th>
                <th className="px-5 py-3 font-medium">Role</th>
                <th className="hidden px-5 py-3 font-medium md:table-cell">Status</th>
                <th className="hidden px-5 py-3 font-medium lg:table-cell">Created</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u._id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-slate-900">
                      {u.name}
                      {u._id === user?._id && <span className="ml-2 text-xs font-normal text-slate-400">(you)</span>}
                    </p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                        u.role === 'admin'
                          ? 'bg-navy-900 text-white ring-navy-900'
                          : 'bg-blue-50 text-blue-700 ring-blue-600/20'
                      }`}
                    >
                      {u.role === 'admin' ? 'Admin' : 'Technical'}
                    </span>
                  </td>
                  <td className="hidden px-5 py-3.5 md:table-cell">
                    <span className={u.isActive === false ? 'text-red-600' : 'text-emerald-600'}>
                      {u.isActive === false ? 'Deactivated' : 'Active'}
                    </span>
                  </td>
                  <td className="hidden px-5 py-3.5 text-slate-600 lg:table-cell">{formatDateTime(u.createdAt)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u._id}
                        onClick={() => handleToggleActive(u)}
                        className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {u.isActive === false ? 'Activate' : 'Deactivate'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u._id || u._id === user?._id}
                        onClick={() => handleDelete(u)}
                        className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Delete
                      </button>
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
        title={editing ? 'Edit team member' : 'Add team member'}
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
              form="team-form"
              disabled={saving}
              className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
            >
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create member'}
            </button>
          </>
        }
      >
        <form id="team-form" onSubmit={handleSave} className="space-y-4">
          <ErrorMessage message={formError} />
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="team-name">
              Full name
            </label>
            <input
              id="team-name"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="Alex Morgan"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="team-email">
              Email
            </label>
            <input
              id="team-email"
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="alex@example.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="team-password">
              {editing ? 'New password (leave blank to keep current)' : 'Password'}
            </label>
            <input
              id="team-password"
              type="password"
              autoComplete="new-password"
              required={!editing}
              minLength={6}
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="••••••••"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="team-role">
              Role
            </label>
            <select
              id="team-role"
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="technical">Technical</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
