import { describe, expect, it } from 'vitest';
import { extractUrl, ideasForDay, shortLink, siteOf, tryWhen } from './saved';
import { SavedItemInput } from './schemas';

// Wednesday 23 Dec 2026, 10:00 in India.
const ctx = { now: new Date('2026-12-23T04:30:00Z'), timeZone: 'Asia/Kolkata' };

describe('saved to try: links', () => {
  it('finds the link in shared text and drops trailing punctuation', () => {
    expect(extractUrl('Look at this reel https://www.instagram.com/reel/C1abc/?igsh=xyz.')).toBe('https://www.instagram.com/reel/C1abc/?igsh=xyz');
    expect(extractUrl('(https://youtu.be/dQw4w9WgXcQ)')).toBe('https://youtu.be/dQw4w9WgXcQ');
    expect(extractUrl('no link here')).toBeNull();
    expect(extractUrl('javascript:alert(1)')).toBeNull();
  });

  it('knows the common sites', () => {
    expect(siteOf('https://www.instagram.com/reel/x')).toBe('instagram');
    expect(siteOf('https://m.youtube.com/watch?v=1')).toBe('youtube');
    expect(siteOf('https://youtu.be/1')).toBe('youtube');
    expect(siteOf('https://pin.it/abc')).toBe('pinterest');
    expect(siteOf('https://x.com/a/status/1')).toBe('x');
    expect(siteOf('https://cooking.nytimes.com/recipes/1')).toBe('web');
    expect(siteOf(null)).toBeNull();
  });

  it('shortens a link for display', () => {
    expect(shortLink('https://www.instagram.com/reel/C1abcdefghijklmnopqrstuvwxyz/')).toBe('instagram.com/reel/C1abcdefghijklmnop…');
    expect(shortLink('https://example.com/')).toBe('example.com');
  });
});

describe('saved to try: when', () => {
  it('reads the day and part of day from your note', () => {
    expect(tryWhen('try this on monday evening', ctx)).toMatchObject({ date: '2026-12-28', time: '19:00' });
    expect(tryWhen('make it tomorrow at 7 pm', ctx)).toMatchObject({ date: '2026-12-24', time: '19:00' });
    expect(tryWhen('this weekend', ctx)).toMatchObject({ date: '2026-12-26', time: null });
    expect(tryWhen('next weekend with the kids', ctx)).toMatchObject({ date: '2027-01-02' });
    expect(tryWhen('looks tasty', ctx)).toBeNull();
    expect(tryWhen(null, ctx)).toBeNull();
  });
});

describe('saved to try: suggestions for a day', () => {
  const item = (id: string, over: Partial<{ status: 'to_try' | 'planned' | 'tried'; tryOn: string | null; createdAt: string; taskId: string | null }> = {}) => ({
    id,
    status: 'to_try' as const,
    tryOn: null,
    createdAt: '2026-12-01T00:00:00Z',
    taskId: null,
    ...over,
  });

  it('puts ideas for that day first, then undated ones newest first, and skips the rest', () => {
    const list = [
      item('old', { createdAt: '2026-11-01T00:00:00Z' }),
      item('new', { createdAt: '2026-12-20T00:00:00Z' }),
      item('monday', { tryOn: '2026-12-28' }),
      item('friday', { tryOn: '2027-01-01' }), // another day: not now
      item('planned', { status: 'planned', taskId: 't1' }),
      item('tried', { status: 'tried' }),
      item('missed', { tryOn: '2026-12-20', createdAt: '2026-12-10T00:00:00Z' }), // its day passed: suggest again
    ];
    const ideas = ideasForDay(list, '2026-12-28', 5);
    expect(ideas.map((i) => [i.id, i.reason])).toEqual([
      ['monday', 'for_day'],
      ['new', 'someday'],
      ['missed', 'someday'],
      ['old', 'someday'],
    ]);
    expect(ideasForDay(list, '2026-12-28', 2)).toHaveLength(2);
  });
});

describe('saved item input', () => {
  it('needs a link, a title or a note, and only accepts web links', () => {
    expect(SavedItemInput.safeParse({}).success).toBe(false);
    expect(SavedItemInput.safeParse({ note: 'Try a new pasta' }).success).toBe(true);
    expect(SavedItemInput.safeParse({ url: 'https://youtu.be/1' }).success).toBe(true);
    expect(SavedItemInput.safeParse({ url: 'ftp://x.com/a' }).success).toBe(false);
    expect(SavedItemInput.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false);
  });
});
