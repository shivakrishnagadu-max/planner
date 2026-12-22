/**
 * The five focus techniques: each one is a list of phases (focus / break) plus cues, which are
 * sounds and notifications at set points in a phase. The timer engine (FocusProvider) only
 * follows this plan, so a new technique needs only a new entry here and a visual.
 */
import type { FocusTechnique } from '@lp/shared';
import type { SoundName } from './sounds';

export interface Phase {
  kind: 'focus' | 'break';
  minutes: number;
  label: string;
}

export interface Cue {
  /** Milliseconds into the phase. */
  atMs: number;
  sound: SoundName;
  /** In-app toast, and a system notification when the tab is in the background. */
  message?: string;
}

export interface Technique {
  id: FocusTechnique;
  name: string;
  emoji: string;
  /** Who it suits, from the card. */
  forWho: string;
  blurb: string;
  durations: number[];
  defaultMinutes: number;
  /** A soft tick each second is offered for these. */
  canTick: boolean;
  accent: string;
  plan: (minutes: number) => Phase[];
  rhythm: (minutes: number) => string;
  /** Cues inside a phase (the phase's end is handled by `endOf`). */
  cues: (phase: Phase, index: number, phases: Phase[]) => Cue[];
  /** Sound and message when a phase ends; `last` = the whole session is done. */
  endOf: (phase: Phase, index: number, phases: Phase[]) => { sound: SoundName; message: string };
  /** What the done screen says. */
  doneLine: (focused: number) => string;
}

const MIN = 60_000;
const focusRounds = (phases: Phase[], i: number) => phases.slice(0, i + 1).filter((p) => p.kind === 'focus').length;
const totalRounds = (phases: Phase[]) => phases.filter((p) => p.kind === 'focus').length;

export const TECHNIQUES: Technique[] = [
  {
    id: 'pomodoro',
    name: 'Pomodoro',
    emoji: '🍅',
    forWho: 'For getting through a to-do in steady rounds',
    blurb: 'Focus in short rounds with a break after each one, and a longer break after the set. A bell rings at every switch.',
    durations: [25, 50],
    defaultMinutes: 25,
    canTick: true,
    accent: '#ef5a4f',
    plan: (m) => {
      const rounds = m >= 50 ? 2 : 4;
      const short = m >= 50 ? 10 : 5;
      const long = m >= 50 ? 20 : 15;
      const out: Phase[] = [];
      for (let r = 1; r <= rounds; r++) {
        out.push({ kind: 'focus', minutes: m, label: `Focus · round ${r} of ${rounds}` });
        out.push(r < rounds ? { kind: 'break', minutes: short, label: 'Short break' } : { kind: 'break', minutes: long, label: 'Long break' });
      }
      return out;
    },
    rhythm: (m) => (m >= 50 ? '50 min focus · 10 min break · 2 rounds' : '25 min focus · 5 min break · 4 rounds'),
    cues: (p) => (p.kind === 'focus' && p.minutes >= 20 ? [{ atMs: (p.minutes - 2) * MIN, sound: 'softBell', message: '2 minutes left in this round' }] : []),
    endOf: (p, i, all) => {
      if (i === all.length - 1) return { sound: 'fanfare', message: 'Pomodoro set complete 🍅 Well done.' };
      if (p.kind === 'focus') return { sound: 'bell', message: `Round ${focusRounds(all, i)} done. ${all[i + 1]!.label}: stand up and look away from the screen.` };
      return { sound: 'chime', message: `Break over. Round ${focusRounds(all, i) + 1} of ${totalRounds(all)} starts now.` };
    },
    doneLine: (f) => `${f} minutes of focus, round by round.`,
  },
  {
    id: 'candle',
    name: 'Candle',
    emoji: '🕯️',
    forWho: 'For calm, unhurried focus',
    blurb: 'Light a candle and work until it burns down. There are no interruptions: a singing bowl at the start, and again at the end.',
    durations: [20, 30, 45],
    defaultMinutes: 30,
    canTick: false,
    accent: '#f5a524',
    plan: (m) => [{ kind: 'focus', minutes: m, label: 'Calm focus' }],
    rhythm: (m) => `${m} min, one gentle sound at the end`,
    cues: () => [],
    endOf: () => ({ sound: 'bowl', message: 'The candle has burned down 🕯️ Take one slow breath before you move on.' }),
    doneLine: (f) => `${f} calm minutes, until the candle burned down.`,
  },
  {
    id: 'hourglass',
    name: 'Hourglass',
    emoji: '⏳',
    forWho: 'For classic, single-block focus',
    blurb: 'Turn the glass and focus until the sand runs out, then turn it again if you want another round. A soft tick is optional.',
    durations: [15, 25, 45, 60],
    defaultMinutes: 25,
    canTick: true,
    accent: '#d9a55b',
    plan: (m) => [{ kind: 'focus', minutes: m, label: 'Focus' }],
    rhythm: (m) => `${m} min block, then flip it again if you like`,
    cues: (p) => (p.minutes >= 15 ? [{ atMs: (p.minutes - 1) * MIN, sound: 'softBell', message: 'One minute of sand left' }] : []),
    endOf: () => ({ sound: 'sandDone', message: "The sand's run out ⏳ Flip it again, or take a break." }),
    doneLine: (f) => `${f} minutes, until the last grain fell.`,
  },
  {
    id: 'plant',
    name: 'Plant',
    emoji: '🌱',
    forWho: 'For students and building a daily habit',
    blurb: 'A seed grows while you focus: sprout, leaves, then a flower. If you stop early it wilts. Grow one a day and watch the week fill up.',
    durations: [10, 20, 30],
    defaultMinutes: 20,
    canTick: false,
    accent: '#4bb35a',
    plan: (m) => [{ kind: 'focus', minutes: m, label: 'Growing' }],
    rhythm: (m) => `${m} min to grow one plant`,
    cues: (p) => [
      { atMs: p.minutes * MIN * 0.25, sound: 'sprout' },
      { atMs: p.minutes * MIN * 0.5, sound: 'sprout', message: 'Halfway. Your plant has its first leaves 🌿' },
      { atMs: p.minutes * MIN * 0.75, sound: 'sprout' },
    ],
    endOf: () => ({ sound: 'bloom', message: 'Your plant is fully grown 🌸' }),
    doneLine: (f) => `${f} minutes, and one more plant for today.`,
  },
  {
    id: 'sunset',
    name: 'Sunset',
    emoji: '🌅',
    forWho: 'For long, deep work',
    blurb: 'One long block, about the length of a natural energy cycle, while the sun sets. A soft gong at halfway, a bell 10 minutes before the end, then 20 minutes of real rest.',
    durations: [60, 90],
    defaultMinutes: 90,
    canTick: false,
    accent: '#ff7a59',
    plan: (m) => [
      { kind: 'focus', minutes: m, label: 'Deep work' },
      { kind: 'break', minutes: 20, label: 'Rest, away from screens' },
    ],
    rhythm: (m) => `${m} min deep work · 20 min rest`,
    cues: (p) =>
      p.kind === 'focus'
        ? [
            { atMs: (p.minutes * MIN) / 2, sound: 'softGong', message: 'Halfway through deep work. Relax your shoulders and keep going.' },
            { atMs: (p.minutes - 10) * MIN, sound: 'softBell', message: '10 minutes of daylight left. Start wrapping up your thought.' },
          ]
        : [],
    endOf: (p) =>
      p.kind === 'focus'
        ? { sound: 'gong', message: 'Sunset 🌅 Deep work done. Rest for 20 minutes: walk, stretch, look far away.' }
        : { sound: 'chime', message: 'Rest is over. Come back when you are ready.' },
    doneLine: (f) => `${f} minutes of deep work, from daylight to dusk.`,
  },
];

export const technique = (id: FocusTechnique) => TECHNIQUES.find((t) => t.id === id) ?? TECHNIQUES[0]!;
export const plannedFocus = (phases: Phase[]) => phases.filter((p) => p.kind === 'focus').reduce((s, p) => s + p.minutes, 0);
