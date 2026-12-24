/**
 * Body & food: suggested daily targets from height, weight, age, sex, activity and goal.
 * These are general estimates for healthy adults, not medical advice, so every target can be
 * overridden in the app.
 *
 * - Calories: Mifflin–St Jeor resting energy × an activity factor, then −500 to lose (never below
 *   1,200) or +300 to gain.
 * - Protein: 0.8–1.4 g per kg of body weight, rising with activity; +0.2 g/kg when losing or gaining.
 * - Fibre: 14 g per 1,000 kcal (the US Dietary Guidelines rule of thumb).
 * - Water: about 35 ml per kg, rounded to whole glasses.
 */
export type Sex = 'female' | 'male';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type BodyGoal = 'lose' | 'maintain' | 'gain';

export const ACTIVITY_LEVELS: { value: ActivityLevel; label: string; hint: string; factor: number; proteinPerKg: number }[] = [
  { value: 'sedentary', label: 'Mostly sitting', hint: 'Desk job, little exercise', factor: 1.2, proteinPerKg: 0.8 },
  { value: 'light', label: 'Lightly active', hint: 'Walks, exercise 1–3 days a week', factor: 1.375, proteinPerKg: 0.9 },
  { value: 'moderate', label: 'Moderately active', hint: 'Exercise 3–5 days a week', factor: 1.55, proteinPerKg: 1.0 },
  { value: 'active', label: 'Very active', hint: 'Hard exercise 6–7 days a week', factor: 1.725, proteinPerKg: 1.2 },
  { value: 'very_active', label: 'Athlete', hint: 'Training twice a day, or physical work', factor: 1.9, proteinPerKg: 1.4 },
];

export const BODY_GOALS: { value: BodyGoal; label: string; kcal: number }[] = [
  { value: 'lose', label: 'Lose a little', kcal: -500 },
  { value: 'maintain', label: 'Stay where I am', kcal: 0 },
  { value: 'gain', label: 'Gain a little', kcal: 300 },
];

export interface TargetInputs {
  heightCm: number;
  weightKg: number;
  /** Whole years; null = unknown (30 is assumed). */
  age: number | null;
  /** null = prefer not to say (the average of the two formulas is used). */
  sex: Sex | null;
  activity: ActivityLevel;
  goal: BodyGoal;
}

export interface SuggestedTargets {
  calories: number;
  proteinG: number;
  fiberG: number;
  waterMl: number;
  /** Resting energy (kcal/day) and daily energy use before the goal adjustment. */
  bmr: number;
  tdee: number;
}

const round = (n: number, to: number) => Math.round(n / to) * to;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Mifflin–St Jeor resting energy, kcal/day. */
export function restingEnergy(i: Pick<TargetInputs, 'heightCm' | 'weightKg' | 'age' | 'sex'>): number {
  const sexTerm = i.sex === 'male' ? 5 : i.sex === 'female' ? -161 : -78;
  return 10 * i.weightKg + 6.25 * i.heightCm - 5 * (i.age ?? 30) + sexTerm;
}

export function suggestTargets(i: TargetInputs): SuggestedTargets {
  const level = ACTIVITY_LEVELS.find((a) => a.value === i.activity) ?? ACTIVITY_LEVELS[1]!;
  const bmr = restingEnergy(i);
  const tdee = bmr * level.factor;
  const adjust = BODY_GOALS.find((g) => g.value === i.goal)?.kcal ?? 0;
  const calories = round(Math.max(1200, tdee + adjust), 50);
  const proteinPerKg = level.proteinPerKg + (i.goal === 'maintain' ? 0 : 0.2);
  return {
    calories,
    proteinG: round(i.weightKg * proteinPerKg, 5),
    fiberG: clamp(Math.round((calories / 1000) * 14), 20, 45),
    waterMl: suggestWaterMl(i.weightKg),
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
  };
}

/** About 35 ml of water per kg of body weight, rounded to 250 ml, between 1.5 and 4 litres. */
export function suggestWaterMl(weightKg: number): number {
  return clamp(round(weightKg * 35, 250), 1500, 4000);
}

/** Glasses needed to reach a daily water goal with a given glass size (always at least 1). */
export function glassesFor(goalMl: number, glassMl: number): number {
  return Math.max(1, Math.ceil(goalMl / Math.max(50, glassMl)));
}

/** The weights for BMI 18.5–24.9 at a height, to the nearest 0.5 kg. */
export function healthyWeightRange(heightCm: number): {
  low: number;
  high: number;
} {
  const m2 = (heightCm / 100) ** 2;
  const half = (n: number) => Math.round(n * 2) / 2;
  return { low: half(18.5 * m2), high: half(24.9 * m2) };
}

export type BmiBand = 'under' | 'healthy' | 'over' | 'obese';
export const BMI_BAND_LABEL: Record<BmiBand, string> = {
  under: 'below the usual range',
  healthy: 'in the usual range',
  over: 'above the usual range',
  obese: 'well above the usual range',
};

/** BMI (kg/m²) to one decimal, with the WHO adult band. A rough measure: it can't tell muscle from fat. */
export function bmiOf(heightCm: number, weightKg: number): { value: number; band: BmiBand } {
  const m = heightCm / 100;
  const value = Math.round((weightKg / (m * m)) * 10) / 10;
  const band: BmiBand = value < 18.5 ? 'under' : value < 25 ? 'healthy' : value < 30 ? 'over' : 'obese';
  return { value, band };
}

export const MEALS_OF_DAY = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealOfDay = (typeof MEALS_OF_DAY)[number];
export const MEAL_LABEL: Record<MealOfDay, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snacks',
};

// ---------------------------------------------------------------- progress and small wins
export interface WeightProgress {
  /** Weight at the start of the window (the earliest weigh-in in it). */
  start: { date: string; kg: number };
  current: { date: string; kg: number };
  target: number;
  /** 0..1 of the way from start to target (1 once reached). */
  done: number;
  /** kg still to go (0 once reached). */
  leftKg: number;
  reached: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Progress towards a target weight, or null without a target, weigh-ins or a direction. */
export function weightProgress(goal: BodyGoal, targetKg: number | null, weights: { date: string; kg: number }[]): WeightProgress | null {
  if (!targetKg || goal === 'maintain' || !weights.length) return null;
  const start = weights[0]!;
  const current = weights.at(-1)!;
  const down = goal === 'lose';
  const reached = down ? current.kg <= targetKg : current.kg >= targetKg;
  const total = Math.abs(start.kg - targetKg);
  const moved = down ? start.kg - current.kg : current.kg - start.kg;
  const done = reached ? 1 : total > 0 ? Math.max(0, Math.min(1, moved / total)) : 0;
  return {
    start,
    current,
    target: targetKg,
    done,
    leftKg: reached ? 0 : r1(Math.abs(current.kg - targetKg)),
    reached,
  };
}

export interface DaySummary {
  date: string;
  kcal: number;
  proteinG: number;
  waterMl: number;
  /** Any food logged that day. */
  foodLogged: boolean;
}

export interface WinsInput {
  today: string;
  goal: BodyGoal;
  targetWeightKg: number | null;
  heightCm: number | null;
  /** Ascending weigh-ins (up to ~6 months). */
  weights: { date: string; kg: number }[];
  /** The last 7 days, ending today. */
  days: DaySummary[];
  targets: { calories: number; proteinG: number; waterMl: number } | null;
}

export interface Win {
  id: string;
  emoji: string;
  text: string;
  /** win = something you did; nudge = a gentle suggestion; info = how to get started. */
  tone: 'win' | 'nudge' | 'info';
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const kg = (n: number) => `${r1(n)} kg`;

/**
 * Small wins and gentle nudges, worked out only from what was logged. Encouraging, never shaming:
 * at most one nudge, and wins come first. Returns up to `max` messages.
 */
export function smallWins(i: WinsInput, max = 4): Win[] {
  const wins: Win[] = [];
  const nudges: Win[] = [];
  const w = i.weights;
  const current = w.at(-1);

  if (current) {
    const p = weightProgress(i.goal, i.targetWeightKg, w);
    if (p) {
      const moved = Math.abs(p.current.kg - p.start.kg);
      if (p.reached)
        wins.push({
          id: 'target',
          emoji: '🎉',
          text: `You reached your target of ${kg(p.target)}. Now it's about keeping it: switch the goal to "Stay where I am" when you're ready.`,
          tone: 'win',
        });
      else if (p.done >= 0.5)
        wins.push({
          id: 'half',
          emoji: '⛰️',
          text: `Past halfway: ${kg(moved)} ${i.goal === 'lose' ? 'down' : 'up'}, ${kg(p.leftKg)} to go.`,
          tone: 'win',
        });
      else if (moved >= 0.5 && (i.goal === 'lose' ? p.current.kg < p.start.kg : p.current.kg > p.start.kg))
        wins.push({
          id: 'moved',
          emoji: i.goal === 'lose' ? '📉' : '📈',
          text: `${kg(moved)} ${i.goal === 'lose' ? 'down' : 'up'} since ${new Date(`${p.start.date}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}. ${kg(p.leftKg)} to your target.`,
          tone: 'win',
        });
    }

    // Pace over the last 30 days (needs two weigh-ins at least two weeks apart).
    const month = w.filter((x) => daysBetween(x.date, i.today) <= 30);
    if (month.length >= 2 && daysBetween(month[0]!.date, month.at(-1)!.date) >= 14) {
      const change = month.at(-1)!.kg - month[0]!.kg;
      const perWeek = change / (daysBetween(month[0]!.date, month.at(-1)!.date) / 7);
      if (i.goal === 'lose' && perWeek < -1)
        nudges.push({
          id: 'pace',
          emoji: '🐢',
          text: "You're losing more than 1 kg a week. Slower is easier to keep, so make sure you're eating enough.",
          tone: 'nudge',
        });
      else if (i.goal === 'lose' && change >= 1)
        nudges.push({
          id: 'pace',
          emoji: '🌱',
          text: `Up ${kg(change)} this month. That happens; one steady week turns it around.`,
          tone: 'nudge',
        });
      else if (i.goal === 'gain' && change <= -1)
        nudges.push({
          id: 'pace',
          emoji: '🌱',
          text: `Down ${kg(-change)} this month. An extra snack a day helps.`,
          tone: 'nudge',
        });
    }

    if (i.goal === 'maintain') {
      const around = i.targetWeightKg ?? month[0]?.kg ?? current.kg;
      if (month.length >= 2 && month.every((x) => Math.abs(x.kg - around) <= 1)) {
        const weeks = Math.max(1, Math.floor(daysBetween(month[0]!.date, i.today) / 7));
        wins.push({
          id: 'steady',
          emoji: '⚖️',
          text: `Steady: within 1 kg of ${kg(around)} for ${weeks} week${weeks === 1 ? '' : 's'}.`,
          tone: 'win',
        });
      } else if (Math.abs(current.kg - around) > 1) {
        nudges.push({
          id: 'drift',
          emoji: '🧭',
          text: `${current.kg > around ? 'A little above' : 'A little below'} ${kg(around)} (${current.kg > around ? '+' : '−'}${kg(Math.abs(current.kg - around))}). A few steady days bring it back.`,
          tone: 'nudge',
        });
      }
    }

    if (i.heightCm && w.length >= 2) {
      const before = bmiOf(i.heightCm, w[0]!.kg).band;
      const now = bmiOf(i.heightCm, current.kg).band;
      if (before !== 'healthy' && now === 'healthy')
        wins.push({
          id: 'bmi',
          emoji: '💚',
          text: 'Your BMI is back in the usual range.',
          tone: 'win',
        });
    }

    const weekIns = w.filter((x) => daysBetween(x.date, i.today) < 7).length;
    const since = daysBetween(current.date, i.today);
    if (weekIns >= 3)
      wins.push({
        id: 'weighins',
        emoji: '🗓️',
        text: `${weekIns} weigh-ins this week. Great habit.`,
        tone: 'win',
      });
    else if (since >= 8)
      nudges.push({
        id: 'weighin',
        emoji: '⏱️',
        text: `No weigh-in for ${since} days. Once a week, same time and same scale, is enough.`,
        tone: 'nudge',
      });
  }

  if (i.targets) {
    const t = i.targets;
    const past = i.days.filter((d) => d.date < i.today || d.foodLogged);
    const protein = past.filter((d) => d.proteinG >= t.proteinG * 0.9).length;
    const water = i.days.filter((d) => d.waterMl >= t.waterMl).length;
    const logged = i.days.filter((d) => d.foodLogged).length;
    const onCal = past.filter((d) => d.foodLogged && Math.abs(d.kcal - t.calories) <= t.calories * 0.1).length;
    if (protein >= 3)
      wins.push({
        id: 'protein',
        emoji: '💪',
        text: `Protein target hit on ${protein} of the last 7 days.`,
        tone: 'win',
      });
    if (water >= 3)
      wins.push({
        id: 'water',
        emoji: '💧',
        text: `Water goal reached on ${water} days this week.`,
        tone: 'win',
      });
    if (onCal >= 3)
      wins.push({
        id: 'calories',
        emoji: '🎯',
        text: `Calories close to your target on ${onCal} days this week.`,
        tone: 'win',
      });
    if (logged >= 5)
      wins.push({
        id: 'logging',
        emoji: '🍽️',
        text: `Food logged on ${logged} of 7 days. The more you log, the clearer the picture.`,
        tone: 'win',
      });
  }

  const out = [...wins.slice(0, nudges.length ? max - 1 : max), ...nudges.slice(0, 1)];
  if (!out.length) {
    const recent = w.some((x) => daysBetween(x.date, i.today) < 7) || i.days.some((d) => d.foodLogged);
    out.push(
      recent
        ? { id: 'going', emoji: '🌱', text: 'Good start this week. Keep logging meals and your weight, and the wins show up here.', tone: 'info' }
        : { id: 'start', emoji: '✨', text: "Every log is a small win. Start with today's weight or one meal.", tone: 'info' },
    );
  }
  return out;
}
