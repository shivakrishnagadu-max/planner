import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyTheme, resolveTheme, THEMES } from '@/themes/themes';
import { ProgressRing, Tabs, Modal } from '@/components/ui';
import { api, ApiError, configureApi, qs } from '@/lib/api';
import { fromLocalInput, toLocalInput, fmtDuration, monthMatrix } from '@/lib/dates';
import { useState } from 'react';

describe('themes', () => {
  it('defines six themes and applies them to <html>', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['dusk', 'dusk-dark', 'cars', 'goals', 'sports', 'colourful', 'balloons', 'techie']);
    applyTheme('sports');
    expect(document.documentElement.dataset.theme).toBe('sports');
    expect(localStorage.getItem('lp-theme')).toBe('sports');
  });

  it('defaults to Editorial Dusk when no theme is set, keeps explicit choices', () => {
    expect(resolveTheme(undefined)).toBe('dusk');
    expect(resolveTheme(null)).toBe('dusk');
    expect(resolveTheme('nope')).toBe('dusk');
    expect(resolveTheme('cars')).toBe('cars');
    applyTheme(undefined as never);
    expect(document.documentElement.dataset.theme).toBe('dusk');
  });
});

describe('UI primitives', () => {
  it('ProgressRing exposes an accessible value', () => {
    render(<ProgressRing value={0.42}>42%</ProgressRing>);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
  });

  it('Tabs switch selection', async () => {
    function T() {
      const [v, setV] = useState<'a' | 'b'>('a');
      return <Tabs value={v} onChange={setV} options={[{ value: 'a', label: 'Day' }, { value: 'b', label: 'Week' }]} />;
    }
    render(<T />);
    await userEvent.click(screen.getByRole('tab', { name: 'Week' }));
    expect(screen.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');
  });

  it('Modal closes on Escape', async () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Hello">
        <input aria-label="x" />
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Hello' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});

describe('api client', () => {
  beforeEach(() => configureApi(async () => 'tok', () => {}));

  it('sends the bearer token and unwraps data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { ok: 1 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/x')).resolves.toEqual({ ok: 1 });
    expect(fetchMock.mock.calls[0]![1].headers.authorization).toBe('Bearer tok');
  });

  it('turns error envelopes into ApiError with the server message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'End must be after start' } }), { status: 400 })));
    const err = (await api.post('/x', {}).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe('End must be after start');
  });

  it('builds query strings without empty values', () => {
    expect(qs({ a: 1, b: '', c: undefined, d: 'x y' })).toBe('?a=1&d=x+y');
  });
});

describe('date helpers', () => {
  it('round-trips datetime-local values in the user zone', () => {
    const iso = fromLocalInput('2026-12-17T21:00', 'Asia/Kolkata');
    expect(iso).toBe('2026-12-17T15:30:00.000Z');
    expect(toLocalInput(iso, 'Asia/Kolkata')).toBe('2026-12-17T21:00');
  });
  it('formats durations and month grids', () => {
    expect(fmtDuration(450)).toBe('7h 30m');
    const grid = monthMatrix(2026, 12);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe('2026-11-30'); // Monday
  });
});
