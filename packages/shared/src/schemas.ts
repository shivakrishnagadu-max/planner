/**
 * Request/response contracts shared by the web app and the Azure Functions API.
 * Every write that reaches the API is validated against these schemas — including writes
 * proposed by the AI assistant.
 */
import { z } from 'zod';

// ---------- primitives ----------
export const Uuid = z.uuid();
export const IsoDateTime = z.iso.datetime({ offset: true });
export const IsoDate = z.iso.date(); // YYYY-MM-DD (a local calendar date in the user's zone)
export const HHmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24h HH:mm');
const trimmed = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();

/**
 * Like `.partial()`, but without defaults: in Zod 4 a partial schema still fills in `.default()`
 * values, so a PATCH carrying only `{ title }` would silently reset status, priority, tags, etc.
 */
function patchOf<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    let f = field as z.ZodType;
    while (f instanceof z.ZodDefault) f = f.unwrap() as z.ZodType;
    shape[key] = f.optional();
  }
  return z.object(shape) as unknown as ReturnType<z.ZodObject<T>['partial']>;
}

/** RFC 5545 RRULE body without DTSTART, e.g. "FREQ=WEEKLY;BYDAY=SU". */
export const RRuleString = z
  .string()
  .trim()
  .max(500)
  .regex(/^FREQ=(SECONDLY|MINUTELY|HOURLY|DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z]+=[A-Z0-9,+\-:]+)*$/, 'Invalid recurrence rule');

export const Priority = z.enum(['low', 'medium', 'high', 'urgent']);
export type Priority = z.infer<typeof Priority>;
export const PRIORITY_WEIGHT: Record<Priority, number> = { urgent: 4, high: 3, medium: 2, low: 1 };

export const ThemeId = z.enum(['dusk', 'dusk-dark', 'cars', 'goals', 'sports', 'colourful', 'balloons', 'techie']);
export type ThemeId = z.infer<typeof ThemeId>;

// ---------- preferences ----------
export const WIDGET_IDS = [
  'greeting',
  'quote',
  'priorities',
  'events',
  'reminders',
  'tasks',
  'water',
  'sleep',
  'medicines',
  'habits',
  'memories',
  'diary',
  'money',
  'quickActions',
] as const;
export const WidgetId = z.enum(WIDGET_IDS);
export type WidgetId = z.infer<typeof WidgetId>;
export const DashboardLayout = z
  .array(z.object({ id: WidgetId, visible: z.boolean() }))
  .max(WIDGET_IDS.length);
export type DashboardLayout = z.infer<typeof DashboardLayout>;

export const PreferencesInput = z.object({
  theme: ThemeId.optional(),
  dashboardLayout: DashboardLayout.optional(),
  waterGoalMl: z.number().int().min(250).max(10000).optional(),
  /** true = the water goal follows your weight (35 ml/kg); setting waterGoalMl turns it off. */
  waterGoalAuto: z.boolean().optional(),
  glassMl: z.number().int().min(100).max(1000).optional(),
  sleepGoalMinutes: z.number().int().min(180).max(840).optional(),
  dayStart: HHmm.optional(),
  dayEnd: HHmm.optional(),
  browserNotifications: z.boolean().optional(),
  inAppNotifications: z.boolean().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  trackWater: z.boolean().optional(),
});

/** Morning tap: how did you sleep? 1 rough · 2 okay · 3 great. null clears it. */
export const CheckinInput = z.object({ date: IsoDate, sleep: z.number().int().min(1).max(3).nullable() });
// ---------- track rituals ----------
export const MealId = z.enum(['breakfast', 'lunch', 'dinner']);
export type MealId = z.infer<typeof MealId>;
export const RitualWaterInput = z.object({ date: IsoDate, delta: z.union([z.literal(1), z.literal(-1)]) });
export const RitualMinutesInput = z.object({ date: IsoDate, kind: z.enum(['meditation', 'walk', 'exercise']), minutes: z.number().int().min(1).max(600) });
/** "move" = the most recent walk or workout. */
export const RitualUndoInput = z.object({ date: IsoDate, kind: z.enum(['meditation', 'walk', 'exercise', 'move']) });
/** Hours slept, set on the wake-up date. null clears. */
export const RitualSleepInput = z.object({ date: IsoDate, minutes: z.number().int().min(0).max(1440).nullable() });
/** Bedtime and wake-up for the night that ends on `date` (local HH:mm). Both null clears it. */
export const RitualSleepWindowInput = z.object({ date: IsoDate, bed: HHmm.nullable(), wake: HHmm.nullable() });
export const RitualMealInput = z.object({ date: IsoDate, meal: MealId, eaten: z.boolean() });
export const RitualSettingsInput = z.object({
  breakfastAt: HHmm.optional(),
  lunchAt: HHmm.optional(),
  dinnerAt: HHmm.optional(),
  moveGoalMinutes: z.number().int().min(5).max(300).optional(),
});

/** At most this many "must do today" tasks. */
export const MAX_MUST_DO = 3;
export type PreferencesInput = z.infer<typeof PreferencesInput>;

export const ProfileInput = z.object({
  displayName: trimmed(100).optional(),
  timezone: z
    .string()
    .max(64)
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'Unknown time zone')
    .optional(),
});

// ---------- calendar ----------
export const EventKind = z.enum(['event', 'meeting', 'appointment', 'birthday', 'anniversary']);
export const EventCategory = z.enum(['work', 'personal', 'family', 'health', 'social', 'travel', 'other']);
export type EventCategory = z.infer<typeof EventCategory>;

const CalendarEventBase = z.object({
  title: trimmed(200),
  description: optionalText(4000),
  location: optionalText(300),
  kind: EventKind.default('event'),
  category: EventCategory.default('personal'),
  startAt: IsoDateTime,
  endAt: IsoDateTime,
  allDay: z.boolean().default(false),
  rrule: RRuleString.optional().nullable(),
  photoIds: z.array(Uuid).max(20).optional(),
});
const endAfterStart = (v: { startAt?: string; endAt?: string }) =>
  !v.startAt || !v.endAt || new Date(v.endAt) >= new Date(v.startAt);
export const CalendarEventInput = CalendarEventBase.refine(endAfterStart, {
  message: 'End must be after start',
  path: ['endAt'],
});
export const CalendarEventPatch = patchOf(CalendarEventBase).refine(endAfterStart, {
  message: 'End must be after start',
  path: ['endAt'],
});
export type CalendarEventInput = z.infer<typeof CalendarEventInput>;

// ---------- tasks ----------
export const TaskStatus = z.enum(['pending', 'completed']);
export const TaskCategory = z.enum(['work', 'personal', 'home', 'health', 'errand', 'learning', 'other']);
const TaskBase = z.object({
  title: trimmed(200),
  description: optionalText(4000),
  priority: Priority.default('medium'),
  category: TaskCategory.default('personal'),
  dueAt: IsoDateTime.optional().nullable(),
  estimateMinutes: z.number().int().min(5).max(24 * 60).optional().nullable(),
  scheduledStart: IsoDateTime.optional().nullable(),
  isTopPriority: z.boolean().default(false),
  status: TaskStatus.default('pending'),
  /** "Remind me" at the due time (needs dueAt). The reminder belongs to the task. */
  remind: z.boolean().optional(),
});
export const TaskInput = TaskBase;
export const TaskPatch = patchOf(TaskBase);
export type TaskInput = z.infer<typeof TaskInput>;
/** The 2-minute version of a task or habit. */
export const ShrinkInput = z.object({ step: trimmed(120) });
export const TinyStepsInput = z.object({ title: trimmed(200) });

// ---------- reminders ----------
export const ReminderInput = z.object({
  title: trimmed(200),
  notes: optionalText(2000),
  /** First (or only) fire time. */
  startAt: IsoDateTime,
  rrule: RRuleString.optional().nullable(),
  priority: Priority.default('medium'),
  channels: z.array(z.enum(['in_app', 'browser'])).min(1).default(['in_app', 'browser']),
});
export const ReminderPatch = patchOf(ReminderInput).extend({
  status: z.enum(['active', 'completed', 'paused']).optional(),
});
export const SnoozeInput = z.object({ minutes: z.number().int().min(1).max(7 * 24 * 60) });
export type ReminderInput = z.infer<typeof ReminderInput>;

// ---------- health ----------
export const WaterInput = z.object({
  amountMl: z.number().int().min(10).max(5000),
  loggedAt: IsoDateTime.optional(),
});
export const SleepInput = z
  .object({
    bedtime: IsoDateTime,
    wakeTime: IsoDateTime,
    quality: z.number().int().min(1).max(5).optional().nullable(),
    notes: optionalText(1000),
  })
  .refine((v) => new Date(v.wakeTime) > new Date(v.bedtime), {
    message: 'Wake-up time must be after bedtime',
    path: ['wakeTime'],
  })
  .refine((v) => new Date(v.wakeTime).getTime() - new Date(v.bedtime).getTime() <= 20 * 3600_000, {
    message: 'Sleep longer than 20 hours looks like a mistake',
    path: ['wakeTime'],
  });
export type SleepInput = z.infer<typeof SleepInput>;

export const MedicineInput = z.object({
  name: trimmed(120),
  dosage: optionalText(120),
  frequency: z.enum(['daily', 'weekly', 'as_needed']).default('daily'),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional().nullable(),
  times: z.array(HHmm).max(8).default([]),
  startDate: IsoDate,
  endDate: IsoDate.optional().nullable(),
  remind: z.boolean().default(true),
  notes: optionalText(1000),
});
export const MedicinePatch = patchOf(MedicineInput).extend({ active: z.boolean().optional() });
export const MedicineLogInput = z.object({
  status: z.enum(['taken', 'skipped']),
  scheduledFor: IsoDateTime.optional().nullable(),
  loggedAt: IsoDateTime.optional(),
});

export const MoodInput = z.object({
  mood: z.number().int().min(1).max(5),
  note: optionalText(500),
  loggedAt: IsoDateTime.optional(),
});

// ---------- habits ----------
export const HabitFrequency = z.enum(['daily', 'weekly', 'custom']);
export const HabitInput = z.object({
  name: trimmed(120),
  icon: z.string().max(40).optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
  frequency: HabitFrequency.default('daily'),
  /** For weekly: times per week. */
  targetPerWeek: z.number().int().min(1).max(7).optional().nullable(),
  /** For custom: 0 = Sunday … 6 = Saturday. */
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional().nullable(),
  /** Habit stacking: "after a routine" (anchorRoutine), "at a time" (cueTime), or "anytime" (neither). */
  cueType: z.enum(['routine', 'time', 'anytime']).default('routine'),
  anchorRoutine: trimmed(80).optional().nullable(),
  cueTime: HHmm.optional().nullable(),
  dayPeriod: z.enum(['morning', 'day', 'evening']).optional().nullable(),
});
export type HabitInput = z.infer<typeof HabitInput>;
export const HabitPatch = patchOf(HabitInput).extend({ archived: z.boolean().optional() });
export const HabitLogInput = z.object({ date: IsoDate, done: z.boolean() });

// ---------- goals ----------
export const GoalInput = z.object({
  title: trimmed(200),
  description: optionalText(4000),
  category: z.enum(['personal', 'health', 'career', 'family', 'finance', 'learning', 'travel', 'other']).default('personal'),
  targetDate: IsoDate.optional().nullable(),
  status: z.enum(['active', 'achieved', 'paused']).default('active'),
  /** A note from "future me", opened when the goal is achieved. */
  futureNote: optionalText(1000),
});
export const GoalPatch = patchOf(GoalInput);
export const MilestoneInput = z.object({
  title: trimmed(200),
  dueDate: IsoDate.optional().nullable(),
  done: z.boolean().default(false),
});
/** Plan a goal step as a task: due today, or someday (no date). */
export const StepTaskInput = z.object({ when: z.enum(['today', 'someday']) });
export const MilestonePatch = patchOf(MilestoneInput);

// ---------- focus zone ----------
export const FOCUS_TECHNIQUES = ['pomodoro', 'candle', 'hourglass', 'plant', 'sunset'] as const;
/** A finished (or ended-early) focus session. Saved once, when it ends. */
export const FocusSessionInput = z.object({
  taskId: Uuid.optional().nullable(),
  technique: z.enum(FOCUS_TECHNIQUES),
  plannedMinutes: z.number().int().min(1).max(600),
  focusedMinutes: z.number().int().min(0).max(600),
  completed: z.boolean(),
  startedAt: IsoDateTime,
});

// ---------- body & food ----------
export const BodyProfileInput = z.object({
  heightCm: z.number().min(50).max(250).nullable(),
  sex: z.enum(['female', 'male']).nullable(),
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  activity: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']).default('light'),
  goal: z.enum(['lose', 'maintain', 'gain']).default('maintain'),
  /** Your own targets; null = use the suggested one. */
  caloriesTarget: z.number().int().min(800).max(6000).nullable(),
  proteinTargetG: z.number().int().min(10).max(400).nullable(),
  fiberTargetG: z.number().int().min(5).max(120).nullable(),
  showBmi: z.boolean().default(true),
  /** Optional: the weight you're aiming for (or want to stay around). */
  targetWeightKg: z.number().min(20).max(300).nullable().default(null),
});
export const BodyProfilePatch = patchOf(BodyProfileInput);
export const WeightInput = z.object({ date: IsoDate, weightKg: z.number().min(2).max(500) });
export const FoodInput = z.object({
  name: trimmed(80),
  portion: optionalText(60),
  emoji: z.string().trim().max(16).optional().nullable(),
  kcal: z.number().int().min(0).max(5000),
  proteinG: z.number().min(0).max(500).default(0),
  fiberG: z.number().min(0).max(200).default(0),
  /** Where the numbers came from: empty = you; "INDB …"/"USDA FDC …" (starter list); "AI estimate". */
  source: optionalText(120),
});
export const FoodPatch = patchOf(FoodInput.extend({ archived: z.boolean() }));
/** "Describe it": free text like "2 rotis, a bowl of dal and curd". */
export const FoodEstimateInput = z.object({ text: trimmed(300) });
/** Log several foods to one meal at once (what "Describe it" produced, after you've checked it). */
export const FoodLogBatchInput = z.object({
  date: IsoDate,
  meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  items: z
    .array(
      z
        .object({ servings: z.number().min(0.25).max(20).default(1), foodId: Uuid.optional(), food: FoodInput.optional() })
        .refine((v) => Boolean(v.foodId) !== Boolean(v.food), { message: 'Each item needs a saved food or a new one' }),
    )
    .min(1)
    .max(20),
  save: z.boolean().default(true),
});
/** Log a saved food (foodId), or a new one (food), which is also saved to your foods unless save is false. */
export const FoodLogInput = z
  .object({
    date: IsoDate,
    meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    servings: z.number().min(0.25).max(20).default(1),
    foodId: Uuid.optional(),
    food: FoodInput.optional(),
    save: z.boolean().default(true),
  })
  .refine((v) => Boolean(v.foodId) !== Boolean(v.food), { message: 'Pick one of your foods, or describe a new one' });
export const FoodLogPatch = z.object({ servings: z.number().min(0.25).max(20).optional(), meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional() });

// ---------- photos ----------
export const PhotoCategory = z.enum([
  'family',
  'baby',
  'birthdays',
  'travel',
  'achievements',
  'special',
  'milestones',
  'other',
]);
export const PhotoMetaInput = z.object({
  caption: optionalText(500),
  takenOn: IsoDate,
  category: PhotoCategory.default('other'),
  pinned: z.boolean().default(false),
  eventId: Uuid.optional().nullable(),
});
export const PhotoPatch = patchOf(PhotoMetaInput);
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'] as const;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
/** Photos per journal day. */
export const MAX_PHOTOS_PER_DAY = 3;

// ---------- diary ----------
export const DiaryEntryKind = z.enum(['journal', 'gratitude', 'voice_note', 'note']);
export const DiaryEntryInput = z.object({
  entryDate: IsoDate,
  kind: DiaryEntryKind.default('journal'),
  content: trimmed(10000),
  /** Optional time of day the entry refers to. */
  occurredAt: IsoDateTime.optional().nullable(),
});
export const DiaryEntryPatch = patchOf(DiaryEntryInput);
export const TimelineCorrectionInput = z.object({
  date: IsoDate,
  sourceType: z.string().min(1).max(40),
  sourceId: Uuid,
  hidden: z.boolean().optional(),
  labelOverride: optionalText(300),
});

// ---------- money ----------
export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code');
/** Positive, at most 2 decimal places, below one trillion. */
export const Money = z
  .number()
  .positive('Amount must be more than 0')
  .max(999_999_999_999.99)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'At most 2 decimal places');
export const PaymentMethod = z.enum(['cash', 'card', 'upi', 'bank', 'wallet', 'other']);
export type PaymentMethod = z.infer<typeof PaymentMethod>;
export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #22c55e');

export const ExpenseTagInput = z.object({
  name: trimmed(40),
  color: HexColor.default('#6366f1'),
  emoji: z.string().trim().max(16).optional().nullable(),
});
export const ExpenseTagPatch = patchOf(ExpenseTagInput).extend({ archived: z.boolean().optional() });

export const ExpenseInput = z.object({
  amount: Money,
  description: trimmed(200),
  note: optionalText(1000),
  spentAt: IsoDateTime,
  paymentMethod: PaymentMethod.optional().nullable(),
  tagIds: z.array(Uuid).max(10).default([]),
});
export type ExpenseInput = z.infer<typeof ExpenseInput>;
export const ExpensePatch = patchOf(ExpenseInput);

export const BudgetInput = z.object({ tagId: Uuid.nullable().default(null), monthlyLimit: Money });

export const BillFrequency = z.enum(['weekly', 'monthly', 'quarterly', 'yearly']);
export const BillInput = z.object({
  name: trimmed(120),
  amount: Money,
  frequency: BillFrequency.default('monthly'),
  nextDue: IsoDate,
  tagId: Uuid.optional().nullable(),
  paymentMethod: PaymentMethod.optional().nullable(),
  remindDaysBefore: z.number().int().min(0).max(14).optional().nullable(),
  active: z.boolean().default(true),
});
export const BillPatch = patchOf(BillInput);
export const BillPayInput = z.object({
  /** Defaults to the bill amount (bills like electricity vary). */
  amount: Money.optional(),
  paidAt: IsoDateTime.optional(),
});

/** "2026-12" */
export const YearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

// ---------- assistant ----------
export const AssistantCommandInput = z.object({
  /** About two minutes of speech. */
  text: z.string().trim().min(1).max(2000),
  /** Client-side "now", used only as a hint; the server clock is authoritative. */
  clientNow: IsoDateTime.optional(),
});
export const PlanDayInput = z.object({ date: IsoDate });
export const PlanDayApplyInput = z.object({
  date: IsoDate,
  items: z
    .array(z.object({ taskId: Uuid, start: IsoDateTime, end: IsoDateTime }))
    .min(1)
    .max(50),
});

// ---------- common ----------
export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
export interface ApiOk<T> {
  data: T;
  meta?: { page?: number; pageSize?: number; total?: number };
}

// ---------- saved to try ----------
const HttpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https?:\/\//i.test(v) && URL.canParse(v), 'Use a link that starts with http:// or https://');
const IdeaTag = z.string().trim().min(1).max(30);
export const SavedItemInput = z
  .object({
    url: HttpUrl.optional().nullable(),
    /** Filled from the link's preview when left empty. */
    title: optionalText(200),
    /** Your own words: "try this on Monday evening". */
    note: optionalText(2000),
    tags: z.array(IdeaTag).max(10).default([]),
    /** When to try it; read from the note when not given. */
    tryOn: IsoDate.optional().nullable(),
    tryAt: HHmm.optional().nullable(),
  })
  .refine((v) => v.url || v.title || v.note, { message: 'Add a link, a title or a note' });
export const SavedItemPatch = z.object({
  url: HttpUrl.optional().nullable(),
  title: optionalText(200),
  note: optionalText(2000),
  tags: z.array(IdeaTag).max(10).optional(),
  tryOn: IsoDate.optional().nullable(),
  tryAt: HHmm.optional().nullable(),
  status: z.enum(['to_try', 'planned', 'tried']).optional(),
});
/** Turn an idea into a task: on its try-on day (or the day given), else today. */
export const SavedTaskInput = z.object({ date: IsoDate.optional(), time: HHmm.optional().nullable() });
export const LinkPreviewInput = z.object({ url: HttpUrl });

// ---------- billing (Razorpay) ----------
export const BillingPlan = z.enum(['free', 'founding', 'base', 'ai_premium']);
export const PaidPlan = z.enum(['founding', 'base', 'ai_premium']);
export const CheckoutInput = z.object({ plan: PaidPlan });
export type CheckoutInput = z.infer<typeof CheckoutInput>;
export const VerifyPaymentInput = z.object({
  razorpayOrderId: trimmed(100),
  razorpayPaymentId: trimmed(100),
  razorpaySignature: trimmed(200),
});
export type VerifyPaymentInput = z.infer<typeof VerifyPaymentInput>;
