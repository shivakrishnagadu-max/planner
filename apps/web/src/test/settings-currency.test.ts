import { describe, expect, it } from 'vitest';
import { currencyLabel } from '@/features/settings/SettingsPage';

describe('Settings currency option', () => {
  it('shows symbol and code so the choice is easy to recognise', () => {
    expect(currencyLabel('INR')).toBe('₹ INR');
    expect(currencyLabel('USD')).toBe('$ USD');
  });

  it('falls back to the code for an unknown currency', () => {
    expect(currencyLabel('ZZZ')).toBe('ZZZ');
  });
});
