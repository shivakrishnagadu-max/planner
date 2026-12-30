/**
 * Body & food visuals.
 *   Thali       — the day's targets as a thali: the plate fills with calories, and three katoris
 *                 fill with protein, fibre and water. Going over calories turns the rim amber
 *                 (no red, no alarms).
 *   WeightTrend — a small sparkline of logged weights.
 */
import { motion } from 'framer-motion';

export interface ThaliProps {
  kcal: { value: number; target: number };
  protein: { value: number; target: number };
  fiber: { value: number; target: number };
  water: { value: number; target: number };
  onWater?: () => void;
}

const pct = (v: number, t: number) => (t > 0 ? Math.max(0, Math.min(1, v / t)) : 0);
const fmt = (n: number) => Math.round(n).toLocaleString();

function Ring({ cx, cy, r, fill, color, width }: { cx: number; cy: number; r: number; fill: number; color: string; width: number }) {
  const c = 2 * Math.PI * r;
  return (<>
    <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--border)" strokeWidth={width} opacity={0.55} />
    <motion.circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round"
      strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, fill))) }}
      transform={`rotate(-90 ${cx} ${cy})`} transition={{ duration: 0.5, ease: 'easeOut' }} />
  </>);
}

function Katori({ cx, cy, r, fill, color, label, value, unit, onClick }: { cx: number; cy: number; r: number; fill: number; color: string; label: string; value: string; unit: string; onClick?: () => void }) {
  const body = (<>
    <circle cx={cx} cy={cy} r={r - 4} fill="var(--surface)" />
    <Ring cx={cx} cy={cy} r={r - 3} fill={fill} color={color} width={5} />
    <text x={cx} y={cy - 1} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--text)" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</text>
    <text x={cx} y={cy + 13} textAnchor="middle" fontSize={9.5} fontWeight={500} fill="var(--muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>{unit}</text>
    <text x={cx} y={cy + r + 15} textAnchor="middle" fontSize={11} fontWeight={600} fill="currentColor">{label}</text>
  </>);
  return onClick ? (
    <g role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick())} className="cursor-pointer outline-none" aria-label={`${label}: ${value} ${unit}. Add a glass`}>
      <title>Tap to add a glass of water</title>{body}
    </g>
  ) : (<g aria-label={`${label}: ${value} ${unit}`}>{body}</g>);
}

export function Thali({ kcal, protein, fiber, water, onWater }: ThaliProps) {
  const f = pct(kcal.value, kcal.target);
  const over = kcal.target > 0 && kcal.value > kcal.target;
  const left = Math.max(0, kcal.target - kcal.value);
  return (
    <svg viewBox="0 0 380 312" className="mx-auto block w-full max-w-[460px]" role="img" aria-label={`Plate: ${fmt(kcal.value)} of ${fmt(kcal.target)} kcal, protein ${fmt(protein.value)} of ${fmt(protein.target)} g, fibre ${fmt(fiber.value)} of ${fmt(fiber.target)} g, water ${(water.value / 1000).toFixed(1)} of ${(water.target / 1000).toFixed(1)} litres`}>
      {/* calorie plate: sleek 6px amber ring, flat pastel centre */}
      <circle cx={140} cy={155} r={112} fill="#F59E0B" opacity={0.07} />
      <Ring cx={140} cy={155} r={116} fill={f} color="#F59E0B" width={6} />
      <text x={140} y={150} textAnchor="middle" fontSize={30} fontWeight={600} fill="var(--text)" style={{ fontVariantNumeric: 'tabular-nums' }}>{fmt(kcal.value)}</text>
      <text x={140} y={170} textAnchor="middle" fontSize={11} fontWeight={500} fill="var(--muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>of {fmt(kcal.target)} kcal</text>
      <text x={140} y={188} textAnchor="middle" fontSize={11} fontWeight={600} fill={over ? '#B45309' : 'var(--muted)'} style={{ fontVariantNumeric: 'tabular-nums' }}>{over ? `${fmt(kcal.value - kcal.target)} over` : `${fmt(left)} left`}</text>
      <Katori cx={302} cy={46} r={38} fill={pct(protein.value, protein.target)} color="#A855F7" label="Protein" value={fmt(protein.value)} unit={`/ ${fmt(protein.target)} g`} />
      <Katori cx={324} cy={152} r={38} fill={pct(fiber.value, fiber.target)} color="#4ADE80" label="Fibre" value={fmt(fiber.value)} unit={`/ ${fmt(fiber.target)} g`} />
      <Katori cx={302} cy={258} r={36} fill={pct(water.value, water.target)} color="#38BDF8" label="Water" value={(water.value / 1000).toFixed(1)} unit={`/ ${(water.target / 1000).toFixed(1)} L`} onClick={onWater} />
    </svg>
  );
}

export function WeightTrend({ points, target }: { points: { date: string; kg: number }[]; target?: number | null }) {
  if (points.length < 2) return null;
  const W = 300;
  const H = 86;
  const L = 34; // room for the kg labels
  const R = 8;
  const T = 10;
  const B = 18; // room for the dates
  const t0 = Date.parse(points[0]!.date);
  const t1 = Date.parse(points.at(-1)!.date);
  const all = [...points.map((p) => p.kg), ...(target ? [target] : [])];
  const lo = Math.floor(Math.min(...all) - 0.5);
  const hi = Math.ceil(Math.max(...all) + 0.5);
  const x = (d: string) => (t1 === t0 ? (L + W - R) / 2 : L + ((Date.parse(d) - t0) / (t1 - t0)) * (W - L - R));
  const y = (kg: number) => T + (1 - (kg - lo) / (hi - lo)) * (H - T - B);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.kg).toFixed(1)}`).join(' ');
  const first = points[0]!;
  const last = points.at(-1)!;
  const day = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
    });
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-3 h-auto w-full"
      role="img"
      aria-label={`Weight: ${points.length} weigh-ins, from ${first.kg} kg on ${day(first.date)} to ${last.kg} kg on ${day(last.date)}${target ? `; target ${target} kg` : ''}`}
    >
      {[hi, lo].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
          <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize={9} fill="var(--muted)">
            {v}
          </text>
        </g>
      ))}
      {target && (
        <g>
          <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="var(--success)" strokeWidth={1.5} strokeDasharray="4 3" />
          <text x={W - R} y={y(target) - 3} textAnchor="end" fontSize={9} fontWeight={600} fill="var(--success)">
            target {target}
          </text>
        </g>
      )}
      <path d={d} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {points.map((p) => (
        <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r={p === last ? 3.5 : 2.2} fill="var(--primary)" />
      ))}
      <text x={x(last.date)} y={y(last.kg) - 7} textAnchor="end" fontSize={10} fontWeight={700} fill="var(--text)">
        {last.kg}
      </text>
      <text x={L} y={H - 4} fontSize={9} fill="var(--muted)">
        {day(first.date)}
      </text>
      <text x={W - R} y={H - 4} textAnchor="end" fontSize={9} fill="var(--muted)">
        {day(last.date)}
      </text>
    </svg>
  );
}
