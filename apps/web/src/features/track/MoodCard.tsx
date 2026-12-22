/**
 * "How are you feeling?" — five taps, and a little mochi friend below reacts to your mood:
 * bouncing with sparkles when it's great, swaying when good, breathing when okay, drooping
 * under a small cloud when low, and sitting in the rain when it's rough.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { useToday } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { MOODS } from './TodayCheckins';

const LOOK: Record<number, { body: string; cheek: string; line: string; note: string }> = {
  5: { body: '#ffd56b', cheek: '#ff9fb2', line: '#5b3b12', note: 'Yay! Keep that glow ✨' },
  4: { body: '#9fe8c6', cheek: '#ffadc0', line: '#1f4d3a', note: 'Nice — a good day.' },
  3: { body: '#c9cffd', cheek: '#f7b6c8', line: '#2f3266', note: 'Steady is good too.' },
  2: { body: '#b7d6f7', cheek: '#f0b8c8', line: '#23405f', note: 'Be kind to yourself today 💛' },
  1: { body: '#c4ccd8', cheek: '#e8b4c0', line: '#2b3442', note: 'A rough one. Water, a slow breath, a short walk — small things help.' },
};

/** The character. Pure SVG + framer-motion, no images. */
function Mochi({ mood }: { mood: number }) {
  const l = LOOK[mood]!;
  const motionFor =
    mood === 5
      ? { animate: { y: [0, -14, 0], scaleY: [1, 1.04, 0.96, 1] }, transition: { duration: 0.9, repeat: Infinity, ease: 'easeInOut' as const } }
      : mood === 4
        ? { animate: { rotate: [-4, 4, -4] }, transition: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' as const } }
        : mood === 3
          ? { animate: { scale: [1, 1.03, 1] }, transition: { duration: 3.5, repeat: Infinity, ease: 'easeInOut' as const } }
          : mood === 2
            ? { animate: { y: [4, 6, 4], rotate: [-2, -2, -2] }, transition: { duration: 3, repeat: Infinity } }
            : { animate: { y: [6, 7, 6] }, transition: { duration: 2, repeat: Infinity } };

  return (
    <svg viewBox="0 0 200 170" className="h-44 w-full" role="img" aria-label={`A little friend feeling ${MOODS.find((m) => m.value === mood)?.label.toLowerCase()}`}>
      {/* weather above */}
      {mood <= 2 && (
        <motion.g initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <g fill={mood === 1 ? '#94a3b8' : '#cbd5e1'}>
            <circle cx="88" cy="30" r="14" />
            <circle cx="106" cy="24" r="17" />
            <circle cx="122" cy="32" r="12" />
            <rect x="80" y="30" width="50" height="14" rx="7" />
          </g>
          {mood === 1 &&
            [92, 106, 120].map((x, i) => (
              <motion.path key={x} d={`M${x} 48 q-3 6 0 9 q3 -3 0 -9`} fill="#60a5fa" animate={{ y: [0, 30], opacity: [1, 0] }} transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.35 }} />
            ))}
        </motion.g>
      )}
      {mood === 5 &&
        [
          [40, 40],
          [160, 46],
          [52, 104],
          [152, 100],
          [100, 18],
        ].map(([x, y], i) => (
          <motion.path
            key={i}
            d={`M${x} ${y! - 7} L${x! + 2} ${y! - 2} L${x! + 7} ${y} L${x! + 2} ${y! + 2} L${x} ${y! + 7} L${x! - 2} ${y! + 2} L${x! - 7} ${y} L${x! - 2} ${y! - 2} Z`}
            fill="#ffc83d"
            animate={{ scale: [0.4, 1.1, 0.4], opacity: [0.4, 1, 0.4], rotate: [0, 45, 0] }}
            style={{ transformOrigin: `${x}px ${y}px` }}
            transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.25 }}
          />
        ))}
      {mood === 4 && (
        <motion.text x="150" y="58" fontSize="18" animate={{ y: [58, 50, 58], opacity: [0.6, 1, 0.6] }} transition={{ duration: 2, repeat: Infinity }}>
          ♪
        </motion.text>
      )}

      {/* shadow */}
      <ellipse cx="100" cy="158" rx="46" ry="6" fill="#000" opacity="0.08" />

      <motion.g style={{ transformOrigin: '100px 150px' }} {...motionFor}>
        {/* body */}
        <path d="M100 58 C 140 58, 152 92, 150 118 C 148 144, 128 152, 100 152 C 72 152, 52 144, 50 118 C 48 92, 60 58, 100 58 Z" fill={l.body} />
        <path d="M74 78 C 80 68, 92 64, 100 64" stroke="white" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" fill="none" />
        {/* little arms */}
        {mood === 5 ? (
          <>
            <path d="M52 108 q-16 -14 -10 -30" stroke={l.body} strokeWidth="12" strokeLinecap="round" fill="none" />
            <path d="M148 108 q16 -14 10 -30" stroke={l.body} strokeWidth="12" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <path d="M54 118 q-10 6 -8 16" stroke={l.body} strokeWidth="12" strokeLinecap="round" fill="none" />
            <path d="M146 118 q10 6 8 16" stroke={l.body} strokeWidth="12" strokeLinecap="round" fill="none" />
          </>
        )}
        {/* cheeks */}
        <ellipse cx="74" cy="114" rx="9" ry="6" fill={l.cheek} opacity={mood >= 3 ? 0.8 : 0.45} />
        <ellipse cx="126" cy="114" rx="9" ry="6" fill={l.cheek} opacity={mood >= 3 ? 0.8 : 0.45} />
        {/* eyes */}
        {mood === 5 ? (
          <>
            <path d="M78 100 q8 -10 16 0" stroke={l.line} strokeWidth="4" strokeLinecap="round" fill="none" />
            <path d="M106 100 q8 -10 16 0" stroke={l.line} strokeWidth="4" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <motion.g animate={{ scaleY: [1, 1, 0.1, 1] }} transition={{ duration: 4, repeat: Infinity, times: [0, 0.9, 0.95, 1] }} style={{ transformOrigin: '100px 100px' }}>
              <circle cx="86" cy={mood <= 2 ? 102 : 100} r="6" fill={l.line} />
              <circle cx="114" cy={mood <= 2 ? 102 : 100} r="6" fill={l.line} />
              <circle cx="88" cy="98" r="2" fill="white" />
              <circle cx="116" cy="98" r="2" fill="white" />
            </motion.g>
            {mood <= 2 && (
              <>
                {/* worried brows: the inner ends lift */}
                <path d="M78 92 l10 -4" stroke={l.line} strokeWidth="2.5" strokeLinecap="round" />
                <path d="M122 92 l-10 -4" stroke={l.line} strokeWidth="2.5" strokeLinecap="round" />
              </>
            )}
          </>
        )}
        {mood === 1 && <motion.path d="M80 110 q-3 6 0 9 q3 -3 0 -9" fill="#60a5fa" animate={{ y: [0, 10], opacity: [1, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />}
        {/* mouth */}
        {mood === 5 && <path d="M88 116 q12 16 24 0 Z" fill={l.line} />}
        {mood === 4 && <path d="M90 117 q10 9 20 0" stroke={l.line} strokeWidth="3.5" strokeLinecap="round" fill="none" />}
        {mood === 3 && <path d="M92 120 h16" stroke={l.line} strokeWidth="3.5" strokeLinecap="round" />}
        {mood === 2 && <path d="M91 123 q9 -6 18 0" stroke={l.line} strokeWidth="3.5" strokeLinecap="round" fill="none" />}
        {mood === 1 && <path d="M90 125 q10 -9 20 0" stroke={l.line} strokeWidth="3.5" strokeLinecap="round" fill="none" />}
      </motion.g>
    </svg>
  );
}

export function MoodCard({ date }: { date: string }) {
  const today = useToday();
  const invalidate = useInvalidate();
  const mood = useQuery({ queryKey: qk.mood(date, date), queryFn: () => api.get<{ id: string; mood: number }[]>(`/health/mood${qs({ from: date, to: date })}`) });
  const set = useMutation({
    mutationFn: (m: number | null) => api.put('/health/mood/day', { date, mood: m }),
    onSuccess: () => invalidate(['mood']),
    onError: (e) => toast.error((e as Error).message),
  });
  const current = set.isPending && set.variables !== undefined ? set.variables : mood.data?.length ? mood.data[mood.data.length - 1]!.mood : null;

  return (
    <div className="card flex h-full flex-col p-5">
      <h3 className="font-display text-xl font-bold">{date === today ? 'How are you feeling?' : 'How did you feel?'}</h3>
      {/* (kept short so it sits at the front of the ritual cards) */}
      <p className="text-sm text-muted">Tap one — tap again to clear.</p>
      <div className="mt-3 grid grid-cols-5 gap-1" role="radiogroup" aria-label="Mood">
        {MOODS.map((m) => (
          <motion.button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={current === m.value}
            aria-label={m.label}
            whileTap={{ scale: 0.85 }}
            onClick={() => set.mutate(current === m.value ? null : m.value)}
            className={cn('flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-2xl py-2 transition', current === m.value ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2 hover:scale-105')}
          >
            <span className={cn('text-2xl transition sm:text-[1.7rem]', current !== null && current !== m.value && 'opacity-50 grayscale')} aria-hidden>
              {m.emoji}
            </span>
            <span className="truncate text-[10px] font-semibold text-muted">{m.label}</span>
          </motion.button>
        ))}
      </div>
      <div className="relative mt-3 flex flex-1 flex-col items-center justify-end rounded-2xl" style={current ? { background: `radial-gradient(circle at 50% 70%, color-mix(in srgb, ${LOOK[current]!.body} 35%, transparent), transparent 70%)` } : undefined}>
        <AnimatePresence mode="wait">
          {current ? (
            <motion.div key={current} className="w-full" initial={{ opacity: 0, scale: 0.6, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ type: 'spring', damping: 14, stiffness: 220 }}>
              <Mochi mood={current} />
              <p className="pb-2 text-center text-sm font-semibold">{LOOK[current]!.note}</p>
            </motion.div>
          ) : (
            <motion.p key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-12 text-center text-sm text-muted">
              Pick a face and your little friend will show up here.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
