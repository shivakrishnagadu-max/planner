import { describe, expect, it } from 'vitest';
import { FoodLogInput } from './schemas';
import { bmiOf, glassesFor, healthyWeightRange, restingEnergy, smallWins, suggestTargets, suggestWaterMl, weightProgress, type DaySummary } from './body';

describe('body targets', () => {
  it('uses Mifflin–St Jeor for resting energy', () => {
    // 10×70 + 6.25×175 − 5×30 + 5 = 1648.75
    expect(restingEnergy({ heightCm: 175, weightKg: 70, age: 30, sex: 'male' })).toBeCloseTo(1648.75);
    // 10×55 + 6.25×160 − 5×25 − 161 = 1264
    expect(restingEnergy({ heightCm: 160, weightKg: 55, age: 25, sex: 'female' })).toBeCloseTo(1264);
    // Prefer not to say: halfway between the two (−78); unknown age assumes 30.
    expect(restingEnergy({ heightCm: 170, weightKg: 65, age: null, sex: null })).toBeCloseTo(650 + 1062.5 - 150 - 78);
  });

  it('suggests calories, protein, fibre and water for a moderately active adult', () => {
    expect(suggestTargets({ heightCm: 175, weightKg: 70, age: 30, sex: 'male', activity: 'moderate', goal: 'maintain' })).toEqual({
      calories: 2550, // 1648.75 × 1.55 = 2555.6 → nearest 50
      proteinG: 70, // 1.0 g/kg
      fiberG: 36, // 14 g per 1,000 kcal
      waterMl: 2500, // 35 ml/kg = 2450 → whole glasses
      bmr: 1649,
      tdee: 2556,
    });
  });

  it('never suggests fewer than 1,200 kcal, and adds protein when losing weight', () => {
    const t = suggestTargets({ heightCm: 160, weightKg: 55, age: 25, sex: 'female', activity: 'sedentary', goal: 'lose' });
    expect(t.calories).toBe(1200); // 1516.8 − 500 would be too low
    expect(t.proteinG).toBe(55); // (0.8 + 0.2) g/kg
    expect(t.fiberG).toBe(20); // floor
    expect(t.waterMl).toBe(2000);
  });

  it('adds 300 kcal to gain', () => {
    const keep = suggestTargets({ heightCm: 180, weightKg: 75, age: 28, sex: 'male', activity: 'light', goal: 'maintain' });
    const gain = suggestTargets({ heightCm: 180, weightKg: 75, age: 28, sex: 'male', activity: 'light', goal: 'gain' });
    expect(gain.calories - keep.calories).toBe(300);
  });

  it('works out BMI and its band', () => {
    expect(bmiOf(175, 70)).toEqual({ value: 22.9, band: 'healthy' });
    expect(bmiOf(160, 81)).toEqual({ value: 31.6, band: 'obese' }); // 81 / 1.6² = 31.64
    expect(bmiOf(170, 50).band).toBe('under');
  });
});

describe('food log input', () => {
  it('takes either a saved food or a new one, not both or neither', () => {
    const base = { date: '2027-01-04', meal: 'lunch' as const };
    expect(FoodLogInput.safeParse({ ...base, foodId: '7f1c2c1e-1111-4a4a-8b8b-123456789abc' }).success).toBe(true);
    expect(FoodLogInput.safeParse({ ...base, food: { name: 'Dal', kcal: 180, proteinG: 9, fiberG: 4 } }).success).toBe(true);
    expect(FoodLogInput.safeParse(base).success).toBe(false);
    expect(FoodLogInput.safeParse({ ...base, foodId: '7f1c2c1e-1111-4a4a-8b8b-123456789abc', food: { name: 'Dal', kcal: 180 } }).success).toBe(false);
  });
});

describe('water, healthy range and progress', () => {
  it('suggests about 35 ml per kg and counts glasses for any glass size', () => {
    expect(suggestWaterMl(78)).toBe(2750);
    expect(suggestWaterMl(30)).toBe(1500); // floor
    expect(suggestWaterMl(150)).toBe(4000); // ceiling
    expect(glassesFor(2750, 250)).toBe(11);
    expect(glassesFor(2750, 300)).toBe(10); // 9.17 → 10: the last glass tops it up
    expect(glassesFor(2000, 500)).toBe(4);
  });

  it('gives the BMI 18.5–24.9 weights for a height', () => {
    expect(healthyWeightRange(165)).toEqual({ low: 50.5, high: 68 });
  });

  it('tracks the way from the first weigh-in to the target', () => {
    const w = [
      { date: '2026-11-01', kg: 84 },
      { date: '2026-12-01', kg: 80 },
      { date: '2026-12-20', kg: 78 },
    ];
    const p = weightProgress('lose', 72, w)!;
    expect(p.done).toBeCloseTo(0.5);
    expect(p.leftKg).toBe(6);
    expect(p.reached).toBe(false);
    expect(weightProgress('lose', 79, w)!.reached).toBe(true);
    expect(weightProgress('maintain', 72, w)).toBeNull();
    expect(weightProgress('lose', null, w)).toBeNull();
  });
});

describe('small wins', () => {
  const days = (over: Partial<DaySummary> = {}): DaySummary[] =>
    Array.from({ length: 7 }, (_, k) => ({
      date: `2026-12-${String(17 + k).padStart(2, '0')}`,
      kcal: 1800,
      proteinG: 70,
      waterMl: 2800,
      foodLogged: true,
      ...over,
    }));
  const targets = { calories: 1800, proteinG: 70, waterMl: 2750 };

  it('celebrates progress and habits from the data, wins first', () => {
    const wins = smallWins({
      today: '2026-12-23',
      goal: 'lose',
      targetWeightKg: 72,
      heightCm: 165,
      weights: [
        { date: '2026-11-01', kg: 84 },
        { date: '2026-12-20', kg: 78 },
      ],
      days: days(),
      targets,
    });
    expect(wins[0]!.id).toBe('half');
    expect(wins.map((w) => w.id)).toEqual(expect.arrayContaining(['protein', 'water']));
    expect(wins.length).toBeLessThanOrEqual(4);
    expect(wins.every((w) => w.tone === 'win')).toBe(true);
  });

  it('nudges gently, at most once, and has a starter message when nothing is logged', () => {
    const wins = smallWins({
      today: '2026-12-23',
      goal: 'maintain',
      targetWeightKg: 70,
      heightCm: 170,
      weights: [{ date: '2026-12-01', kg: 72.5 }],
      days: days({ foodLogged: false, kcal: 0, proteinG: 0, waterMl: 0 }),
      targets,
    });
    expect(wins.filter((w) => w.tone === 'nudge')).toHaveLength(1);
    expect(
      smallWins({
        today: '2026-12-23',
        goal: 'maintain',
        targetWeightKg: null,
        heightCm: null,
        weights: [],
        days: [],
        targets: null,
      })[0]!.id,
    ).toBe('start');
  });

  it('notices a steady weight when maintaining', () => {
    const wins = smallWins({
      today: '2026-12-23',
      goal: 'maintain',
      targetWeightKg: 70,
      heightCm: 170,
      weights: [
        { date: '2026-12-01', kg: 70.4 },
        { date: '2026-12-15', kg: 69.8 },
        { date: '2026-12-22', kg: 70.2 },
      ],
      days: [],
      targets: null,
    });
    expect(wins[0]!.id).toBe('steady');
  });
});
