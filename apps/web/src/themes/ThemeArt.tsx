/**
 * Decorative illustration per theme (inline SVG, theme-token coloured, aria-hidden).
 * Used in the dashboard hero and the Theme Gallery previews.
 */
import type { ThemeId } from '@lp/shared';

const v = (n: number) => `var(--c${n})`;

function Cars() {
  return (
    <svg viewBox="0 0 400 160" className="h-full w-full">
      {[20, 40, 60, 80].map((y, i) => (
        <line key={y} x1={10 + i * 12} y1={y + 40} x2={120 + i * 8} y2={y + 40} stroke={v(i % 2 ? 2 : 3)} strokeWidth="4" strokeLinecap="round" opacity={0.5 - i * 0.08} />
      ))}
      <g transform="translate(130 58)">
        <path d="M10 62 L30 36 Q44 20 80 18 L150 18 Q178 18 196 34 L232 46 Q252 50 254 62 L254 70 L10 70 Z" fill={v(1)} />
        <path d="M60 36 Q72 26 92 25 L140 25 Q160 25 172 36 Z" fill="#0d0f13" opacity="0.75" />
        <rect x="234" y="52" width="18" height="6" rx="3" fill={v(3)} />
        <circle cx="62" cy="72" r="20" fill="#0d0f13" />
        <circle cx="62" cy="72" r="9" fill={v(5)} />
        <circle cx="200" cy="72" r="20" fill="#0d0f13" />
        <circle cx="200" cy="72" r="9" fill={v(5)} />
        <path d="M120 40 L180 40" stroke={v(3)} strokeWidth="4" />
      </g>
      <g transform="translate(330 10)">
        <line x1="0" y1="0" x2="0" y2="70" stroke={v(4)} strokeWidth="3" />
        {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => <rect key={`${r}${c}`} x={2 + c * 10} y={2 + r * 10} width="10" height="10" fill={(r + c) % 2 ? v(4) : '#0d0f13'} />))}
      </g>
    </svg>
  );
}

function Goals() {
  return (
    <svg viewBox="0 0 400 160" className="h-full w-full">
      <circle cx="320" cy="40" r="22" fill={v(2)} opacity="0.9" />
      <path d="M0 160 L110 50 L170 110 L240 30 L330 120 L400 80 L400 160 Z" fill={v(4)} opacity="0.55" />
      <path d="M0 160 L80 90 L150 140 L240 60 L320 150 L400 120 L400 160 Z" fill={v(1)} opacity="0.75" />
      <path d="M240 30 L252 42 L246 46 L240 40 L234 46 L228 42 Z" fill="#fff" opacity="0.9" />
      <line x1="240" y1="30" x2="240" y2="6" stroke={v(3)} strokeWidth="3" />
      <path d="M240 6 L262 12 L240 18 Z" fill={v(3)} />
      {[[60, 30], [150, 20], [370, 70], [30, 70]].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y! - 6} L${x! + 2} ${y! - 2} L${x! + 6} ${y} L${x! + 2} ${y! + 2} L${x} ${y! + 6} L${x! - 2} ${y! + 2} L${x! - 6} ${y} L${x! - 2} ${y! - 2} Z`} fill={v(2)} />
      ))}
    </svg>
  );
}

function Sports() {
  return (
    <svg viewBox="0 0 400 160" className="h-full w-full">
      {[0, 1, 2, 3].map((i) => (
        <ellipse key={i} cx="200" cy="190" rx={300 - i * 40} ry={130 - i * 22} fill="none" stroke={i % 2 ? v(2) : v(1)} strokeWidth="10" opacity={0.35 + i * 0.12} />
      ))}
      <circle cx="320" cy="44" r="24" fill={v(3)} />
      <path d="M298 36 Q320 50 342 36 M298 52 Q320 38 342 52" stroke="#fff" strokeWidth="3" fill="none" />
      <g transform="translate(70 30)" fill={v(5)}>
        <circle cx="20" cy="8" r="8" />
        <path d="M18 18 L8 44 L22 42 L30 66 L38 64 L30 38 L42 30 L52 40 L58 34 L44 20 Z" />
      </g>
      <rect x="150" y="20" width="90" height="34" rx="6" fill={v(5)} />
      <text x="195" y="44" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="600" fontSize="18" fill={v(4)}>
        3 : 1
      </text>
    </svg>
  );
}

function Colourful() {
  return (
    <svg viewBox="0 0 400 160" className="h-full w-full">
      <circle cx="60" cy="50" r="30" fill={v(1)} opacity="0.85" />
      <rect x="120" y="70" width="54" height="54" rx="12" fill={v(4)} transform="rotate(18 147 97)" />
      <path d="M230 20 L270 90 L190 90 Z" fill={v(3)} />
      <circle cx="330" cy="100" r="36" fill={v(5)} opacity="0.85" />
      <path d="M10 130 Q40 100 70 130 T130 130 T190 130" stroke={v(2)} strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M260 140 Q290 110 320 140 T380 140" stroke={v(6)} strokeWidth="8" fill="none" strokeLinecap="round" />
      {[[300, 30], [180, 140], [100, 20], [380, 40]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="6" fill={v((i % 6) + 1)} />
      ))}
    </svg>
  );
}

function Balloon({ x, y, s, c1, c2 }: { x: number; y: number; s: number; c1: string; c2: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 C-34 0 -40 40 -14 66 L-8 76 L8 76 L14 66 C40 40 34 0 0 0 Z" fill={c1} />
      <path d="M0 0 C-12 0 -14 40 -5 66 L-3 76 L3 76 L5 66 C14 40 12 0 0 0 Z" fill={c2} />
      <line x1="-8" y1="76" x2="-6" y2="90" stroke="#8a6b52" strokeWidth="1.5" />
      <line x1="8" y1="76" x2="6" y2="90" stroke="#8a6b52" strokeWidth="1.5" />
      <rect x="-8" y="90" width="16" height="11" rx="2" fill="#b07a4f" />
    </g>
  );
}

function Balloons() {
  return (
    <svg viewBox="0 0 400 160" className="h-full w-full">
      <circle cx="340" cy="120" r="44" fill={v(5)} opacity="0.8" />
      {[[40, 50, 1.2], [200, 120, 1], [300, 30, 0.8]].map(([x, y, s], i) => (
        <g key={i} fill="#fff" opacity="0.9">
          <ellipse cx={x} cy={y} rx={34 * s!} ry={12 * s!} />
          <ellipse cx={x! + 16 * s!} cy={y! - 8 * s!} rx={20 * s!} ry={12 * s!} />
        </g>
      ))}
      <Balloon x={120} y={20} s={1.15} c1={v(1)} c2={v(5)} />
      <Balloon x={240} y={40} s={0.8} c1={v(4)} c2={v(3)} />
      <Balloon x={330} y={10} s={0.6} c1={v(3)} c2={v(2)} />
    </svg>
  );
}

function Techie() {
  return (
    <svg viewBox="0 0 400 160" className="h-full w-full">
      {[
        'M0 40 H80 L100 60 H180',
        'M0 100 H60 L90 70 H150 L170 90 H260',
        'M400 30 H320 L300 50 H230',
        'M400 120 H330 L310 100 H250 L230 120 H180',
        'M200 0 V30 L220 50 V80',
      ].map((d, i) => (
        <path key={i} d={d} stroke={v((i % 3) + 1)} strokeWidth="2.5" fill="none" opacity="0.85" />
      ))}
      {[[180, 60], [260, 90], [230, 50], [180, 120], [220, 80], [100, 60]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="5" fill={v((i % 3) + 1)} />
      ))}
      <g transform="translate(270 60)">
        <polygon points="30,0 56,15 56,45 30,60 4,45 4,15" fill="none" stroke={v(2)} strokeWidth="2.5" />
        <polygon points="30,14 44,22 44,38 30,46 16,38 16,22" fill={v(1)} opacity="0.4" />
      </g>
    </svg>
  );
}

function Dusk() {
  return (
    <svg viewBox="0 0 120 60" className="h-full w-full" role="img" aria-label="Editorial Dusk sunrise">
      <rect width="120" height="60" fill={v(4)} />
      <circle cx="60" cy="42" r="16" fill={v(2)} />
      <path d="M0 48 Q30 34 60 44 T120 40 V60 H0 Z" fill={v(1)} opacity="0.85" />
      <path d="M0 54 Q40 44 80 52 T120 50 V60 H0 Z" fill={v(1)} />
    </svg>
  );
}

const ART: Record<ThemeId, () => React.JSX.Element> = { dusk: Dusk, 'dusk-dark': Dusk, cars: Cars, goals: Goals, sports: Sports, colourful: Colourful, balloons: Balloons, techie: Techie };

export function ThemeArt({ theme, className }: { theme: ThemeId; className?: string }) {
  const Art = ART[theme];
  return (
    <div aria-hidden="true" className={className}>
      <Art />
    </div>
  );
}
