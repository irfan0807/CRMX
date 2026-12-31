import { cn } from '@/lib/utils';

/** Named rows with a bar each, longest first as given. The figure is always written out. */
export function BarList({ rows, empty = 'Nothing to show yet.' }: {
  rows: Array<{ label: string; value: number; text?: string }>;
  empty?: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="font-medium tabular-nums">{r.text ?? r.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One column per day or month, with the first and last named and every figure on hover or focus. */
export function ColumnChart({ label, points, max, empty = 'Nothing to show yet.', className }: {
  label: string;
  points: Array<{ label: string; value: number; text?: string }>;
  max?: number;
  empty?: string;
  className?: string;
}) {
  if (points.length === 0 || points.every((p) => p.value === 0)) {
    return <p className="py-12 text-center text-sm text-muted-foreground">{empty}</p>;
  }
  const top = max ?? Math.max(...points.map((p) => p.value));
  return (
    <figure className={className}>
      <div className="flex h-48 items-end gap-1 border-b" role="img" aria-label={`${label}: ${points.map((p) => `${p.label} ${p.text ?? p.value}`).join(', ')}`}>
        {points.map((p) => (
          <div key={p.label} className="flex h-full min-w-0 flex-1 items-end" title={`${p.label}: ${p.text ?? p.value}`}>
            <div className={cn('w-full rounded-t bg-primary hover:opacity-80', p.value === 0 && 'bg-transparent')} style={{ height: `${(p.value / top) * 100}%` }} />
          </div>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{points[0].label}</span>
        <span>Highest: {Math.max(...points.map((p) => p.value)).toLocaleString('en-IN')}</span>
        <span>{points[points.length - 1].label}</span>
      </figcaption>
    </figure>
  );
}
