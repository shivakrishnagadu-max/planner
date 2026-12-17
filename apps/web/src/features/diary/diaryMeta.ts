import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Droplets,
  Flag,
  Image as ImageIcon,
  Moon,
  PenLine,
  Pill,
  Repeat,
  Smile,
  Sunrise,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { DiaryEntry, Goal, Photo, TimelineSource } from '@lp/shared';

export const SOURCE_META: Record<TimelineSource, { icon: LucideIcon; color: string; label: string }> = {
  event: { icon: CalendarDays, color: 'var(--c1)', label: 'Calendar' },
  task: { icon: CheckCircle2, color: 'var(--success)', label: 'Task' },
  reminder: { icon: Bell, color: 'var(--c6)', label: 'Reminder' },
  water: { icon: Droplets, color: 'var(--c4)', label: 'Water' },
  sleep_wake: { icon: Sunrise, color: 'var(--c3)', label: 'Sleep' },
  sleep_bed: { icon: Moon, color: 'var(--c5)', label: 'Sleep' },
  medicine: { icon: Pill, color: 'var(--c2)', label: 'Medicine' },
  habit: { icon: Repeat, color: 'var(--accent)', label: 'Habit' },
  photo: { icon: ImageIcon, color: 'var(--c3)', label: 'Photo' },
  mood: { icon: Smile, color: 'var(--accent-2)', label: 'Mood' },
  goal: { icon: Trophy, color: 'var(--c2)', label: 'Goal' },
  milestone: { icon: Flag, color: 'var(--c1)', label: 'Milestone' },
  diary: { icon: PenLine, color: 'var(--primary)', label: 'Journal' },
};

export const MOOD_EMOJI = ['', '😣', '😕', '😐', '🙂', '😄'];
export const MOOD_LABEL = ['', 'Rough', 'Low', 'Okay', 'Good', 'Great'];

export const ENTRY_KINDS = [
  { value: 'journal', label: 'Journal', emoji: '📝' },
  { value: 'gratitude', label: 'Gratitude', emoji: '🙏' },
  { value: 'note', label: 'Note', emoji: '📌' },
  { value: 'voice_note', label: 'Voice note', emoji: '🎙️' },
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number]['value'];
export const entryKindMeta = (k: string) => ENTRY_KINDS.find((x) => x.value === k) ?? ENTRY_KINDS[0];

// ---- API shapes not covered by @lp/shared ----
export interface PeriodDay {
  date: string;
  waterMl: number;
  sleepMinutes: number | null;
  tasksCompleted: number;
  habitsDone: number;
  entries: number;
  photos: number;
  mood: number | null;
}
export interface SummaryRow {
  id: string;
  period: 'day' | 'week' | 'month' | 'year';
  periodStart: string;
  content: string;
  generator: 'ai' | 'template';
  generatedAt: string;
}
export interface PeriodData {
  period: 'week' | 'month' | 'year';
  from: string;
  to: string;
  days: PeriodDay[];
  entries: DiaryEntry[];
  summaries: SummaryRow[];
  photos: Photo[];
}
export interface SearchHit {
  type: 'entry' | 'summary' | 'event' | 'photo';
  id: string;
  date: string;
  title: string;
  snippet: string;
}
export interface OnThisDayData {
  date: string;
  entries: DiaryEntry[];
  summaries: { id: string; periodStart: string; content: string }[];
  photos: Photo[];
}
export interface YearReview {
  year: number;
  photos: Photo[];
  goals: Goal[];
  milestones: { title: string; doneAt: string; goalTitle: string }[];
  habits: { name: string; color: string | null; daysDone: number; bestStreak: number; unit: 'days' | 'weeks' }[];
  memorable: DiaryEntry[];
  occasions: { title: string; kind: 'birthday' | 'anniversary'; date: string }[];
  totals: { tasksCompleted: number; waterMl: number; avgSleepMinutes: number | null; habitCheckins: number; diaryEntries: number; photos: number; events: number };
  monthly: { month: number; tasks: number; photos: number; entries: number; habits: number; highlight: string | null }[];
}

/** A simple activity score used to colour heat calendars. */
export const activityScore = (d: PeriodDay) => d.entries * 2 + d.photos * 2 + d.tasksCompleted + d.habitsDone + (d.waterMl > 0 ? 1 : 0) + (d.sleepMinutes ? 1 : 0) + (d.mood ? 1 : 0);
