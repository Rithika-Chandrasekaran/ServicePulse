const SEVERITY_STYLES = {
  Low: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  Medium: 'bg-amber-100 text-amber-800 ring-amber-600/20',
  High: 'bg-orange-100 text-orange-700 ring-orange-600/20',
  Critical: 'bg-red-100 text-red-700 ring-red-600/20',
};

export default function SeverityBadge({ severity }) {
  const style = SEVERITY_STYLES[severity] || SEVERITY_STYLES.Medium;
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}>
      {severity || '—'}
    </span>
  );
}
