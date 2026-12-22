import { describe, expect, it } from 'vitest';
import { FoodLogInput } from './schemas';
import { bmiOf, restingEnergy, suggestTargets } from './body';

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
