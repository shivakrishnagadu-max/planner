/**
 * Money overview visuals — optimistic in tone, but every number is the user's own.
 *   MoneyJar      — the month's budget as a jar of coins; spending takes coins out.
 *   TagBubbles    — spending by tag as floating bubbles sized by spend; tap one to see its expenses.
 *   SmallWins     — friendly cards built only from real comparisons.
 */
import { useMemo, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { PiggyBank } from 'lucide-react';
import { monthBounds, shiftMonth, type MoneySummary, type MoneyTagStat } from '@lp/shared';
import { fmtDate } from '@/lib/dates';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { monthLabel, onColor, useMoneyFormat } from './moneyMeta';

type Money = (n: number, compact?: boolean) => string;

export const soft = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, var(--surface))`;

function Panel({ children, bg, className }: { children: ReactNode; bg: string; className?: string }) {
  return (
    <section className={cn('relative overflow-hidden rounded-3xl border border-border shadow-sm', className)} style={{ background: bg }}>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- money jar
/** Coin slots inside the jar, bottom row first (alternating 6 and 5 coins, 8 rows = 44 coins). */
const SLOTS = (() => {
  const out: { x: number; y: number }[] = [];
  for (let row = 0; row < 8; row++) {
    const y = 172 - row * 13.5;
    for (let x = row % 2 ? 43 : 34; x <= 126; x += 18) out.push({ x, y });
  }
  return out;
})();
const JAR_BODY = 'M50 34 L50 46 Q22 58 22 94 L22 160 Q22 186 50 186 L110 186 Q138 186 138 160 L138 94 Q138 58 110 46 L110 34 Z';

function Coin() {
  return (
    <>
      <circle r="8.5" fill="url(#coin-face)" stroke="#b7791f" strokeWidth="1" />
      <circle r="5.6" fill="none" stroke="#b7791f" strokeOpacity="0.5" strokeWidth="0.9" />
      <path d="M-3.6 -3.2 A5 5 0 0 1 1.6 -5" fill="none" stroke="#fff7d6" strokeWidth="1.3" strokeLinecap="round" />
    </>
  );
}

export function MoneyJar({ s, month, onBudget, footer }: { s: MoneySummary; month: string; onBudget: () => void; footer?: ReactNode }) {
  const money = useMoneyFormat();
  const reduce = useReducedMotion();
  const { days } = monthBounds(month);
  const limit = s.overallBudget?.limit ?? null;
  const left = limit !== null ? limit - s.total : 0;
  const coins = limit === null || left <= 0 ? 0 : Math.max(1, Math.round((SLOTS.length * left) / limit));
  const glow = limit !== null && !s.isCurrentMonth && left > 0;
  const longMonth = monthLabel(month, { month: 'long' });
  const nextFirst = fmtDate(`${shiftMonth(month, 1)}-01`, { day: 'numeric', month: 'short' });
  const daysLeft = days - s.byDay.length + 1; // today included

  let headline: string;
  let label: string;
  let story: ReactNode;
  if (limit === null) {
    headline = money(s.total, true);
    label = s.isCurrentMonth ? 'spent this month' : `spent in ${longMonth}`;
    story = 'Give the month a budget and it becomes a jar of coins — each expense takes a few out, and whatever stays in is yours to keep.';
  } else if (left > 0) {
    headline = money(left, true);
    label = 'still in the jar';
    story = s.isCurrentMonth
      ? daysLeft <= 1
        ? 'Last day of the month — whatever stays in the jar tonight is a win.'
        : `About ${money(left / daysLeft)} a day keeps coins in the jar until the month ends.`
      : `You finished ${longMonth} with ${money(left)} still in the jar ✨`;
  } else {
    headline = money(s.total, true);
    label = s.isCurrentMonth ? 'spent this month' : `spent in ${longMonth}`;
    story = s.isCurrentMonth
      ? `The jar ran out ${money(-left)} ago. A fresh, full one is waiting on ${nextFirst}.`
      : `${longMonth} went ${money(-left)} past the jar. Every month starts with a full one.`;
  }

  return (
    <Panel bg={`linear-gradient(160deg, ${soft('#f5b83d', 30)}, ${soft('#fff1c2', 16)})`}>
      <div className="flex flex-col items-center gap-3 p-5 sm:flex-row sm:gap-6">
        <div className="relative h-52 w-44 shrink-0">
          {glow && (
            <motion.div
              aria-hidden
              className="absolute inset-0 rounded-full"
              style={{ background: 'radial-gradient(circle, #ffd76a99 0%, #ffd76a00 65%)' }}
              animate={reduce ? undefined : { opacity: [0.55, 1, 0.55], scale: [0.96, 1.04, 0.96] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
          <svg viewBox="0 0 160 200" className="relative h-full w-full" role="img" aria-label={limit === null ? 'Empty money jar — no budget set yet' : `Money jar: ${money(Math.max(0, left))} of ${money(limit)} left`}>
            <defs>
              <radialGradient id="coin-face" cx="38%" cy="32%" r="75%">
                <stop offset="0%" stopColor="#ffe9a3" />
                <stop offset="60%" stopColor="#f5b83d" />
                <stop offset="100%" stopColor="#d99a22" />
              </radialGradient>
              <clipPath id="jar-clip">
                <path d={JAR_BODY} />
              </clipPath>
            </defs>
            {/* glass */}
            <path d={JAR_BODY} fill="var(--surface)" fillOpacity="0.55" stroke="var(--text)" strokeOpacity="0.22" strokeWidth="2.5" strokeDasharray={limit === null ? '6 5' : undefined} />
            <g clipPath="url(#jar-clip)">
              <AnimatePresence>
                {SLOTS.slice(0, coins).map((p, i) => (
                  <motion.g
                    key={i}
                    initial={reduce ? false : { x: p.x, y: p.y - 170, opacity: 0 }}
                    animate={{ x: p.x, y: p.y, opacity: 1 }}
                    exit={{ x: p.x, y: p.y - 170, opacity: 0, transition: { duration: 0.5 } }}
                    transition={{ type: 'spring', stiffness: 160, damping: 16, delay: reduce ? 0 : 0.15 + i * 0.018 }}
                  >
                    <Coin />
                  </motion.g>
                ))}
              </AnimatePresence>
            </g>
            {/* shine */}
            <path d="M34 104 Q32 140 38 168" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" />
            <path d="M36 88 Q38 82 42 80" fill="none" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="4" strokeLinecap="round" />
            {/* lid */}
            <rect x="44" y="20" width="72" height="16" rx="5" fill="var(--primary)" />
            <rect x="44" y="20" width="72" height="5" rx="2.5" fill="#ffffff" fillOpacity="0.25" />
            {/* month tag on a string */}
            <path d="M112 34 Q126 40 128 52" fill="none" stroke="var(--text)" strokeOpacity="0.35" strokeWidth="1.2" />
            <g transform="rotate(10 132 62)">
              <rect x="116" y="52" width="34" height="20" rx="4" fill="var(--surface)" stroke="var(--text)" strokeOpacity="0.25" />
              <text x="133" y="66" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)">
                {monthLabel(month, { month: 'short' })}
              </text>
            </g>
            {glow &&
              [
                [20, 40],
                [146, 100],
                [14, 130],
              ].map(([x, y], i) => (
                <motion.text
                  key={i}
                  x={x}
                  y={y}
                  fontSize="13"
                  textAnchor="middle"
                  aria-hidden
                  animate={reduce ? undefined : { opacity: [0, 1, 0] }}
                  transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8 }}
                >
                  ✨
                </motion.text>
              ))}
          </svg>
        </div>
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="font-display text-3xl font-bold leading-tight whitespace-nowrap tabular-nums xl:text-4xl">{headline}</p>
          <p className="text-sm font-semibold text-muted">{label}</p>
          <p className="mt-3 text-sm text-text tabular-nums">{story}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted tabular-nums sm:justify-start">
            {limit !== null && (
              <span>
                Spent {money(s.total)} of {money(limit)}
              </span>
            )}
            <span>
              {s.count} expense{s.count === 1 ? '' : 's'}
            </span>
            {footer}
          </div>
          <div className="mt-3">
            {limit === null ? (
              <Button size="sm" onClick={onBudget}>
                <PiggyBank className="h-4 w-4" /> Fill the jar — set a budget
              </Button>
            ) : (
              <button type="button" onClick={onBudget} className="cursor-pointer text-xs font-semibold text-primary">
                Change the jar size
              </button>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- bubble map
interface Bubble {
  key: string;
  tagId: string | null;
  name: string;
  emoji: string | null;
  color: string;
  total: number;
  budget: number | null;
  /** Merged tail of small tags: not a real tag, so not tappable. */
  merged?: boolean;
  x: number;
  y: number;
  r: number;
}

/** Greedy spiral packing: biggest first, each next one at the first free spot on a wide spiral. */
function pack(items: Omit<Bubble, 'x' | 'y'>[]): Bubble[] {
  const placed: Bubble[] = [];
  for (const it of items) {
    if (!placed.length) {
      placed.push({ ...it, x: 0, y: 0 });
      continue;
    }
    for (let i = 1; i < 8000; i++) {
      const a = i * 0.29;
      const d = 4.4 * Math.sqrt(i);
      const x = Math.cos(a) * d * 1.55;
      const y = Math.sin(a) * d;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + it.r + 5)) {
        placed.push({ ...it, x, y });
        break;
      }
    }
  }
  return placed;
}

const MAX_BUBBLES = 10;

export function TagBubbles({ byTag, onOpen }: { byTag: MoneyTagStat[]; onOpen: (tagId: string | null) => void }) {
  const money = useMoneyFormat();
  const reduce = useReducedMotion();
  const bubbles = useMemo(() => {
    const spent = byTag.filter((t) => t.total > 0);
    const head = spent.slice(0, MAX_BUBBLES);
    const tail = spent.slice(MAX_BUBBLES);
    const rows: Omit<Bubble, 'x' | 'y' | 'r'>[] = head.map((t) => ({ key: t.tagId ?? 'untagged', tagId: t.tagId, name: t.name, emoji: t.emoji, color: t.color, total: t.total, budget: t.budget }));
    if (tail.length)
      rows.push({ key: 'more', tagId: null, name: `${tail.length} more`, emoji: '…', color: '#94a3b8', total: tail.reduce((s, t) => s + t.total, 0), budget: null, merged: true });
    const max = Math.max(...rows.map((r) => r.total), 1);
    return pack(rows.sort((a, b) => b.total - a.total).map((r) => ({ ...r, r: 22 + 46 * Math.sqrt(r.total / max) })));
  }, [byTag]);

  if (!bubbles.length) return null;
  const minX = Math.min(...bubbles.map((b) => b.x - b.r)) - 8;
  const maxX = Math.max(...bubbles.map((b) => b.x + b.r)) + 8;
  const minY = Math.min(...bubbles.map((b) => b.y - b.r)) - 8;
  const maxY = Math.max(...bubbles.map((b) => b.y + b.r)) + 8;

  return (
    <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} className="mx-auto block max-h-72 w-full" role="group" aria-label="Spending by tag">
      <defs>
        {bubbles.map((b) => (
          <radialGradient key={b.key} id={`bub-${b.key}`} cx="35%" cy="30%" r="80%">
            <stop offset="0%" style={{ stopColor: `color-mix(in srgb, ${b.color} 45%, white)` }} />
            <stop offset="100%" style={{ stopColor: b.color }} />
          </radialGradient>
        ))}
      </defs>
      {bubbles.map((b, i) => {
        const fg = onColor(b.color);
        const pct = b.budget ? b.total / b.budget : null;
        const maxChars = Math.max(3, Math.floor(b.r / 4.6));
        const name = b.name.length > maxChars ? `${b.name.slice(0, maxChars - 1)}…` : b.name;
        const label = `${b.name}: ${money(b.total)}${pct !== null ? `, ${Math.round(pct * 100)}% of its budget` : ''}`;
        return (
          <motion.g key={b.key} initial={reduce ? false : { scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 180, damping: 15, delay: i * 0.06 }}>
            <motion.g
              animate={reduce ? undefined : { x: [0, 2, 0, -2, 0], y: [0, -3, 0, 3, 0] }}
              transition={{ duration: 7 + (i % 4) * 1.3, repeat: Infinity, ease: 'easeInOut', delay: i * 0.4 }}
            >
              <g
                role={b.merged ? 'img' : 'button'}
                tabIndex={b.merged ? undefined : 0}
                aria-label={b.merged ? label : `${label}. Show these expenses`}
                className={cn('outline-none [&:focus-visible>circle:first-child]:stroke-[var(--text)]', !b.merged && 'cursor-pointer')}
                onClick={b.merged ? undefined : () => onOpen(b.tagId)}
                onKeyDown={
                  b.merged
                    ? undefined
                    : (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpen(b.tagId);
                        }
                      }
                }
              >
                <circle cx={b.x} cy={b.y} r={b.r} fill={`url(#bub-${b.key})`} stroke="transparent" strokeWidth="3" />
                <ellipse cx={b.x - b.r * 0.32} cy={b.y - b.r * 0.42} rx={b.r * 0.28} ry={b.r * 0.14} fill="#ffffff" fillOpacity="0.4" transform={`rotate(-30 ${b.x - b.r * 0.32} ${b.y - b.r * 0.42})`} />
                {pct !== null && (
                  <>
                    <circle cx={b.x} cy={b.y} r={b.r + 4} fill="none" stroke="var(--border)" strokeWidth="2.5" />
                    <circle
                      cx={b.x}
                      cy={b.y}
                      r={b.r + 4}
                      fill="none"
                      stroke={pct > 1 ? 'var(--danger)' : pct > 0.8 ? 'var(--warning)' : 'var(--success)'}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      pathLength={1}
                      strokeDasharray={`${Math.min(1, pct)} 1`}
                      transform={`rotate(-90 ${b.x} ${b.y})`}
                    />
                  </>
                )}
                <text x={b.x} y={b.y - (b.r > 30 ? b.r * 0.2 : -b.r * 0.18)} textAnchor="middle" fontSize={b.r * (b.r > 30 ? 0.42 : 0.6)} aria-hidden>
                  {b.emoji ?? '🏷️'}
                </text>
                {b.r > 30 && (
                  <>
                    <text x={b.x} y={b.y + b.r * 0.2} textAnchor="middle" fontSize={Math.max(9, b.r * 0.2)} fontWeight="700" fill={fg} aria-hidden>
                      {name}
                    </text>
                    <text x={b.x} y={b.y + b.r * 0.44} textAnchor="middle" fontSize={Math.max(8, b.r * 0.17)} fontWeight="600" fill={fg} fillOpacity="0.85" style={{ fontVariantNumeric: 'tabular-nums' }} aria-hidden>
                      {money(b.total, true)}
                    </text>
                  </>
                )}
              </g>
            </motion.g>
          </motion.g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- small wins
interface Win {
  emoji: string;
  text: string;
}

/** Only real comparisons from the summary — if nothing qualifies, nothing is claimed. */
export function smallWins(s: MoneySummary, money: Money): Win[] {
  const wins: Win[] = [];
  const vs = s.isCurrentMonth ? 'by this day last month' : `in ${monthLabel(shiftMonth(s.month, -1), { month: 'long' })}`;
  const prevRef = s.isCurrentMonth ? s.previousToDate : s.previousTotal;
  if (prevRef > 0 && s.total < prevRef * 0.95) wins.push({ emoji: '📉', text: `${money(prevRef - s.total)} less spent than ${vs}` });

  const tagged = s.byTag.filter((t) => t.tagId);
  const cheaper = tagged
    .map((t) => ({ t, ref: s.isCurrentMonth ? t.previousToDate : t.previousTotal }))
    .filter(({ t, ref }) => ref > 0 && ref - t.total >= ref * 0.1)
    .sort((a, b) => b.ref - b.t.total - (a.ref - a.t.total))
    .slice(0, 2);
  for (const { t, ref } of cheaper) wins.push({ emoji: t.emoji ?? '🏷️', text: `${money(ref - t.total)} less on ${t.name} than ${vs}` });

  const within = tagged.filter((t) => t.budget && t.total > 0 && t.total <= t.budget).sort((a, b) => b.budget! - b.total - (a.budget! - a.total));
  for (const t of within.slice(0, 2))
    wins.push({ emoji: '🎯', text: s.isCurrentMonth ? `${t.name} is inside its budget — ${money(t.budget! - t.total)} to spare` : `Stayed inside your ${t.name} budget` });

  if (s.billsPaid > 0 && s.billsOverdue === 0) wins.push({ emoji: '🧾', text: `${s.billsPaid} bill${s.billsPaid === 1 ? '' : 's'} paid${s.isCurrentMonth ? ', all on time' : ''}` });
  if (s.count >= 5 && !s.byTag.some((t) => !t.tagId)) wins.push({ emoji: '🏷️', text: 'Every expense has a tag — you know exactly where it went' });
  return wins.slice(0, 4);
}

const WIN_TINTS = ['#22c55e', '#0ea5e9', '#f59e0b', '#ec4899'];

export function SmallWins({ s }: { s: MoneySummary }) {
  const money = useMoneyFormat();
  const wins = smallWins(s, money);
  return (
    <div className="flex h-full flex-col">
      <h3 className="mb-2 font-display text-lg font-bold">Small wins</h3>
      {wins.length ? (
        <ul className="grid content-start gap-2">
          {wins.map((w, i) => (
            <motion.li
              key={w.text}
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 0.1 + i * 0.08 }}
              className="flex items-start gap-2.5 rounded-2xl border border-border p-3 text-sm"
              style={{ background: soft(WIN_TINTS[i % WIN_TINTS.length]!, 16) }}
            >
              <span className="text-xl leading-none" aria-hidden>
                {w.emoji}
              </span>
              <span className="font-medium">{w.text}</span>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="flex-1 rounded-2xl border border-dashed border-border p-4 text-sm text-muted">
          Wins show up here as the month goes — spending less on a tag than last month, staying inside a budget, paying bills on time.
        </p>
      )}
    </div>
  );
}
