import { describe, expect, it } from 'vitest';
import { STARTER_FOODS } from './starterFoods';
import { matchFood, parseItem, servingsFor, splitFoods } from './foodText';

describe('starter foods', () => {
  it('every food is sourced, unique and sane', () => {
    expect(STARTER_FOODS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(STARTER_FOODS.map((f) => f.id)).size).toBe(STARTER_FOODS.length);
    for (const f of STARTER_FOODS) {
      expect(f.source, f.name).toMatch(/^(INDB 2024 · |USDA FDC \d+)/);
      expect(f.kcal, f.name).toBeGreaterThan(0);
      expect(f.kcal, f.name).toBeLessThan(1500);
      expect(f.proteinG, f.name).toBeGreaterThanOrEqual(0);
      expect(f.fiberG, f.name).toBeGreaterThanOrEqual(0);
      // Protein and fibre can't supply more energy than the food has (4 kcal/g protein, ~2 kcal/g fibre).
      expect(f.proteinG * 4 + f.fiberG * 2, f.name).toBeLessThanOrEqual(f.kcal * 1.05);
      expect(f.portion.length, f.name).toBeGreaterThan(0);
    }
  });

  it('describes a typical meal with no AI', () => {
    const items = splitFoods('2 rotis, a bowl of dal and curd').map(parseItem);
    const found = items.map((i) => {
      const f = matchFood(i.name, STARTER_FOODS);
      return f && { name: f.name, servings: servingsFor(i, f.portion) };
    });
    expect(found).toEqual([
      { name: 'Roti', servings: 2 },
      { name: 'Moong dal', servings: 1 },
      { name: 'Curd', servings: 1 },
    ]);
  });

  it('knows the most specific dish', () => {
    expect(matchFood('masala dosa', STARTER_FOODS)?.name).toBe('Masala dosa');
    expect(matchFood('dosa', STARTER_FOODS)?.name).toBe('Plain dosa');
    expect(matchFood('chicken curry', STARTER_FOODS)?.name).toBe('Chicken curry');
    expect(matchFood('aloo paratha', STARTER_FOODS)?.name).toBe('Aloo paratha');
    expect(matchFood('3 idlis', STARTER_FOODS)?.name).toBe('Idli');
  });
});
