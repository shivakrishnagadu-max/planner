/**
 * Backend integration tests — real HTTP against a running Functions host + PostgreSQL + Azurite.
 *   API_URL=http://localhost:7071/api npm test --workspace apps/api
 * Requires AUTH_MODE=dev on the host. Skipped automatically when the host is not reachable.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, atLocalTime, localDate } from '@lp/shared';

const API = process.env.API_URL ?? 'http://localhost:7071/api';
const TZ = 'Asia/Kolkata';
let up = false;
try {
  up = (await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) })).ok;
} catch {
  up = false;
}

type Client = <T = any>(method: string, path: string, body?: unknown) => Promise<{ status: number; body: T }>;

async function signIn(email: string): Promise<Client> {
  const r = await fetch(`${API}/dev/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, name: email.split('@')[0] }) });
  const { data } = await r.json();
  const call: Client = async (method, path, body) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${data.token}`, ...(body !== undefined && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  await call('PUT', '/me/profile', { timezone: TZ });
  return call;
}

const run = Math.random().toString(36).slice(2, 8);
const today = localDate(new Date(), TZ);

describe.skipIf(!up)('API integration', () => {
  let alice: Client;
  let bob: Client;

  beforeAll(async () => {
    alice = await signIn(`alice-${run}@example.test`);
    bob = await signIn(`bob-${run}@example.test`);
  });

  it('rejects unauthenticated requests', async () => {
    const r = await fetch(`${API}/tasks`);
    expect(r.status).toBe(401);
  });

  it('loads profile, preferences and persists the theme', async () => {
    const me = await alice('GET', '/me');
    expect(me.status).toBe(200);
    expect(me.body.data.profile.timezone).toBe(TZ);
    const upd = await alice('PUT', '/me/preferences', { theme: 'techie', waterGoalMl: 3000 });
    expect(upd.body.data.theme).toBe('techie');
    const again = await alice('GET', '/me');
    expect(again.body.data.preferences.theme).toBe('techie');
    expect(again.body.data.preferences.dashboardLayout.length).toBeGreaterThan(5);
  });

  it('creates, edits, expands and deletes calendar events with conflict detection', async () => {
    const start = atLocalTime(today, '10:00', TZ).toISOString();
    const end = atLocalTime(today, '11:00', TZ).toISOString();
    const c = await alice('POST', '/calendar/events', { title: 'Standup', startAt: start, endAt: end, kind: 'meeting', category: 'work', rrule: 'FREQ=DAILY' });
    expect(c.status).toBe(201);
    const id = c.body.data.id;
    const conflicts = await alice('POST', '/calendar/conflicts', { startAt: atLocalTime(today, '10:30', TZ).toISOString(), endAt: atLocalTime(today, '12:00', TZ).toISOString() });
    expect(conflicts.body.data.length).toBeGreaterThan(0);
    const list = await alice('GET', `/calendar/events?from=${today}&to=${addDays(today, 6)}`);
    expect(list.body.data.filter((e: any) => e.id === id)).toHaveLength(7);
    const u = await alice('PUT', `/calendar/events/${id}`, { title: 'Daily standup' });
    expect(u.body.data.title).toBe('Daily standup');
    const bad = await alice('POST', '/calendar/events', { title: 'x', startAt: end, endAt: start });
    expect(bad.status).toBe(400);
    expect((await alice('DELETE', `/calendar/events/${id}`)).status).toBe(204);
  });

  it('creates a recurring reminder, snoozes and completes it', async () => {
    const at = atLocalTime(addDays(today, 1), '21:00', TZ).toISOString();
    const r = await alice('POST', '/reminders', { title: 'Take tablet', startAt: at, rrule: 'FREQ=DAILY' });
    expect(r.status).toBe(201);
    expect(r.body.data.nextFireAt).toBe(at.replace('.000Z', '.000Z'));
    const s = await alice('POST', `/reminders/${r.body.data.id}/snooze`, { minutes: 10 });
    expect(s.body.data.snoozedUntil).toBeTruthy();
    const c = await alice('POST', `/reminders/${r.body.data.id}/complete`);
    expect(new Date(c.body.data.nextFireAt).getTime()).toBeGreaterThan(new Date(at).getTime());
    const past = await alice('POST', '/reminders', { title: 'Too late', startAt: '2020-01-01T10:00:00Z' });
    expect(past.status).toBe(400);
  });

  it('logs water and sleep and reads them back', async () => {
    await alice('POST', '/health/water', { amountMl: 250 });
    await alice('POST', '/health/water', { amountMl: 500 });
    const w = await alice('GET', `/health/water?date=${today}`);
    expect(w.body.data.totalMl).toBeGreaterThanOrEqual(750);
    expect(w.body.data.goalMl).toBe(3000);
    const sl = await alice('POST', '/health/sleep', { bedtime: atLocalTime(addDays(today, -1), '23:00', TZ).toISOString(), wakeTime: atLocalTime(today, '07:00', TZ).toISOString(), quality: 4 });
    expect(sl.status).toBe(201);
    expect(sl.body.data.durationMinutes).toBe(480);
    const overlap = await alice('POST', '/health/sleep', { bedtime: atLocalTime(today, '01:00', TZ).toISOString(), wakeTime: atLocalTime(today, '06:00', TZ).toISOString() });
    expect(overlap.status).toBe(400);
  });

  it('creates and completes a habit with streaks', async () => {
    const h = await alice('POST', '/habits', { name: 'Meditate', frequency: 'daily' });
    expect(h.status).toBe(201);
    await alice('POST', `/habits/${h.body.data.id}/logs`, { date: addDays(today, -1), done: true });
    const d = await alice('POST', `/habits/${h.body.data.id}/logs`, { date: today, done: true });
    expect(d.body.data.streak.current).toBe(2);
    const future = await alice('POST', `/habits/${h.body.data.id}/logs`, { date: addDays(today, 2), done: true });
    expect(future.status).toBe(400);
  });

  it('uploads, lists, updates and deletes a photo (validated by content)', async () => {
    // 2x2 red PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData();
    fd.append('file', new Blob([png], { type: 'image/png' }), 'red.png');
    fd.append('takenOn', today);
    fd.append('caption', 'Sunset walk');
    fd.append('category', 'special');
    const up = await alice('POST', '/photos/upload', fd);
    expect(up.status).toBe(201);
    expect(up.body.data.thumbUrl).toContain('sig=');
    const img = await fetch(up.body.data.thumbUrl);
    expect(img.status).toBe(200);
    const fake = new FormData();
    fake.append('file', new Blob([Buffer.from('<script>alert(1)</script>')], { type: 'image/png' }), 'x.png');
    fake.append('takenOn', today);
    expect((await alice('POST', '/photos/upload', fake)).status).toBe(400);
    const pin = await alice('PUT', `/photos/${up.body.data.id}`, { pinned: true });
    expect(pin.body.data.pinned).toBe(true);
    const list = await alice('GET', `/photos?from=${today}&to=${today}`);
    expect(list.body.data.some((p: any) => p.id === up.body.data.id)).toBe(true);
  });

  it('builds the diary from real records, supports corrections, and preserves journal entries on regeneration', async () => {
    const t = await alice('POST', '/tasks', { title: 'Finish report', priority: 'high' });
    await alice('PUT', `/tasks/${t.body.data.id}`, { status: 'completed' });
    const e = await alice('POST', '/diary/entries', { entryDate: today, kind: 'journal', content: 'Went shopping with family 🛍️' });
    expect(e.status).toBe(201);
    const day = await alice('GET', `/diary/day/${today}`);
    const labels = day.body.data.timeline.map((i: any) => i.label);
    expect(labels).toContain('Completed “Finish report”');
    expect(labels.some((l: string) => l.startsWith('Drank'))).toBe(true);
    expect(labels).toContain('Woke up');
    const auto = day.body.data.timeline.find((i: any) => i.sourceType === 'water');
    expect(auto.origin).toBe('auto');

    const gen = await alice('POST', `/diary/day/${today}/generate-summary`);
    expect(gen.status).toBe(200);
    expect(gen.body.data.content.length).toBeGreaterThan(20);

    // Correct an entry → summary becomes stale; journal entry survives regeneration
    await alice('POST', '/diary/timeline/corrections', { date: today, sourceType: auto.sourceType, sourceId: auto.sourceId, hidden: true });
    const after = await alice('GET', `/diary/day/${today}`);
    expect(after.body.data.timeline.find((i: any) => i.key === auto.key).hidden).toBe(true);
    expect(after.body.data.summary.stale).toBe(true);
    await alice('POST', `/diary/day/${today}/generate-summary`);
    const final = await alice('GET', `/diary/day/${today}`);
    expect(final.body.data.summary.stale).toBe(false);
    expect(final.body.data.entries.map((x: any) => x.content)).toContain('Went shopping with family 🛍️');

    // Historical views
    for (const period of ['week', 'month', 'year']) {
      const p = await alice('GET', `/diary/period?period=${period}&date=${today}`);
      expect(p.status).toBe(200);
      expect(p.body.data.days.length).toBeGreaterThan(0);
    }
    const yr = await alice('GET', `/diary/year/${today.slice(0, 4)}`);
    expect(yr.status).toBe(200);
    expect(yr.body.data.totals.tasksCompleted).toBeGreaterThanOrEqual(1);
    expect((await alice('GET', '/diary/search?q=shopping')).body.data.length).toBeGreaterThan(0);
    expect((await alice('GET', `/diary/on-this-day?date=${today}`)).status).toBe(200);
    expect((await alice('GET', `/dashboard?date=${today}`)).status).toBe(200);

    // Deleting the source record removes it from the diary (no stale copy)
    await alice('DELETE', `/tasks/${t.body.data.id}`);
    const gone = await alice('GET', `/diary/day/${today}`);
    expect(gone.body.data.timeline.map((i: any) => i.label)).not.toContain('Completed “Finish report”');
  });

  it('executes assistant commands with confirmation and no duplicates', async () => {
    const water = await alice('POST', '/assistant/command', { text: 'I drank 250 ml water' });
    expect(water.body.data.kind).toBe('done');
    const ambiguous = await alice('POST', '/assistant/command', { text: 'Remind me to call mom at 9' });
    expect(ambiguous.body.data.kind).toBe('clarify');
    const cmd = await alice('POST', '/assistant/command', { text: 'Remind me to take my vitamin at 9 PM' });
    expect(cmd.body.data.kind).toBe('confirm');
    const ok = await alice('POST', '/assistant/confirm', { actionToken: cmd.body.data.actionToken });
    expect(ok.body.data.kind).toBe('done');
    const replay = await alice('POST', '/assistant/confirm', { actionToken: cmd.body.data.actionToken });
    expect(replay.status).toBe(409);
    const dup = await alice('POST', '/assistant/command', { text: 'Remind me to take my vitamin at 9 PM' });
    expect(dup.body.data.warnings.length).toBeGreaterThan(0);
    // Someone else's token is rejected
    const stolen = await bob('POST', '/assistant/confirm', { actionToken: dup.body.data.actionToken });
    expect(stolen.status).toBe(400);
    const q = await alice('POST', '/assistant/command', { text: 'How much water did I drink today?' });
    expect(q.body.data.kind).toBe('answer');
  });

  it('plans a day without touching events and applies an approved plan', async () => {
    const day = addDays(today, 1);
    await alice('POST', '/calendar/events', { title: 'Dentist', startAt: atLocalTime(day, '10:00', TZ).toISOString(), endAt: atLocalTime(day, '11:00', TZ).toISOString() });
    await alice('POST', '/tasks', { title: 'Write blog', priority: 'urgent', estimateMinutes: 120 });
    const plan = await alice('POST', '/assistant/plan-day', { date: day });
    expect(plan.status).toBe(200);
    const item = plan.body.data.items.find((i: any) => i.title === 'Write blog');
    expect(item).toBeTruthy();
    const apply = await alice('POST', '/assistant/plan-day/apply', { date: day, items: plan.body.data.items.map(({ taskId, start, end }: any) => ({ taskId, start, end })) });
    expect(apply.body.data.saved).toBeGreaterThan(0);
  });

  it('isolates users completely', async () => {
    const a = await alice('POST', '/tasks', { title: 'Alice secret' });
    const bobTasks = await bob('GET', '/tasks');
    expect(bobTasks.body.data.some((t: any) => t.title === 'Alice secret')).toBe(false);
    expect((await bob('PUT', `/tasks/${a.body.data.id}`, { title: 'hacked' })).status).toBe(404);
    expect((await bob('DELETE', `/tasks/${a.body.data.id}`)).status).toBe(404);
    const bobDiary = await bob('GET', `/diary/day/${today}`);
    expect(bobDiary.body.data.timeline).toHaveLength(0);
    const search = await bob('GET', '/search?q=secret');
    expect(search.body.data).toHaveLength(0);
  });

  it('fires due reminders server-side exactly once', async () => {
    // A reminder due in ~1 minute; dispatcher runs every minute.
    const at = new Date(Date.now() + 5_000).toISOString();
    const r = await alice('POST', '/reminders', { title: `Ping ${run}` , startAt: at });
    expect(r.status).toBe(201);
    let found: any[] = [];
    for (let i = 0; i < 18 && !found.length; i++) {
      await new Promise((res) => setTimeout(res, 5_000));
      found = (await alice('GET', '/notifications')).body.data.filter((n: any) => n.title === `Ping ${run}`);
    }
    expect(found).toHaveLength(1);
  }, 120_000);
});
