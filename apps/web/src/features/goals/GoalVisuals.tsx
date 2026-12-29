/**
 * Goal visuals.
 *   GoalTrail     — each goal is a hill path: done steps are flags, a climber stands at the next step,
 *                   the summit waits at the top. There's no fixed number of steps, so each step climbs
 *                   a little less of what's left — the climber reaches the top only when you say so.
 *   FutureNote    — a sealed note from "future me" on the card (tap to peek).
 *   LetterModal   — the note opens like a letter when the goal is marked achieved.
 */
import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Mail, MailOpen } from 'lucide-react';
import type { Goal } from '@lp/shared';
import { Button, Modal } from '@/components/ui';
import { soft } from '../money/MoneyVisuals';

// The trail: a cubic curve from the trailhead (bottom left) to the summit.
const P = [
  { x: 22, y: 104 },
  { x: 150, y: 112 },
  { x: 120, y: 40 },
  { x: 236, y: 26 },
] as const;
function along(t: number) {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x, y: a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y };
}
const TRAIL = `M${P[0].x} ${P[0].y} C${P[1].x} ${P[1].y} ${P[2].x} ${P[2].y} ${P[3].x} ${P[3].y}`;
/** Fraction of the trail after k steps: each step covers 15% of what's left. */
const climbed = (k: number) => 1 - Math.pow(0.85, k);

export function GoalTrail({ goal }: { goal: Goal }) {
  const reduce = useReducedMotion();
  const done = goal.milestones.filter((m) => m.done).sort((a, b) => (a.doneAt ?? '').localeCompare(b.doneAt ?? ''));
  const achieved = goal.status === 'achieved';
  const paused = goal.status === 'paused';
  const flags = done.slice(-8); // older steps stay counted, just not all drawn
  const offset = done.length - flags.length;
  const at = achieved ? 1 : climbed(done.length + 1) * 0.92;
  const me = along(at);
  const label = achieved
    ? `${goal.title}: summit reached`
    : `${goal.title}: ${done.length} step${done.length === 1 ? '' : 's'} up the trail${paused ? ', resting at camp' : ''}`;

  return (
    <div className="relative -mx-1 overflow-hidden rounded-2xl" style={{ background: `linear-gradient(180deg, ${soft('#8ecdf7', 30)}, ${soft('#cfe9ff', 12)})` }}>
      <svg viewBox="0 0 300 120" className="block w-full" role="img" aria-label={label}>
        {/* sun */}
        <circle cx={268} cy={24} r={11} fill="#ffd166" opacity={0.85} />
        {/* far ridge */}
        <path d="M0 92 L48 58 L82 76 L132 34 L176 70 L214 44 L262 78 L300 60 L300 120 L0 120 Z" fill="#9db7d6" opacity={0.45} />
        {/* the hill with its summit */}
        {/* the hill's ridge is the trail itself, so the path always sits on the ground */}
        <path
          d={`M0 120 L0 ${P[0].y + 3} L${P[0].x} ${P[0].y + 3} C${P[1].x} ${P[1].y + 3} ${P[2].x} ${P[2].y + 3} ${P[3].x} ${P[3].y + 3} Q266 44 300 78 L300 120 Z`}
          fill={paused ? '#9fb3a4' : '#6fbf73'}
          opacity={0.9}
        />
        <path d={`M${P[3].x - 13} ${P[3].y + 9} L${P[3].x} ${P[3].y + 3} L${P[3].x + 12} ${P[3].y + 11} Q${P[3].x + 6} ${P[3].y + 8} ${P[3].x} ${P[3].y + 12} Q${P[3].x - 7} ${P[3].y + 8} ${P[3].x - 13} ${P[3].y + 9} Z`} fill="#fff" opacity={0.9} />
        {/* trail */}
        <path d={TRAIL} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={5} strokeLinecap="round" />
        <motion.path
          d={TRAIL}
          fill="none"
          stroke="#8a5a2b"
          strokeWidth={2.2}
          strokeDasharray="4 4"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
        />
        {/* trailhead */}
        <g transform={`translate(${P[0].x - 6}, ${P[0].y - 2})`}>
          <rect x={0} y={-10} width={2} height={12} fill="#8a5a2b" />
          <rect x={-4} y={-14} width={12} height={6} rx={1} fill="#c58b4f" />
        </g>
        {/* summit flag */}
        <g transform={`translate(${P[3].x}, ${P[3].y})`}>
          <line x1={0} x2={0} y1={0} y2={-20} stroke="#5b4a3a" strokeWidth={1.6} />
          <motion.path
            d="M0 -20 L14 -16 L0 -11 Z"
            fill={achieved ? '#ffd166' : '#ff6f91'}
            animate={reduce ? undefined : { skewY: [0, -8, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </g>
        {/* a flag for each step done */}
        {flags.map((m, i) => {
          const p = along(climbed(offset + i + 1) * 0.92);
          return (
            <motion.g key={m.id} initial={reduce ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.08 }}>
              <title>{m.title}</title>
              <line x1={p.x} x2={p.x} y1={p.y} y2={p.y - 12} stroke="#5b4a3a" strokeWidth={1.3} />
              <path d={`M${p.x} ${p.y - 12} L${p.x + 8} ${p.y - 9.5} L${p.x} ${p.y - 7} Z`} fill="#5cc96b" stroke="#2f8a3d" strokeWidth={0.6} />
            </motion.g>
          );
        })}
        {/* the climber (or a tent when paused) */}
        <motion.g initial={reduce ? false : { x: P[0].x - me.x, y: P[0].y - me.y }} animate={{ x: 0, y: 0 }} transition={{ type: 'spring', stiffness: 60, damping: 14, delay: 0.3 }}>
          {paused ? (
            <g transform={`translate(${me.x}, ${me.y})`}>
              <path d="M-9 0 L0 -13 L9 0 Z" fill="#ff9f43" stroke="#c0661c" strokeWidth={1} />
              <path d="M-2 0 L0 -5 L2 0 Z" fill="#7a3d10" />
            </g>
          ) : (
            <g transform={`translate(${me.x}, ${me.y})`}>
              <motion.g animate={reduce || achieved ? undefined : { y: [0, -1.5, 0] }} transition={{ duration: 1.2, repeat: Infinity }}>
                <circle cx={0} cy={-15} r={3.6} fill="#ffd7b5" stroke="#5b4a3a" strokeWidth={0.8} />
                <path d="M-3.6 -16 Q0 -21 3.6 -16 Z" fill="#ff6f91" />
                <rect x={-3.5} y={-11.5} width={7} height={7} rx={2} fill={achieved ? '#ffd166' : '#5b7cfa'} />
                <rect x={-6} y={-11} width={3} height={6} rx={1} fill="#c58b4f" />
                <path d="M-2 -4.5 L-3.5 0 M2 -4.5 L3.5 0" stroke="#5b4a3a" strokeWidth={1.6} strokeLinecap="round" />
                {achieved && <path d="M3 -10 L8 -17" stroke="#5b4a3a" strokeWidth={1.6} strokeLinecap="round" />}
              </motion.g>
            </g>
          )}
        </motion.g>
      </svg>
      <p className="absolute bottom-1.5 left-3 rounded-full bg-surface/80 px-2 py-0.5 text-[11px] font-semibold text-muted backdrop-blur-sm">
        {achieved ? '🏔️ Summit reached' : paused ? '⛺ Resting at camp' : done.length === 0 ? 'At the trailhead' : `${done.length} step${done.length === 1 ? '' : 's'} up the trail`}
      </p>
    </div>
  );
}

export function FutureNote({ note, open: forceOpen }: { note: string; open?: boolean }) {
  const [peek, setPeek] = useState(false);
  const shown = forceOpen || peek;
  return (
    <div className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border-hairline, var(--border))', background: 'var(--bg-tint, var(--primary-soft))' }}>
      <button onClick={() => !forceOpen && setPeek((p) => !p)} aria-expanded={shown} className="flex w-full cursor-pointer items-center gap-2 text-left text-xs font-semibold text-primary transition-all duration-150 ease-out active:scale-[0.98]">
        {shown ? <MailOpen className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--accent-warm, var(--accent))' }} /> : <Mail className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--accent-warm, var(--accent))' }} />}
        {forceOpen ? 'Your note from future you' : shown ? 'Note from future you' : 'A note from future you is waiting — opens at the summit (tap to peek)'}
      </button>
      <AnimatePresence initial={false}>
        {shown && (
          <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden whitespace-pre-line pt-1.5 font-display text-sm italic leading-relaxed">
            “{note}”
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export function LetterModal({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const reduce = useReducedMotion();
  return (
    <Modal open={Boolean(goal)} onClose={onClose} title={goal ? `🏆 ${goal.title}` : ''} footer={<Button onClick={onClose}>Keep going</Button>}>
      {goal?.futureNote && (
        <div className="relative mx-auto max-w-sm overflow-hidden pt-1" style={{ perspective: 600 }}>
          {/* the letter slides up out of the envelope */}
          <motion.div
            initial={reduce ? false : { y: 70, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.45, type: 'spring', stiffness: 90, damping: 15 }}
            className="relative z-10 mx-3 rounded-xl border border-border p-4 pb-10 shadow-lg"
            style={{ background: 'linear-gradient(var(--surface), var(--surface)), var(--bg)' }}
          >
            <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--accent-warm, var(--accent))' }}>
              From future you
            </p>
            <p className="mt-1 whitespace-pre-line font-display text-base italic leading-relaxed">“{goal.futureNote}”</p>
            <p className="mt-2 text-right text-xs text-muted">— you, who made it to the top</p>
          </motion.div>
          {/* envelope, its flap folding open behind the letter */}
          <div className="relative z-20 -mt-8 h-16 rounded-b-xl" style={{ background: soft('var(--primary)', 25), clipPath: 'polygon(0 0, 50% 45%, 100% 0, 100% 100%, 0 100%)' }} />
          <motion.div
            aria-hidden
            className="absolute inset-x-0 bottom-16 z-0 h-10 origin-bottom"
            style={{ background: soft('var(--primary)', 35), clipPath: 'polygon(0 100%, 50% 0, 100% 100%)' }}
            initial={reduce ? false : { rotateX: -180 }}
            animate={{ rotateX: 0 }}
            transition={{ duration: 0.5, ease: 'easeInOut' }}
          />
        </div>
      )}
    </Modal>
  );
}
