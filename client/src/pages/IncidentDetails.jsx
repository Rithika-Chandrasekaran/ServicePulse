import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage, incidentService, userService } from '../services/api.js';
import Loading from '../components/Loading.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import EmptyState from '../components/EmptyState.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import SeverityBadge from '../components/SeverityBadge.jsx';
import { formatDateTime, formatResponseTime } from '../utils/formatters.js';

export default function IncidentDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [incident, setIncident] = useState(null);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  const [statusDraft, setStatusDraft] = useState('Open');
  const [severityDraft, setSeverityDraft] = useState('Medium');
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [assigneeDraft, setAssigneeDraft] = useState('');
  const [noteText, setNoteText] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await incidentService.get(id);
      const inc = res.data?.incident || null;
      setIncident(inc);
      if (inc) {
        setStatusDraft(inc.status);
        setSeverityDraft(inc.severity);
        setResolutionDraft(inc.resolution || '');
        setAssigneeDraft(inc.assignedTo?._id || inc.assignedTo || '');
      }
      if (isAdmin) {
        const uRes = await userService.list().catch(() => null);
        const users = uRes?.data?.users ?? [];
        setTechnicians(users.filter((u) => u.role === 'technical'));
      }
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

  const applyIncident = (next) => {
    if (!next) return;
    setIncident(next);
    setStatusDraft(next.status);
    setSeverityDraft(next.severity);
    setResolutionDraft(next.resolution || '');
    setAssigneeDraft(next.assignedTo?._id || next.assignedTo || '');
  };

  const handleAssign = async () => {
    if (!assigneeDraft) return;
    setActionError('');
    setBusy(true);
    try {
      const res = await incidentService.assign(id, assigneeDraft);
      applyIncident(res.data?.incident);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setActionError('');
    setBusy(true);
    try {
      const payload = {
        status: statusDraft,
        resolution: resolutionDraft.trim(),
      };
      if (isAdmin) payload.severity = severityDraft;
      const res = await incidentService.update(id, payload);
      applyIncident(res.data?.incident);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setActionError('');
    setAddingNote(true);
    try {
      const res = await incidentService.addNote(id, noteText.trim());
      applyIncident(res.data?.incident);
      setNoteText('');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setAddingNote(false);
    }
  };

  if (loading) return <Loading label="Loading incident…" />;
  if (error) {
    return (
      <div className="space-y-4">
        <ErrorMessage message={error} onRetry={load} />
        <Link to="/incidents" className="text-sm font-medium text-blue-600 hover:underline">
          ← Back to incidents
        </Link>
      </div>
    );
  }
  if (!incident) {
    return (
      <EmptyState
        title="Incident not found"
        subtitle="It may not exist, or you may not have access to it."
        action={
          <Link to="/incidents" className="text-sm font-medium text-blue-600 hover:underline">
            Back to incidents
          </Link>
        }
      />
    );
  }

  const monitor = incident.monitor || {};

  return (
    <div className="space-y-6">
      <div>
        <Link to="/incidents" className="text-sm font-medium text-blue-600 hover:underline">
          ← Incidents
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{incident.title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {monitor.name ? (
                <>
                  Service:{' '}
                  <Link to={`/services/${monitor._id}`} className="font-medium text-blue-600 hover:underline">
                    {monitor.name}
                  </Link>{' '}
                  · {monitor.url}
                </>
              ) : (
                'Service details unavailable'
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <StatusBadge status={incident.status} />
            <SeverityBadge severity={incident.severity} />
          </div>
        </div>
      </div>

      {actionError && <ErrorMessage message={actionError} />}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
            <h2 className="text-base font-semibold text-slate-900">Description</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
              {incident.description || 'No description provided.'}
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-slate-400">Source</dt>
                <dd className="mt-0.5 font-medium capitalize text-slate-800">{incident.source}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Opened</dt>
                <dd className="mt-0.5 font-medium text-slate-800">{formatDateTime(incident.openedAt)}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Resolved</dt>
                <dd className="mt-0.5 font-medium text-slate-800">{formatDateTime(incident.resolvedAt)}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Assignee</dt>
                <dd className="mt-0.5 font-medium text-slate-800">{incident.assignedTo?.name || 'Unassigned'}</dd>
              </div>
            </dl>
            {monitor._id && (
              <p className="mt-4 text-sm text-slate-500">
                Service now: <StatusBadge status={monitor.status} /> · Last check{' '}
                {formatDateTime(monitor.lastCheckedAt)} · {formatResponseTime(monitor.lastResponseTimeMs)}
              </p>
            )}
          </section>

          <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
            <h2 className="text-base font-semibold text-slate-900">Investigation notes</h2>
            <div className="mt-4 space-y-4">
              {(incident.notes || []).length === 0 ? (
                <p className="text-sm text-slate-500">No notes yet. Add the first investigation update below.</p>
              ) : (
                (incident.notes || []).map((note, idx) => (
                  <article key={note._id || idx} className="rounded-lg bg-slate-50 p-4">
                    <p className="whitespace-pre-wrap text-sm text-slate-700">{note.text}</p>
                    <p className="mt-2 text-xs text-slate-400">
                      {note.author?.name || 'Team member'} · {formatDateTime(note.createdAt)}
                    </p>
                  </article>
                ))
              )}
            </div>

            <form onSubmit={handleAddNote} className="mt-5 border-t border-slate-100 pt-5">
              <label className="block text-sm font-medium text-slate-700" htmlFor="note-text">
                Add investigation note
              </label>
              <textarea
                id="note-text"
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                placeholder="What did you check? What did you find?"
              />
              <button
                type="submit"
                disabled={addingNote || !noteText.trim()}
                className="mt-3 rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
              >
                {addingNote ? 'Adding…' : 'Add note'}
              </button>
            </form>
          </section>
        </div>

        <div className="space-y-6">
          {isAdmin && (
            <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
              <h2 className="text-base font-semibold text-slate-900">Assignment</h2>
              <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor="assignee">
                Technical team member
              </label>
              <select
                id="assignee"
                value={assigneeDraft}
                onChange={(e) => setAssigneeDraft(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">Select…</option>
                {technicians.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name} ({t.email})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !assigneeDraft}
                onClick={handleAssign}
                className="mt-3 w-full rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                Assign incident
              </button>
              {technicians.length === 0 && (
                <p className="mt-2 text-xs text-slate-400">
                  No technical users yet — create one on the Team page.
                </p>
              )}
            </section>
          )}

          <form onSubmit={handleUpdate} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
            <h2 className="text-base font-semibold text-slate-900">Update incident</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="inc-status">
                  Status
                </label>
                <select
                  id="inc-status"
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option>Open</option>
                  <option>In Progress</option>
                  <option>Resolved</option>
                </select>
              </div>
              {isAdmin && (
                <div>
                  <label className="block text-sm font-medium text-slate-700" htmlFor="inc-severity">
                    Severity
                  </label>
                  <select
                    id="inc-severity"
                    value={severityDraft}
                    onChange={(e) => setSeverityDraft(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option>Low</option>
                    <option>Medium</option>
                    <option>High</option>
                    <option>Critical</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="inc-resolution">
                  Resolution details
                </label>
                <textarea
                  id="inc-resolution"
                  rows={4}
                  value={resolutionDraft}
                  onChange={(e) => setResolutionDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="How was this resolved?"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-pulse-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pulse-400 disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Save updates'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
