/** Shapes returned by the API (camelCase, ISO-8601 UTC timestamps). */
import type { DashboardLayout, Priority, ThemeId } from './schemas';

export interface UserProfile {
  id: string;
  email: string | null;
  displayName: string;
  timezone: string;
  createdAt: string;
}

export interface Preferences {
  theme: ThemeId;
  dashboardLayout: DashboardLayout;
  waterGoalMl: number;
  sleepGoalMinutes: number;
  dayStart: string;
  dayEnd: string;
  browserNotifications: boolean;
  inAppNotifications: boolean;
}

export interface Me {
  profile: UserProfile;
  preferences: Preferences;
  capabilities: { ai: boolean; speech: 'azure' | 'browser'; storage: boolean };
}

export interface PhotoRef {
  id: string;
  caption: string | null;
  thumbUrl: string;
  url: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  kind: 'event' | 'meeting' | 'appointment' | 'birthday' | 'anniversary';
  category: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  rrule: string | null;
  photos: PhotoRef[];
  createdAt: string;
  updatedAt: string;
}

/** A concrete occurrence of an event within a requested range. */
export interface EventOccurrence extends CalendarEvent {
  occurrenceStart: string;
  occurrenceEnd: string;
  recurring: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  priority: Priority;
  category: string;
  dueAt: string | null;
  estimateMinutes: number | null;
  scheduledStart: string | null;
  isTopPriority: boolean;
  status: 'pending' | 'completed';
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: string;
  title: string;
  notes: string | null;
  startAt: string;
  rrule: string | null;
  priority: Priority;
  channels: ('in_app' | 'browser')[];
  status: 'active' | 'completed' | 'paused';
  nextFireAt: string | null;
  snoozedUntil: string | null;
  lastFiredAt: string | null;
  medicineId: string | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string | null;
  kind: 'reminder' | 'medicine' | 'system';
  reminderId: string | null;
  scheduledFor: string;
  readAt: string | null;
  createdAt: string;
}

export interface WaterLog {
  id: string;
  amountMl: number;
  loggedAt: string;
}
export interface WaterDay {
  date: string;
  totalMl: number;
  goalMl: number;
  logs: WaterLog[];
}
export interface SleepLog {
  id: string;
  bedtime: string;
  wakeTime: string;
  durationMinutes: number;
  quality: number | null;
  notes: string | null;
  /** Local date the sleep ended on (the "night of"). */
  date: string;
}
export interface Medicine {
  id: string;
  name: string;
  dosage: string | null;
  frequency: 'daily' | 'weekly' | 'as_needed';
  daysOfWeek: number[] | null;
  times: string[];
  startDate: string;
  endDate: string | null;
  remind: boolean;
  active: boolean;
  notes: string | null;
}
export interface MedicineDose {
  medicineId: string;
  name: string;
  dosage: string | null;
  scheduledFor: string;
  status: 'taken' | 'skipped' | 'due' | 'upcoming';
  logId: string | null;
}
export interface MedicineLog {
  id: string;
  medicineId: string;
  medicineName: string;
  status: 'taken' | 'skipped';
  scheduledFor: string | null;
  loggedAt: string;
}

export interface Habit {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  frequency: 'daily' | 'weekly' | 'custom';
  targetPerWeek: number | null;
  daysOfWeek: number[] | null;
  archived: boolean;
  createdAt: string;
  /** Completed dates within the requested window. */
  doneDates: string[];
  streak: { current: number; best: number; unit: 'days' | 'weeks' };
  rate30: number;
}

export interface Goal {
  id: string;
  title: string;
  description: string | null;
  category: string;
  targetDate: string | null;
  status: 'active' | 'achieved' | 'paused';
  achievedAt: string | null;
  milestones: Milestone[];
  progress: number;
  createdAt: string;
}
export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  position: number;
}

export interface Photo {
  id: string;
  caption: string | null;
  takenOn: string;
  category: string;
  pinned: boolean;
  width: number | null;
  height: number | null;
  contentType: string;
  sizeBytes: number;
  url: string;
  thumbUrl: string;
  eventIds: string[];
  createdAt: string;
}

export type TimelineSource =
  | 'event'
  | 'task'
  | 'reminder'
  | 'water'
  | 'sleep_wake'
  | 'sleep_bed'
  | 'medicine'
  | 'habit'
  | 'photo'
  | 'mood'
  | 'goal'
  | 'milestone'
  | 'diary';

export interface TimelineItem {
  /** `${sourceType}:${sourceId}` — stable key. */
  key: string;
  sourceType: TimelineSource;
  sourceId: string;
  at: string | null;
  label: string;
  detail: string | null;
  /** auto = derived from a record, manual = written by the user. */
  origin: 'auto' | 'manual';
  hidden: boolean;
  edited: boolean;
  thumbUrl?: string;
}

export interface DiaryEntry {
  id: string;
  entryDate: string;
  kind: 'journal' | 'gratitude' | 'voice_note' | 'note';
  content: string;
  occurredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailySummary {
  id: string;
  date: string;
  period: 'day' | 'week' | 'month' | 'year';
  content: string;
  generator: 'ai' | 'template';
  stale: boolean;
  generatedAt: string;
}

export interface DayStats {
  waterMl: number;
  waterGoalMl: number;
  sleepMinutes: number | null;
  sleepQuality: number | null;
  tasksCompleted: number;
  tasksPending: number;
  habitsDone: number;
  habitsScheduled: number;
  medicinesTaken: number;
  medicinesSkipped: number;
  photos: number;
  mood: number | null;
}

export interface DiaryDay {
  date: string;
  timeline: TimelineItem[];
  entries: DiaryEntry[];
  summary: DailySummary | null;
  stats: DayStats;
  photos: Photo[];
}

export interface AssistantPreviewField {
  label: string;
  value: string;
}
export interface AssistantResponse {
  kind: 'confirm' | 'answer' | 'clarify' | 'done' | 'error' | 'navigate';
  message: string;
  /** Opaque, server-signed action to send back on confirmation. */
  actionToken?: string;
  preview?: { title: string; fields: AssistantPreviewField[] };
  /**
   * Several things to save from one message ("tomorrow I have to learn AI, play with my kid and
   * work on the planner"). Confirm with the same actionToken plus the indices the user kept.
   */
  items?: { title: string; fields: AssistantPreviewField[]; warnings: string[] }[];
  warnings?: string[];
  navigateTo?: string;
  data?: unknown;
  parser: 'ai' | 'rules';
}

export interface PlanProposal {
  date: string;
  items: { taskId: string; title: string; start: string; end: string }[];
  fixed: { title: string; start: string; end: string; kind: 'event' | 'reminder' }[];
  unscheduled: { taskId: string; title: string; reason: string }[];
  freeMinutes: number;
  notes: string | null;
  generator: 'ai' | 'rules';
}

export interface DashboardData {
  date: string;
  quote: { text: string; author: string };
  topTasks: Task[];
  events: EventOccurrence[];
  reminders: Reminder[];
  taskProgress: { completed: number; total: number; pendingAll: number };
  water: { totalMl: number; goalMl: number };
  sleep: SleepLog | null;
  sleepAvg7: number | null;
  medicines: MedicineDose[];
  habits: { id: string; name: string; color: string | null; icon: string | null; doneToday: boolean; scheduledToday: boolean; streak: number }[];
  pinnedPhotos: Photo[];
  recentDiary: DiaryEntry[];
}
