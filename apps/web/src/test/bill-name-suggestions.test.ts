import { describe, expect, it } from 'vitest';
import { correctBillName, suggestBillNames } from '@/features/money/billNameSuggestions';

describe('bill name suggestions (doc item 6)', () => {
  it('suggests common names like Rent, Netflix, Electricity while typing', () => {
    expect(suggestBillNames('re')).toContain('Rent');
    expect(suggestBillNames('net')).toContain('Netflix');
    expect(suggestBillNames('ele')).toContain('Electricity');
    expect(suggestBillNames('')).toContain('Rent');
  });

  it('puts the user’s own past bill names first and de-duplicates', () => {
    const out = suggestBillNames('r', ['Rent', 'Ration shop']);
    expect(out[0]).toBe('Rent');
    expect(out).toContain('Ration shop');
    expect(out.filter((n) => n === 'Rent')).toHaveLength(1);
  });

  it('auto-corrects misspellings and casing', () => {
    expect(correctBillName('netflx')).toBe('Netflix');
    expect(correctBillName('electrcity')).toBe('Electricity');
    expect(correctBillName('  rent ')).toBe('Rent');
    expect(correctBillName('wifi')).toBe('Internet / Wi-Fi');
    expect(correctBillName('my custom bill')).toBe('My Custom Bill');
    expect(suggestBillNames('netflx')).toContain('Netflix');
  });
});
