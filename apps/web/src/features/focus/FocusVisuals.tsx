/**
 * One animated scene per technique. Each takes how far through the current phase you are (0..1)
 * and draws it: a tomato timer, a candle burning down, sand falling, a plant growing, the sun
 * setting. They are pure drawings of the timer state; no numbers are made up here.
 */
import { motion, useReducedMotion } from 'framer-motion';
import type { FocusTechnique } from '@lp/shared';

export interface SceneProps {
  progress: number;
  kind: 'focus' | 'break';
  status: 'idle' | 'running' | 'paused' | 'done';
  outcome?: 'completed' | 'ended' | null;
  /** Pomodoro: rounds finished / total. */
  round?: { done: number; total: number };
  size?: number;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: string, b: string, t: number) => {
  const pa = a.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** Pick a colour along a list of stops. */
const along = (stops: string[], t: number) => {
  const x = clamp(t) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i]!, stops[i + 1]!, x - i);
};

// ---------------------------------------------------------------- pomodoro
export function PomodoroScene({ progress, kind, status, round, size = 260 }: SceneProps) {
  const reduce = useReducedMotion();
  const p = clamp(progress);
  const r = 78;
  const c = 2 * Math.PI * r;
  const onBreak = kind === 'break';
  return (
    <svg viewBox="0 0 220 220" width={size} height={size} role="img" aria-label={onBreak ? 'Tomato timer: break' : 'Tomato timer'}>
      <circle cx={110} cy={118} r={r} fill="none" stroke="currentColor" strokeOpacity={0.08} strokeWidth={10} />
      <motion.circle
        cx={110}
        cy={118}
        r={r}
        fill="none"
        stroke={onBreak ? '#4bb35a' : '#ef5a4f'}
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={c}
        animate={{ strokeDashoffset: c * p }}
        transition={{ duration: 0.3, ease: 'linear' }}
        transform="rotate(-90 110 118)"
      />
      <motion.g animate={status === 'running' && !reduce && !onBreak ? { rotate: [-1.5, 1.5, -1.5] } : { rotate: 0 }} transition={{ duration: 1, repeat: Infinity }} style={{ originX: 0.5, originY: 0.5 }}>
        <ellipse cx={110} cy={122} rx={58} ry={52} fill={onBreak ? '#f08a80' : '#ef5a4f'} />
        <ellipse cx={90} cy={104} rx={16} ry={10} fill="#fff" opacity={0.25} transform="rotate(-25 90 104)" />
        <path d="M110 72 C100 58 86 62 80 70 C92 70 100 74 110 78 C120 74 128 70 140 70 C134 62 120 58 110 72 Z" fill="#4bb35a" />
        <rect x={107} y={56} width={6} height={18} rx={3} fill="#3f9f4d" />
        {onBreak && (
          <g>
            <path d="M92 124 Q98 130 104 124 M116 124 Q122 130 128 124" stroke="#7a2e26" strokeWidth={3} fill="none" strokeLinecap="round" />
            <path d="M100 140 Q110 146 120 140" stroke="#7a2e26" strokeWidth={3} fill="none" strokeLinecap="round" />
          </g>
        )}
      </motion.g>
      {onBreak && !reduce && (
        <motion.text x={160} y={64} fontSize={18} animate={{ y: [64, 56, 64], opacity: [0.4, 1, 0.4] }} transition={{ duration: 2.4, repeat: Infinity }}>
          ☕
        </motion.text>
      )}
      {round && (
        <g>
          {Array.from({ length: round.total }, (_, i) => (
            <circle key={i} cx={110 - (round.total - 1) * 9 + i * 18} cy={208} r={5} fill={i < round.done ? '#ef5a4f' : 'none'} stroke="#ef5a4f" strokeWidth={1.6} />
          ))}
        </g>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------- candle
export function CandleScene({ progress, status, outcome, size = 260 }: SceneProps) {
  const reduce = useReducedMotion();
  const p = clamp(progress);
  const out = status === 'done';
  const full = 120;
  const h = Math.max(8, full * (1 - p));
  const top = 200 - h;
  return (
    <svg viewBox="0 0 220 220" width={size} height={size} role="img" aria-label={out ? 'The candle has gone out' : `Candle, ${Math.round((1 - p) * 100)}% left`}>
      <defs>
        <radialGradient id="candle-glow">
          <stop offset="0%" stopColor="#ffcf6b" stopOpacity={0.55} />
          <stop offset="100%" stopColor="#ffcf6b" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="wax" x1="0" x2="1">
          <stop offset="0%" stopColor="#f3e3c6" />
          <stop offset="55%" stopColor="#fff6e4" />
          <stop offset="100%" stopColor="#e7d3ad" />
        </linearGradient>
      </defs>
      {!out && (
        <motion.circle cx={110} cy={top - 20} r={70} fill="url(#candle-glow)" animate={reduce ? undefined : { opacity: [0.75, 1, 0.8, 1, 0.75], r: [66, 72, 68, 71, 66] }} transition={{ duration: 3.2, repeat: Infinity }} />
      )}
      {/* dish */}
      <ellipse cx={110} cy={204} rx={58} ry={9} fill="#b98b5b" />
      <ellipse cx={110} cy={201} rx={50} ry={6} fill="#d7a873" />
      {/* wax */}
      <rect x={84} y={top} width={52} height={h} rx={6} fill="url(#wax)" />
      <ellipse cx={110} cy={top + 1} rx={26} ry={5} fill="#fffaf0" />
      {p > 0.15 && <path d={`M92 ${top + 2} q-2 ${10 + p * 10} 2 ${16 + p * 14} q4 -6 2 -${12 + p * 8}`} fill="#fff6e4" />}
      {p > 0.4 && <path d={`M126 ${top + 2} q3 ${8 + p * 8} -1 ${12 + p * 10} q-3 -5 -1 -${10 + p * 6}`} fill="#fff6e4" />}
      {/* wick */}
      <path d={`M110 ${top} q1 -6 0 -10`} stroke="#3b2c22" strokeWidth={2} fill="none" />
      {out ? (
        <motion.path
          d={`M110 ${top - 12} q-8 -14 2 -24 q8 -10 -2 -24`}
          stroke="#9aa0a6"
          strokeWidth={2.4}
          fill="none"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.8 }}
          animate={{ pathLength: 1, opacity: 0 }}
          transition={{ duration: 3, repeat: reduce ? 0 : Infinity }}
        />
      ) : (
        <motion.g
          animate={status === 'running' && !reduce ? { scaleY: [1, 1.12, 0.94, 1.06, 1], skewX: [0, 3, -3, 2, 0] } : { scaleY: 0.9 }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: 0.5, originY: 1 }}
        >
          <path d={`M110 ${top - 44} C96 ${top - 24} 100 ${top - 8} 110 ${top - 8} C120 ${top - 8} 124 ${top - 24} 110 ${top - 44} Z`} fill="#ffb02e" />
          <path d={`M110 ${top - 32} C104 ${top - 20} 106 ${top - 11} 110 ${top - 11} C114 ${top - 11} 116 ${top - 20} 110 ${top - 32} Z`} fill="#fff3b0" />
        </motion.g>
      )}
      {out && outcome === 'completed' && (
        <text x={110} y={30} textAnchor="middle" fontSize={13} fill="currentColor" opacity={0.6}>
          burned down
        </text>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------- hourglass
export function HourglassScene({ progress, status, size = 260 }: SceneProps) {
  const reduce = useReducedMotion();
  const p = clamp(progress);
  const running = status === 'running';
  // Top bulb: the sand surface drops from y=46 to y=104 as the bottom pile rises.
  const topY = 46 + 58 * p;
  // Peak of the bottom pile (a quadratic only reaches halfway to its control point, so the
  // control point below is set twice as high).
  const apex = 186 - 62 * p;
  return (
    <svg viewBox="0 0 220 220" width={size} height={size} role="img" aria-label={`Hourglass, ${Math.round((1 - p) * 100)}% of the sand left`}>
      <defs>
        <clipPath id="hg-top">
          <path d="M62 36 L158 36 C158 74 124 92 114 108 L106 108 C96 92 62 74 62 36 Z" />
        </clipPath>
        <clipPath id="hg-bottom">
          <path d="M106 112 L114 112 C124 128 158 146 158 186 L62 186 C62 146 96 128 106 112 Z" />
        </clipPath>
      </defs>
      {/* frame */}
      <rect x={46} y={20} width={128} height={14} rx={5} fill="#8a5a2b" />
      <rect x={46} y={188} width={128} height={14} rx={5} fill="#8a5a2b" />
      <rect x={54} y={34} width={6} height={154} rx={3} fill="#a87443" />
      <rect x={160} y={34} width={6} height={154} rx={3} fill="#a87443" />
      {/* sand */}
      <g clipPath="url(#hg-top)">
        <rect x={60} y={topY} width={100} height={110} fill="#e9b96e" />
        <ellipse cx={110} cy={topY} rx={50} ry={4} fill="#f3cf8e" />
      </g>
      <g clipPath="url(#hg-bottom)">
        <path d={`M40 190 L40 186 Q110 ${2 * apex - 186} 180 186 L180 190 Z`} fill="#e9b96e" />
        <path d={`M40 190 Q110 ${2 * (apex + 12) - 190} 180 190 Z`} fill="#d9a55b" />
      </g>
      {/* falling stream */}
      {p < 1 && status !== 'done' && (
        <motion.line
          x1={110}
          x2={110}
          y1={106}
          y2={apex}
          stroke="#e9b96e"
          strokeWidth={2.2}
          strokeDasharray="3 3"
          animate={running && !reduce ? { strokeDashoffset: [0, -12] } : undefined}
          transition={{ duration: 0.5, repeat: Infinity, ease: 'linear' }}
        />
      )}
      {/* glass */}
      <path d="M62 36 L158 36 C158 74 124 92 114 108 L114 112 C124 128 158 146 158 186 L62 186 C62 146 96 128 106 112 L106 108 C96 92 62 74 62 36 Z" fill="#cfe9ff" fillOpacity={0.18} stroke="#cfe9ff" strokeOpacity={0.7} strokeWidth={2} />
      <path d="M74 46 C76 66 88 80 98 90" stroke="#fff" strokeOpacity={0.45} strokeWidth={3} fill="none" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- plant
export function PlantScene({ progress, status, outcome, size = 260 }: SceneProps) {
  const reduce = useReducedMotion();
  const p = clamp(progress);
  const wilted = status === 'done' && outcome === 'ended';
  const stem = 8 + 92 * Math.min(1, p / 0.85);
  const tipY = 150 - stem;
  const green = wilted ? '#a08a5a' : '#4bb35a';
  const leaf = wilted ? '#b69c66' : '#5cc96b';
  const leaves = [
    { at: 0.18, y: 0.3, side: -1, s: 1 },
    { at: 0.32, y: 0.45, side: 1, s: 1.1 },
    { at: 0.5, y: 0.6, side: -1, s: 1.2 },
    { at: 0.66, y: 0.74, side: 1, s: 1.15 },
  ];
  const bloom = p >= 0.92 && !wilted;
  return (
    <svg viewBox="0 0 220 220" width={size} height={size} role="img" aria-label={wilted ? 'The plant wilted' : bloom ? 'The plant is in flower' : `A growing plant, ${Math.round(p * 100)}% grown`}>
      {/* soil + pot */}
      <path d="M62 150 L158 150 L148 204 Q110 212 72 204 Z" fill="#d9774a" />
      <rect x={56} y={142} width={108} height={14} rx={5} fill="#e88a5c" />
      <ellipse cx={110} cy={146} rx={48} ry={5} fill="#6b4a2f" />
      <motion.g
        animate={wilted ? { rotate: 22 } : status === 'running' && !reduce ? { rotate: [-1.5, 1.5, -1.5] } : { rotate: 0 }}
        transition={wilted ? { duration: 1.2 } : { duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        style={{ originX: 0.5, originY: 1 }}
      >
        {p < 0.06 ? (
          <ellipse cx={110} cy={146} rx={6} ry={4} fill="#8a5a2b" />
        ) : (
          <>
            <path d={`M110 148 Q${104 + (wilted ? 18 : 0)} ${148 - stem / 2} 110 ${tipY}`} stroke={green} strokeWidth={4} fill="none" strokeLinecap="round" />
            {leaves
              .filter((l) => p >= l.at)
              .map((l, i) => {
                const y = 148 - stem * l.y;
                return (
                  <motion.path
                    key={i}
                    d={`M110 ${y} q${l.side * 20 * l.s} ${-14 * l.s} ${l.side * 34 * l.s} ${-4 * l.s} q${-l.side * 16 * l.s} ${14 * l.s} ${-l.side * 34 * l.s} ${4 * l.s} Z`}
                    fill={leaf}
                    initial={reduce ? false : { scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 160, damping: 12 }}
                    style={{ originX: l.side === 1 ? 0 : 1, originY: 0.5 }}
                  />
                );
              })}
            {/* bud, then flower */}
            {p >= 0.8 && !bloom && <circle cx={110} cy={tipY} r={6} fill={wilted ? '#b69c66' : '#ff8fab'} />}
            {bloom && (
              <motion.g initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 120, damping: 10 }} style={{ originX: 0.5, originY: 0.5 }}>
                {[0, 60, 120, 180, 240, 300].map((a) => (
                  <ellipse key={a} cx={110} cy={tipY - 11} rx={7} ry={12} fill="#ff8fab" transform={`rotate(${a} 110 ${tipY})`} />
                ))}
                <circle cx={110} cy={tipY} r={7} fill="#ffd166" />
              </motion.g>
            )}
          </>
        )}
      </motion.g>
    </svg>
  );
}

// ---------------------------------------------------------------- sunset
export function SunsetScene({ progress, kind, size = 260 }: SceneProps) {
  const reduce = useReducedMotion();
  // Rest phase: night has fallen, stars come out.
  const t = kind === 'break' ? 1 : clamp(progress);
  const night = kind === 'break' ? clamp(progress * 2) : 0;
  const top = along(['#5fb3ff', '#7fa7e8', '#6a5acd', '#3b2a6b', '#141a3a'], t * 0.9 + night * 0.1);
  const bottom = along(['#bfe3ff', '#ffd59e', '#ff9a5a', '#ff6f61', '#3a2a5a'], t * 0.92 + night * 0.08);
  // The sun travels down an arc and sinks below the horizon at the end.
  const sx = 70 + 80 * t;
  const sy = 56 + 104 * t;
  const sunColor = along(['#fff3b0', '#ffd166', '#ff9f43', '#ff6f61'], t);
  return (
    <svg viewBox="0 0 220 220" width={size} height={size} role="img" aria-label={kind === 'break' ? 'Night has fallen: rest' : `The sun is ${Math.round(t * 100)}% of the way down`}>
      <defs>
        <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={top} />
          <stop offset="100%" stopColor={bottom} />
        </linearGradient>
        <clipPath id="sky-clip">
          <rect x={10} y={10} width={200} height={200} rx={28} />
        </clipPath>
      </defs>
      <g clipPath="url(#sky-clip)">
        <rect x={10} y={10} width={200} height={200} fill="url(#sky)" />
        {/* stars in the rest phase */}
        {night > 0 &&
          [
            [40, 34],
            [70, 52],
            [120, 30],
            [170, 46],
            [150, 76],
            [36, 86],
            [96, 70],
          ].map(([x, y], i) => (
            <motion.circle key={i} cx={x} cy={y} r={1.6} fill="#fff" initial={{ opacity: 0 }} animate={{ opacity: reduce ? night : [night * 0.4, night, night * 0.4] }} transition={{ duration: 2 + i * 0.3, repeat: Infinity }} />
          ))}
        {/* sun (clipped by the sea) */}
        <clipPath id="above-sea">
          <rect x={10} y={10} width={200} height={150} />
        </clipPath>
        <g clipPath="url(#above-sea)">
          <circle cx={sx} cy={sy} r={30} fill={sunColor} opacity={0.25} />
          <circle cx={sx} cy={sy} r={20} fill={sunColor} />
        </g>
        {/* sea with the sun's reflection */}
        <rect x={10} y={160} width={200} height={50} fill={along(['#5aa9e6', '#e0905a', '#b2506a', '#2a2350'], t)} />
        {[0, 1, 2, 3].map((i) => (
          <motion.rect
            key={i}
            x={sx - 22 + i * 4}
            y={166 + i * 9}
            width={44 - i * 8}
            height={2.5}
            rx={1.2}
            fill={sunColor}
            opacity={(0.7 - i * 0.14) * (1 - night)}
            animate={reduce ? undefined : { x: [sx - 22 + i * 4, sx - 18 + i * 4, sx - 22 + i * 4] }}
            transition={{ duration: 3 + i, repeat: Infinity }}
          />
        ))}
        {/* hills */}
        <path d="M10 160 Q50 136 92 156 Q130 140 170 154 Q196 146 210 152 L210 162 L10 162 Z" fill={along(['#4f8f5a', '#5b4a6b', '#2c2342'], t)} />
      </g>
    </svg>
  );
}

export function Scene({ technique, ...p }: SceneProps & { technique: FocusTechnique }) {
  if (technique === 'pomodoro') return <PomodoroScene {...p} />;
  if (technique === 'candle') return <CandleScene {...p} />;
  if (technique === 'hourglass') return <HourglassScene {...p} />;
  if (technique === 'plant') return <PlantScene {...p} />;
  return <SunsetScene {...p} />;
}
