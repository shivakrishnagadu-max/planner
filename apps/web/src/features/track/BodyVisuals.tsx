/**
 * Body & food visuals.
 *   Thali       — the day's targets as a thali: the plate fills with calories, and three katoris
 *                 fill with protein, fibre and water. Going over calories turns the rim amber
 *                 (no red, no alarms).
 *   WeightTrend — a small sparkline of logged weights.
 */
import { motion, useReducedMotion } from 'framer-motion';

export interface ThaliProps {
  kcal: { value: number; target: number };
  protein: { value: number; target: number };
  fiber: { value: number; target: number };
  water: { value: number; target: number };
  onWater?: () => void;
}

const pct = (v: number, t: number) => (t > 0 ? Math.max(0, Math.min(1, v / t)) : 0);
const fmt = (n: number) => Math.round(n).toLocaleString();

/** Arc from the top, clockwise, for fraction f of a circle. */
function wedge(cx: number, cy: number, r: number, f: number) {
  if (f >= 0.999) return `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const a = f * Math.PI * 2 - Math.PI / 2;
  const x = cx + r * Math.cos(a);
  const y = cy + r * Math.sin(a);
  return `M${cx} ${cy} L${cx} ${cy - r} A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x} ${y} Z`;
}

function Katori({ id, cx, cy, r, fill, color, label, value, unit, onClick }: { id: string; cx: number; cy: number; r: number; fill: number; color: string; label: string; value: string; unit: string; onClick?: () => void }) {
  const reduce = useReducedMotion();
  const inner = r - 6;
  const level = cy + inner - 2 * inner * fill; // liquid surface
  const body = (
    <>
      <circle cx={cx} cy={cy + 3} r={r} fill="#000" opacity={0.12} />
      <circle cx={cx} cy={cy} r={r} fill="url(#steel)" stroke="#9aa3ad" strokeWidth={1.2} />
      <clipPath id={`k-${id}`}>
        <circle cx={cx} cy={cy} r={inner} />
      </clipPath>
      <circle cx={cx} cy={cy} r={inner} fill="#e9edf1" />
      <g clipPath={`url(#k-${id})`}>
        <motion.rect x={cx - inner} width={inner * 2} height={inner * 2 + 4} fill={color} initial={false} animate={{ y: level }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 70, damping: 15 }} />
        <motion.ellipse cx={cx} rx={inner} ry={3} fill="#fff" opacity={0.25} initial={false} animate={{ cy: level }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 70, damping: 15 }} />
      </g>
      <text x={cx} y={cy - 2} textAnchor="middle" fontSize={13} fontWeight={800} fill="#1f2937">
        {value}
      </text>
      <text x={cx} y={cy + 12} textAnchor="middle" fontSize={9.5} fontWeight={600} fill="#374151">
        {unit}
      </text>
      <text x={cx} y={cy + r + 14} textAnchor="middle" fontSize={11} fontWeight={700} fill="currentColor">
        {label}
      </text>
    </>
  );
  return onClick ? (
    <g role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick())} className="cursor-pointer outline-none" aria-label={`${label}: ${value} ${unit}. Add a glass`}>
      <title>Tap to add a glass of water</title>
      {body}
    </g>
  ) : (
    <g aria-label={`${label}: ${value} ${unit}`}>{body}</g>
  );
}

export function Thali({ kcal, protein, fiber, water, onWater }: ThaliProps) {
  const reduce = useReducedMotion();
  const f = pct(kcal.value, kcal.target);
  const over = kcal.target > 0 && kcal.value > kcal.target;
  const left = Math.max(0, kcal.target - kcal.value);
  return (
    <svg viewBox="0 0 380 312" className="mx-auto block w-full max-w-[460px]" role="img" aria-label={`Thali: ${fmt(kcal.value)} of ${fmt(kcal.target)} kcal, protein ${fmt(protein.value)} of ${fmt(protein.target)} g, fibre ${fmt(fiber.value)} of ${fmt(fiber.target)} g, water ${(water.value / 1000).toFixed(1)} of ${(water.target / 1000).toFixed(1)} litres`}>
      <defs>
        <radialGradient id="steel" cx="40%" cy="35%" r="75%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="60%" stopColor="#d5dbe1" />
          <stop offset="100%" stopColor="#aab3bd" />
        </radialGradient>
        <radialGradient id="food" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#ffd98a" />
          <stop offset="100%" stopColor="#f0a94b" />
        </radialGradient>
      </defs>
      {/* plate */}
      <circle cx={140} cy={155} r={124} fill="#000" opacity={0.12} transform="translate(0 5)" />
      <circle cx={140} cy={155} r={124} fill="url(#steel)" stroke={over ? '#f59e0b' : '#9aa3ad'} strokeWidth={over ? 4 : 1.5} />
      <circle cx={140} cy={155} r={104} fill="#eef1f4" stroke="#c3cad2" strokeWidth={1} />
      {/* calories: the plate fills clockwise like a clock */}
      <motion.path
        d={wedge(140, 155, 100, f)}
        fill="url(#food)"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: f > 0 ? 0.95 : 0 }}
        transition={{ duration: 0.4 }}
      />
      {/* a few grains of texture */}
      {f > 0 &&
        [
          [118, 121],
          [160, 113],
          [176, 157],
          [104, 177],
          [150, 193],
          [126, 145],
        ].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx={3} ry={1.6} fill="#fff" opacity={0.35} transform={`rotate(${i * 37} ${x} ${y})`} />)}
      <circle cx={140} cy={155} r={50} fill="#fff" opacity={0.9} />
      <text x={140} y={151} textAnchor="middle" fontSize={22} fontWeight={800} fill="#1f2937">
        {fmt(kcal.value)}
      </text>
      <text x={140} y={168} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#4b5563">
        of {fmt(kcal.target)} kcal
      </text>
      <text x={140} y={183} textAnchor="middle" fontSize={10} fontWeight={700} fill={over ? '#b45309' : '#15803d'}>
        {over ? `${fmt(kcal.value - kcal.target)} over` : `${fmt(left)} left`}
      </text>
      {/* katoris on the right of the plate */}
      <Katori id="p" cx={302} cy={46} r={38} fill={pct(protein.value, protein.target)} color="#e0a142" label="Protein" value={fmt(protein.value)} unit={`/ ${fmt(protein.target)} g`} />
      <Katori id="f" cx={324} cy={152} r={38} fill={pct(fiber.value, fiber.target)} color="#6fbf73" label="Fibre" value={fmt(fiber.value)} unit={`/ ${fmt(fiber.target)} g`} />
      <Katori id="w" cx={302} cy={258} r={36} fill={pct(water.value, water.target)} color="#5aa9e6" label="Water" value={(water.value / 1000).toFixed(1)} unit={`/ ${(water.target / 1000).toFixed(1)} L`} onClick={onWater} />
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
          <text x={W - R} y={y(target) - 3} textAnchor="end" fontSize={9} fontWeight={700} fill="var(--success)">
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
