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
    waterMl: clamp(round(i.weightKg * 35, 250), 1500, 4000),
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
  };
}

export type BmiBand = 'under' | 'healthy' | 'over' | 'obese';
export const BMI_BAND_LABEL: Record<BmiBand, string> = { under: 'below the usual range', healthy: 'in the usual range', over: 'above the usual range', obese: 'well above the usual range' };

/** BMI (kg/m²) to one decimal, with the WHO adult band. A rough measure: it can't tell muscle from fat. */
export function bmiOf(heightCm: number, weightKg: number): { value: number; band: BmiBand } {
  const m = heightCm / 100;
  const value = Math.round((weightKg / (m * m)) * 10) / 10;
  const band: BmiBand = value < 18.5 ? 'under' : value < 25 ? 'healthy' : value < 30 ? 'over' : 'obese';
  return { value, band };
}

export const MEALS_OF_DAY = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealOfDay = (typeof MEALS_OF_DAY)[number];
export const MEAL_LABEL: Record<MealOfDay, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
