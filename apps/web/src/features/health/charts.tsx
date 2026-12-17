/**
 * Small, dependency-free charts drawn with SVG + theme tokens, so they adapt to all six themes.
 */
import { motion } from 'framer-motion';

export interface Bar {
  key: string;
  label: string;
  value: number;
  color?: string;
  title: string;
}

/** Responsive bar chart. Bars stretch horizontally; labels are HTML so text never distorts. */
export function BarChart({
  bars,
  goal,
  goalLabel,
  height = 160,
  ariaLabel,
  labelEvery = 1,
}: {
  bars: Bar[];
  goal?: number;
  goalLabel?: string;
  height?: number;
  ariaLabel: string;
  labelEvery?: number;
}) {
  const max = Math.max(goal ?? 0, ...bars.map((b) => b.value), 1) * 1.1;
  const n = Math.max(bars.length, 1);
  const w = 100 / n;
  return (
    <figure aria-label={ariaLabel} className="w-full">
      <div className="relative" style={{ height }}>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-full w-full" role="img">
          <title>{ariaLabel}</title>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2="100" y1={height * f} y2={height * f} stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="2 4" />
          ))}
          {bars.map((b, i) => {
            const h = (b.value / max) * height;
            return (
              <motion.rect
                key={b.key}
                x={i * w + w * 0.15}
                width={w * 0.7}
                rx={Math.min(1.2, w * 0.2)}
                initial={{ y: height, height: 0 }}
                animate={{ y: height - h, height: h }}
                transition={{ duration: 0.5, delay: i * 0.015 }}
                fill={b.color ?? 'var(--c1)'}
              >
                <title>{b.title}</title>
              </motion.rect>
            );
          })}
          {goal !== undefined && goal > 0 && (
            <line x1="0" x2="100" y1={height - (goal / max) * height} y2={height - (goal / max) * height} stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />
          )}
        </svg>
        {goal !== undefined && goal > 0 && goalLabel && (
          <span className="absolute right-0 rounded-md bg-surface px-1.5 text-[10px] font-semibold text-accent" style={{ top: Math.max(0, height - (goal / max) * height - 16) }}>
            {goalLabel}
          </span>
        )}
      </div>
      <div className="mt-1 flex">
        {bars.map((b, i) => (
          <span key={b.key} className="flex-1 truncate text-center text-[10px] text-muted" aria-hidden>
            {i % labelEvery === 0 ? b.label : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Area/line chart for 0–1 ratios (e.g. completion %). */
export function AreaChart({ points, height = 120, ariaLabel, color = 'var(--c1)' }: { points: { label: string; value: number }[]; height?: number; ariaLabel: string; color?: string }) {
  const n = points.length;
  if (n < 2) return null;
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => height - Math.max(0, Math.min(1, v)) * (height - 8) - 4;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join(' ');
  const area = `${line} L100 ${height} L0 ${height} Z`;
  const gid = `area-${ariaLabel.replace(/\W/g, '')}`;
  return (
    <figure aria-label={ariaLabel}>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img">
        <title>{ariaLabel}</title>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.45" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2="100" y1={y(f)} y2={y(f)} stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="2 4" />
        ))}
        <motion.path d={area} fill={`url(#${gid})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
        <motion.path d={line} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8 }} />
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-muted" aria-hidden>
        <span>{points[0]!.label}</span>
        <span>{points[n - 1]!.label}</span>
      </div>
    </figure>
  );
}
