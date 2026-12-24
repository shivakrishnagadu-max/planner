import { describe, expect, it } from 'vitest';
import { matchFood, normaliseFood, parseItem, portionWeight, servingsFor, splitFoods } from './foodText';
import { STARTER_FOODS } from './starterFoods';

describe('describe it: splitting and amounts', () => {
  it('splits a meal into foods', () => {
    expect(splitFoods('2 rotis, a bowl of dal and curd')).toEqual(['2 rotis', 'a bowl of dal', 'curd']);
    expect(splitFoods('idli + sambar\nchai')).toEqual(['idli', 'sambar', 'chai']);
    expect(splitFoods('rice aur rajma')).toEqual(['rice', 'rajma']);
  });

  it('reads the amount and drops container words', () => {
    expect(parseItem('2 rotis')).toEqual({ text: '2 rotis', name: 'rotis', servings: 2 });
    expect(parseItem('a bowl of dal')).toMatchObject({ name: 'dal', servings: 1 });
    expect(parseItem('half plate biryani')).toMatchObject({ name: 'biryani', servings: 0.5 });
    expect(parseItem('1½ cups rice')).toMatchObject({ name: 'rice', servings: 1.5 });
    expect(parseItem('1/2 glass milk')).toMatchObject({ name: 'milk', servings: 0.5 });
    expect(parseItem('3x idli')).toMatchObject({ name: 'idli', servings: 3 });
    expect(parseItem('large bowl of khichdi')).toMatchObject({ name: 'khichdi', servings: 1.5 });
    expect(parseItem('two small bananas')).toMatchObject({ name: 'bananas', servings: 1.5 });
    expect(parseItem('curd')).toMatchObject({ name: 'curd', servings: 1 });
  });
});

describe('describe it: servings against a food portion', () => {
  it('counts pieces against a piece portion, and other portions as written', () => {
    expect(servingsFor(parseItem('2 rotis'), '2 rotis')).toBe(1);
    expect(servingsFor(parseItem('4 rotis'), '2 rotis')).toBe(2);
    expect(servingsFor(parseItem('3 idlis'), '1 idli')).toBe(3);
    expect(servingsFor(parseItem('a bowl of dal'), '1 katori (150 g)')).toBe(1);
    expect(servingsFor(parseItem('2 cups rice'), '1 cup cooked rice')).toBe(2);
    expect(servingsFor(parseItem('half plate biryani'), null)).toBe(0.5);
  });
});

describe('describe it: matching', () => {
  const foods = [
    { name: 'Roti', aliases: ['chapati', 'phulka'] },
    { name: 'Dosa', aliases: ['plain dosa'] },
    { name: 'Masala dosa', aliases: [] },
    { name: 'Toor dal', aliases: ['dal', 'arhar dal'] },
    { name: 'Orange', aliases: [] },
    { name: 'Mango', aliases: ['aam'] },
  ];

  it('drops plurals', () => {
    expect(normaliseFood('Rotis')).toBe('roti');
    expect(normaliseFood('mangoes')).toBe('mango');
    expect(normaliseFood('oranges')).toBe('orange');
    expect(normaliseFood('glass')).toBe('glass');
  });

  it('matches names, aliases and plurals', () => {
    expect(matchFood('rotis', foods)?.name).toBe('Roti');
    expect(matchFood('chapatis', foods)?.name).toBe('Roti');
    expect(matchFood('dal', foods)?.name).toBe('Toor dal');
    expect(matchFood('oranges', foods)?.name).toBe('Orange');
    expect(matchFood('aam', foods)?.name).toBe('Mango');
  });

  it('prefers the most specific food, and returns nothing when unsure', () => {
    expect(matchFood('masala dosa', foods)?.name).toBe('Masala dosa');
    expect(matchFood('masala dosa with chutney', foods)?.name).toBe('Masala dosa');
    expect(matchFood('pav bhaji', foods)).toBeNull();
  });
});

describe('portion weights', () => {
  const byName = (n: RegExp) => STARTER_FOODS.find((f) => n.test(f.name))!;
  it('shows the sourced weight of a starter portion, in ml for drinks', () => {
    const rice = byName(/^White rice/);
    expect(portionWeight(rice)).toBe(`≈ ${rice.grams} g`);
    const lassi = STARTER_FOODS.find((f) => /glass/.test(f.portion))!;
    expect(portionWeight(lassi)).toBe(`≈ ${lassi.grams} ml`);
  });
  it('keeps it for foods copied into "my foods", but not once the portion is changed', () => {
    const rice = byName(/^White rice/);
    expect(
      portionWeight({
        name: 'My rice',
        portion: rice.portion,
        source: rice.source,
      }),
    ).toBe(`≈ ${rice.grams} g`);
    expect(
      portionWeight({
        name: 'My rice',
        portion: '1 big plate',
        source: rice.source,
      }),
    ).toBeNull();
    expect(
      portionWeight({
        name: 'Poha',
        portion: '1 katori (150 g)',
        source: 'AI estimate',
      }),
    ).toBeNull();
    expect(portionWeight({ name: 'Mine', portion: '1 bowl', source: null })).toBeNull();
  });
});
