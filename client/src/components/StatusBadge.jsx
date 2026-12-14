const STATUS_STYLES = {
  UP: 'bg-emerald-100 text-emerald-700 ring-emerald-600/20',
  DOWN: 'bg-red-100 text-red-700 ring-red-600/20',
  UNKNOWN: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  Open: 'bg-amber-100 text-amber-800 ring-amber-600/20',
  'In Progress': 'bg-blue-100 text-blue-700 ring-blue-600/20',
  Resolved: 'bg-emerald-100 text-emerald-700 ring-emerald-600/20',
};

const DOT_STYLES = {
  UP: 'bg-emerald-500',
  DOWN: 'bg-red-500',
  UNKNOWN: 'bg-slate-400',
  Open: 'bg-amber-500',
  'In Progress': 'bg-blue-500',
  Resolved: 'bg-emerald-500',
};

export default function StatusBadge({ status, showDot = true }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.UNKNOWN;
  const dot = DOT_STYLES[status] || DOT_STYLES.UNKNOWN;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}
    >
      {showDot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      {status}
    </span>
  );
}
