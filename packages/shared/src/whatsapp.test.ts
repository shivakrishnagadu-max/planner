import { describe, expect, it } from 'vitest';
import { DAYVUNE_URL, morningVariables, renderMorningMessage, templateText, type MorningDigest } from './whatsapp';

const base: MorningDigest = {
  name: 'Asha',
  quote: { text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
  timeZone: 'Asia/Kolkata',
  events: [],
  tasks: [],
  reminders: [],
};

describe('morning message', () => {
  it('reads naturally with local times', () => {
    const text = renderMorningMessage(
      morningVariables({
        ...base,
        events: [
          { title: 'Holi', start: '2026-03-03T18:30:00Z', allDay: true },
          { title: 'Standup', start: '2026-03-04T04:00:00Z', allDay: false },
        ],
        tasks: [{ title: 'Pay rent', overdue: true }, { title: 'Call mom', overdue: false }],
        reminders: [{ title: 'Water plants', at: '2026-03-04T14:30:00Z' }],
      }),
    );
    expect(text).toContain('Good morning, Asha!');
    expect(text).toContain('Calendar: Holi (all day) • 9:30 am Standup\n');
    expect(text).toContain('To do: Pay rent (carried over) • Call mom\n');
    expect(text).toContain('Reminders: 8 pm Water plants\n');
    expect(text).toContain(DAYVUNE_URL);
  });

  it('has something kind to say on an empty day', () => {
    const v = morningVariables({ ...base, name: '  ' });
    expect(v).toHaveLength(5);
    expect(v.every(Boolean)).toBe(true);
  });

  it('never breaks WhatsApp limits, whatever people type', () => {
    const nasty = 'a\nb\t\tc     d 🎉 $& {{1}} '.repeat(20);
    const v = morningVariables({
      ...base,
      name: nasty,
      quote: { text: nasty, author: nasty },
      events: Array.from({ length: 30 }, () => ({ title: nasty, start: '2026-03-04T04:00:00Z', allDay: false })),
      tasks: Array.from({ length: 30 }, () => ({ title: nasty, overdue: true })),
      reminders: Array.from({ length: 30 }, () => ({ title: nasty, at: '2026-03-04T04:00:00Z' })),
    });
    for (const x of v) expect(x).not.toMatch(/[\n\t]| {4}/);
    expect(v[2]).toMatch(/\+\d+ more$/);
    expect(renderMorningMessage(v).length).toBeLessThanOrEqual(1024);
  });

  it('shortens without splitting emoji', () => {
    expect(templateText('🎉🎉🎉🎉', 3)).toBe('🎉🎉…');
  });
});
