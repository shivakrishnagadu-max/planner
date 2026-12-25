/**
 * Journal day visuals.
 *   PolaroidWall — the day's photos pinned as tilted polaroids with tape and captions.
 *   PromptCard   — a gentle writing question above the entry box, per entry type (shuffle or ignore it).
 *   InkWell      — fills as you write that day; no counts, no target.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Plus, Shuffle } from 'lucide-react';
import { MAX_PHOTOS_PER_DAY, type Photo } from '@lp/shared';
import { Lightbox } from '@/features/memories/Lightbox';
import type { EntryKind } from './diaryMeta';

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------------------------------------------------------------- polaroids
const TAPE = ['#fac775', '#ed93b1', '#9fe1cb', '#b5d4f4', '#cecbf6'];

export function PolaroidWall({ photos, date }: { photos: Photo[]; date: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const reduce = useReducedMotion();
  if (!photos.length) return null;
  return (
    <section aria-label="Photos from this day" className="card p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold">
          {photos.length === 1 ? 'A snapshot from the day' : `${photos.length} snapshots from the day`}
        </h3>
        {photos.length < MAX_PHOTOS_PER_DAY ? (
          <Link to={`/journal/photos?upload=1&date=${date}`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            <Plus className="h-4 w-4" /> Add photo <span className="font-normal text-muted">({photos.length} of {MAX_PHOTOS_PER_DAY})</span>
          </Link>
        ) : (
          <span className="text-xs text-muted">{MAX_PHOTOS_PER_DAY} of {MAX_PHOTOS_PER_DAY} photos for this day</span>
        )}
      </div>
      <ul className="flex flex-wrap justify-center gap-x-5 gap-y-6 px-1 pb-2 pt-3 sm:justify-start">
        {photos.map((p, i) => {
          const h = hash(p.id);
          const tilt = ((h % 9) - 4) * 1.2; // −4.8° … +4.8°
          const tape = TAPE[h % TAPE.length]!;
          return (
            <motion.li
              key={p.id}
              initial={reduce ? false : { opacity: 0, y: -14, rotate: tilt * 2 }}
              animate={{ opacity: 1, y: 0, rotate: tilt }}
              transition={{ type: 'spring', stiffness: 160, damping: 14, delay: reduce ? 0 : i * 0.07 }}
              whileHover={reduce ? undefined : { rotate: 0, scale: 1.04, zIndex: 2 }}
              className="relative"
            >
              {/* tape */}
              <span aria-hidden className="absolute -top-2.5 left-1/2 z-10 h-5 w-14 -translate-x-1/2 rounded-[2px] opacity-85 shadow-sm" style={{ background: tape, transform: `translateX(-50%) rotate(${-tilt * 1.5}deg)` }} />
              <button
                onClick={() => setIndex(i)}
                aria-label={`Open photo${p.caption ? `: ${p.caption}` : ''}`}
                className="block w-36 cursor-pointer rounded-[3px] bg-white p-2 pb-1 text-left shadow-md ring-1 ring-black/5 sm:w-40"
              >
                <img src={p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="aspect-square w-full rounded-[2px] object-cover" />
                <span className="block h-9 truncate px-0.5 pt-1.5 text-center font-display text-sm italic text-neutral-700">{p.caption ?? ''}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>
      <Lightbox photos={photos} index={index} onIndex={setIndex} onClose={() => setIndex(null)} />
    </section>
  );
}

// ---------------------------------------------------------------- prompts
const PROMPTS: Record<EntryKind, string[]> = {
  journal: [
    'What made you smile today?',
    'Describe one moment you want to remember.',
    'What surprised you today?',
    'Who did you enjoy talking to, and why?',
    'What took more energy than you expected?',
    "What's one thing you'd do differently?",
    'What are you looking forward to tomorrow?',
  ],
  gratitude: [
    'Who made today a little easier?',
    'What small thing went right today?',
    "What's something you'd miss if it were gone?",
    'What did someone do that you appreciated?',
    'What comfort did you have today that you usually overlook?',
  ],
  note: ['Something to remember for later?', 'An idea worth keeping?', 'A line you read or heard today?'],
  voice_note: ['Talk through your day in a minute.', "Say one thing you're proud of today.", "What's on your mind right now?"],
};

/** The prompt for a kind, stable for a date until you shuffle. */
export function usePrompt(kind: EntryKind, date: string) {
  const [shift, setShift] = useState(0);
  const list = PROMPTS[kind];
  const prompt = list[(hash(date + kind) + shift) % list.length]!;
  return { prompt, shuffle: () => setShift((s) => s + 1) };
}

export function PromptCard({ prompt, onShuffle }: { prompt: string; onShuffle: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: 'color-mix(in srgb, var(--accent) 14%, var(--surface))' }}>
      <AnimatePresence mode="wait">
        <motion.p
          key={prompt}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="min-w-0 flex-1 font-display text-[17px] font-semibold italic leading-snug"
          aria-live="polite"
        >
          {prompt}
        </motion.p>
      </AnimatePresence>
      <button onClick={onShuffle} aria-label="Another question" title="Another question" className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-surface hover:text-text">
        <Shuffle className="h-4 w-4" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- ink well
/** A full well is about a good page of writing; it only ever fills, then a new day starts empty. */
const FULL_AT = 700;

export function InkWell({ chars }: { chars: number }) {
  const reduce = useReducedMotion();
  const f = Math.max(0, Math.min(1, chars / FULL_AT));
  // Ink surface y inside the bottle (bottom at y=92): truly empty until you write.
  const level = f === 0 ? 100 : 88 - 54 * f;
  const words = f === 0 ? 'Empty — fills as you write' : f < 0.35 ? 'A few drops in' : f < 0.75 ? 'Filling nicely' : f < 1 ? 'Almost full' : 'A full well today';
  return (
    <div className="flex shrink-0 flex-col items-center" aria-label={`Ink well: ${words.toLowerCase()}`} role="img">
      <svg viewBox="0 0 64 96" className="h-24 w-16">
        <defs>
          <clipPath id="well">
            <path d="M14 30 Q14 24 20 22 L20 12 L44 12 L44 22 Q50 24 50 30 L54 82 Q54 92 44 92 L20 92 Q10 92 10 82 Z" />
          </clipPath>
        </defs>
        <g clipPath="url(#well)">
          <motion.rect x="0" width="64" height="96" fill="#3b5bdb" initial={false} animate={{ y: level }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 60, damping: 14 }} />
          <motion.path
            d="M0 0 q8 -4 16 0 t16 0 t16 0 t16 0 V6 H0 Z"
            fill="#5c7cfa"
            initial={false}
            animate={{ y: level - 2, x: reduce ? 0 : [0, -16, 0] }}
            transition={{ y: { type: 'spring', stiffness: 60, damping: 14 }, x: { duration: 3, repeat: Infinity, ease: 'linear' } }}
          />
        </g>
        <path d="M14 30 Q14 24 20 22 L20 12 L44 12 L44 22 Q50 24 50 30 L54 82 Q54 92 44 92 L20 92 Q10 92 10 82 Z" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="2" />
        <rect x="17" y="6" width="30" height="7" rx="2" fill="currentColor" opacity="0.35" />
        <path d="M18 40 Q17 60 19 78" stroke="#fff" strokeOpacity="0.35" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        {/* a quill resting in the well */}
        <path d="M40 16 L58 1 Q63 3 60 8 L42 20 Z" fill="currentColor" opacity="0.2" />
      </svg>
      <span className="mt-0.5 max-w-20 text-center text-[10px] leading-tight text-muted">{words}</span>
    </div>
  );
}

export function useInkChars(saved: { content: string }[], draft: string) {
  return useMemo(() => saved.reduce((s, e) => s + e.content.trim().length, 0) + draft.trim().length, [saved, draft]);
}
