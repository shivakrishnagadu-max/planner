/** Shapes returned by the API (camelCase, ISO-8601 UTC timestamps). */
import type { DashboardLayout, Priority, ThemeId } from './schemas';
import type { ConsentRecord } from './consent';

export interface UserProfile {
  id: string;
  email: string | null;
  displayName: string;
  timezone: string;
  createdAt: string;
  /** Terms/Privacy version accepted (LEGAL_VERSION), null until accepted. */
  legalTermsVersion: string | null;
  legalAcceptedAt: string | null;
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
  /** ISO 4217 code for the money tracker; null until the user picks one. */
  currency: string | null;
  /** Water tracking is opt-in. */
  trackWater: boolean;
  /** The water goal follows your weight (35 ml per kg) until you set your own. */
  waterGoalAuto: boolean;
  /** One glass, in ml; "Pour a glass" adds this much. */
  glassMl: number;
}

/** Everything the Track ritual cards show for one day. */
export interface RitualsDay {
  date: string;
  water: { glasses: number; goalGlasses: number; glassMl: number; totalMl: number; goalMl: number; goalAuto: boolean };
  meditation: { minutes: number; sessions: number };
  /** The night ending on `date`; bed/wake are local HH:mm when exact times were logged. */
  sleep: {
    minutes: number | null;
    bed: string | null;
    wake: string | null;
    week: { date: string; minutes: number | null; bed: string | null; wake: string | null }[];
  };
  meals: { meal: 'breakfast' | 'lunch' | 'dinner'; target: string; eatenAt: string | null; onTime: boolean | null }[];
  move: { walk: number; exercise: number; goal: number };
}

export interface DailyCheckin {
  date: string;
  /** 1 rough · 2 okay · 3 great */
  sleep: number | null;
}

export interface Me {
  profile: UserProfile;
  preferences: Preferences;
  capabilities: { ai: boolean; speech: 'azure' | 'browser'; storage: boolean; support: boolean; supportTeam: boolean; admin: boolean };
  consents: ConsentRecord[];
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
  /** Has a "remind me" reminder at its due time. */
  remind?: boolean;
  /** Times this was moved to a later day. */
  rolloverCount: number;
  /** The title is a 2-minute step; the full task is in originalTitle. */
  isShrunk: boolean;
  originalTitle: string | null;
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
  /** In-app path to open, e.g. a support reply. */
  link: string | null;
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
  /** The daily moment it is attached to: after a routine, or at a time (HH:mm). */
  cueType: 'routine' | 'time';
  anchorRoutine: string | null;
  cueTime: string | null;
  /** Where it shows on Today; null = any time. */
  dayPeriod: 'morning' | 'day' | 'evening' | null;
  /** The name is a 2-minute step; the full habit is in originalName. */
  isShrunk: boolean;
  originalName: string | null;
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
  /** A note from "future me", opened like a letter when the goal is achieved. */
  futureNote: string | null;
  milestones: Milestone[];
  progress: number;
  createdAt: string;
}
export type FocusTechnique = 'pomodoro' | 'candle' | 'hourglass' | 'plant' | 'sunset';
export interface FocusSession {
  id: string;
  taskId: string | null;
  /** The task's current title (null if it was deleted or the session had no task). */
  taskTitle: string | null;
  technique: FocusTechnique;
  plannedMinutes: number;
  focusedMinutes: number;
  completed: boolean;
  startedAt: string;
  endedAt: string;
}
/** Focus sessions on one local date. */
export interface FocusDay {
  date: string;
  sessions: FocusSession[];
  focusedMinutes: number;
  completed: number;
}
/** Focus totals for one local date (days with no sessions are left out). */
export interface FocusDaySummary {
  date: string;
  focusedMinutes: number;
  sessions: number;
  completed: number;
  /** Plant sessions grown to the end. */
  plants: number;
}

// ---------- body & food ----------
export interface BodyProfile {
  heightCm: number | null;
  sex: 'female' | 'male' | null;
  birthYear: number | null;
  activity: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  goal: 'lose' | 'maintain' | 'gain';
  caloriesTarget: number | null;
  proteinTargetG: number | null;
  fiberTargetG: number | null;
  showBmi: boolean;
  targetWeightKg: number | null;
}
export interface Food {
  id: string;
  name: string;
  portion: string | null;
  emoji: string | null;
  kcal: number;
  proteinG: number;
  fiberG: number;
  archived: boolean;
  /** Where the numbers came from (null = you entered them). */
  source: string | null;
  /** How many times you've logged it (most-used first in the picker). */
  uses: number;
}
/** One food found in a "Describe it" text, with where its numbers came from. */
export interface FoodEstimateItem {
  /** The words it came from, e.g. "2 rotis". */
  text: string;
  name: string;
  portion: string | null;
  emoji: string | null;
  servings: number;
  /** Per serving. */
  kcal: number;
  proteinG: number;
  fiberG: number;
  match: 'my-food' | 'starter' | 'ai' | 'none';
  foodId: string | null;
  source: string | null;
}
export interface FoodEstimate {
  items: FoodEstimateItem[];
  ai: { available: boolean; used: boolean; remainingToday: number; note: string | null };
}
export interface FoodLog {
  id: string;
  logDate: string;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  foodId: string | null;
  name: string;
  emoji: string | null;
  servings: number;
  kcal: number;
  proteinG: number;
  fiberG: number;
  loggedAt: string;
}
export interface DayTargets {
  calories: number;
  proteinG: number;
  fiberG: number;
  waterMl: number;
  /** What the formulas suggest (shown next to your own targets). */
  suggested: { calories: number; proteinG: number; fiberG: number; waterMl: number; bmr: number; tdee: number };
  /** Which targets are your own rather than suggested. */
  custom: { calories: boolean; proteinG: boolean; fiberG: boolean };
}
/** Everything the Body & food tab shows for one local date. */
export interface BodyDay {
  date: string;
  profile: BodyProfile | null;
  weight: { latest: { date: string; kg: number } | null; history: { date: string; kg: number }[] };
  /** null until height and a weight are known. */
  targets: DayTargets | null;
  bmi: { value: number; band: 'under' | 'healthy' | 'over' | 'obese' } | null;
  intake: { kcal: number; proteinG: number; fiberG: number; waterMl: number };
  /** The 7 days ending on `date`, oldest first (for small wins). */
  recent: { date: string; kcal: number; proteinG: number; waterMl: number; foodLogged: boolean }[];
  /** One glass, in ml. */
  glassMl: number;
  logs: FoodLog[];
  foods: Food[];
}

export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  position: number;
  /** A pending task planned for this step, if any (finishing either finishes both). */
  task: { id: string; dueAt: string | null } | null;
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
  | 'expense'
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
  /** Morning check-in: 1 rough · 2 okay · 3 great. */
  sleepRating: number | null;
  /** Breathing/meditation minutes, walk + exercise minutes, meals ticked off (Track cards). */
  meditationMinutes: number;
  activeMinutes: number;
  meals: number;
  /** Money spent that day. */
  spent: number;
  currency: string | null;
}

export interface DiaryDay {
  date: string;
  timeline: TimelineItem[];
  entries: DiaryEntry[];
  summary: DailySummary | null;
  stats: DayStats;
  photos: Photo[];
}

// ---------- money ----------
export type PaymentMethodId = 'cash' | 'card' | 'upi' | 'bank' | 'wallet' | 'other';

export interface ExpenseTag {
  id: string;
  name: string;
  color: string;
  emoji: string | null;
  archived: boolean;
  /** Number of expenses ever tagged with it. */
  usage: number;
  createdAt: string;
}

export interface Expense {
  id: string;
  amount: number;
  description: string;
  note: string | null;
  spentAt: string;
  spentDate: string;
  paymentMethod: PaymentMethodId | null;
  billId: string | null;
  tags: { id: string; name: string; color: string; emoji: string | null }[];
  createdAt: string;
}

export interface Budget {
  id: string;
  /** null = overall monthly budget. */
  tagId: string | null;
  monthlyLimit: number;
}

export interface Bill {
  id: string;
  name: string;
  amount: number;
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  nextDue: string;
  tagId: string | null;
  paymentMethod: PaymentMethodId | null;
  remindDaysBefore: number | null;
  active: boolean;
  /** Paid in the current period (an expense is linked to it since the previous due date). */
  lastPaidAt: string | null;
}

export interface MoneyTagStat {
  tagId: string | null;
  name: string;
  color: string;
  emoji: string | null;
  total: number;
  count: number;
  previousTotal: number;
  /** Same month-to-date window last month (equals previousTotal for past months). */
  previousToDate: number;
  budget: number | null;
}

export interface MoneySummary {
  month: string;
  currency: string | null;
  isCurrentMonth: boolean;
  total: number;
  count: number;
  /** Same month-to-date window last month, for a fair comparison. */
  previousToDate: number;
  previousTotal: number;
  dailyAverage: number;
  /** Straight-line estimate for the full month; null for past months. */
  projected: number | null;
  today: number;
  /** Tags can overlap (an expense may carry several), so these may add up to more than `total`. */
  byTag: MoneyTagStat[];
  byDay: { date: string; total: number }[];
  byPaymentMethod: { method: PaymentMethodId | 'unspecified'; total: number }[];
  months: { month: string; total: number }[];
  largest: Expense[];
  overallBudget: { id: string; limit: number; spent: number } | null;
  upcomingBills: Bill[];
  /** Bill payments logged in this month. */
  billsPaid: number;
  /** Active bills whose due date has already passed (only meaningful for the current month). */
  billsOverdue: number;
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
  /** Things you saved to try that fit this day (never scheduled automatically). */
  ideas: IdeaSuggestion[];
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
  money: {
    currency: string | null;
    today: number;
    month: number;
    monthBudget: number | null;
    /** Biggest tag this month. */
    topTag: { name: string; emoji: string | null; color: string; total: number } | null;
    nextBill: { id: string; name: string; amount: number; nextDue: string } | null;
  };
}

export interface SavedItem {
  id: string;
  url: string | null;
  title: string;
  note: string | null;
  tags: string[];
  /** instagram | youtube | facebook | pinterest | x | reddit | threads | web (null without a link). */
  site: string | null;
  thumbnailUrl: string | null;
  tryOn: string | null;
  tryAt: string | null;
  status: 'to_try' | 'planned' | 'tried';
  taskId: string | null;
  task: { id: string; dueAt: string | null; status: string } | null;
  doneAt: string | null;
  createdAt: string;
}
export interface LinkPreview {
  url: string;
  title: string | null;
  site: string | null;
  siteName: string | null;
  thumbnailUrl: string | null;
}
/** An idea suggested for a day (Plan My Day, Today, the assistant). */
export interface IdeaSuggestion {
  id: string;
  title: string;
  note: string | null;
  url: string | null;
  site: string | null;
  thumbnailUrl: string | null;
  tags: string[];
  tryOn: string | null;
  tryAt: string | null;
  reason: 'for_day' | 'someday';
}

// ---------- billing ----------
export interface BillingEntitlement {
  plan: import('./billing').BillingPlanId;
  status: 'active' | 'expired' | 'cancelled';
  periodStart: string | null;
  periodEnd: string | null;
  founding: boolean;
  /** Whether the paid period is currently in force (free is always active). */
  active: boolean;
}

export interface BillingMe {
  entitlement: BillingEntitlement;
  /** False when Razorpay keys are not configured on the server. */
  checkoutConfigured: boolean;
  /** Whether founding ₹99 pricing is still available to this user. */
  foundingAvailable: boolean;
}

export interface CheckoutSession {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: 'INR';
  plan: import('./billing').PaidPlanId;
  foundingFallback: boolean;
  name: string;
  description: string;
  prefill: { name: string; email: string | null };
}


export interface AiUsageEventItem {
  id: string;
  feature: import('./aiUsage').AiFeature;
  status: 'pending' | 'success' | 'failure' | 'blocked';
  createdAt: string;
}

export interface AiUsageSummary {
  plan: import('./billing').BillingPlanId;
  monthStart: string;
  resetAt: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostPaise: number;
  estimatedCostRupees: number;
  limits: { monthlyRequests: number; monthlyCostPaise: number };
  remainingRequests: number;
  remainingCostPaise: number;
  limitReached: boolean;
  /** Receipt scans this month. Each one also counts as an AI request. `left` allows for both limits. */
  scans: { used: number; limit: number; left: number };
  events: AiUsageEventItem[];
}
