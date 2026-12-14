export default function Loading({ label = 'Loading…' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12" role="status" aria-label={label}>
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
      <span className="text-sm text-slate-500">{label}</span>
    </div>
  );
}
