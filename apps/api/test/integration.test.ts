/**
 * Backend integration tests — real HTTP against a running Functions host + PostgreSQL + Azurite.
 *   API_URL=http://localhost:7071/api npm test --workspace apps/api
 * Requires AUTH_MODE=dev on the host. Skipped automatically when the host is not reachable.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, atLocalTime, LEGAL_VERSION, localDate } from '@lp/shared';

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
  await call('POST', '/me/legal-acceptance', { version: LEGAL_VERSION });
  // Legal acceptance above turns every Privacy choice on by default.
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

  it('export requires confirm; deleted account cannot silently recreate', async () => {
    const email = `gone-${run}@example.test`;
    const c = await signIn(email);
    expect((await c('POST', '/me/export', { confirm: 'NOPE' })).status).toBe(400);
    const exp = await c('POST', '/me/export', { confirm: 'EXPORT' });
    expect(exp.status).toBe(200);
    expect(exp.body.photoManifest).toEqual([]);
    expect(exp.body.profile.email).toBe(email);
    expect((await c('DELETE', '/me?confirm=DELETE')).status).toBe(204);
    // Same identity signing in again must be refused, not recreated empty.
    const r = await fetch(`${API}/dev/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, name: 'gone' }) });
    const { data } = await r.json();
    const me = await fetch(`${API}/me`, { headers: { authorization: `Bearer ${data.token}` } });
    expect(me.status).toBe(403);
  });


  it('rejects unauthenticated requests', async () => {
    const r = await fetch(`${API}/tasks`);
    expect(r.status).toBe(401);
  });

  it('consents turn on by default at legal acceptance; analytics/marketing always on; others withdraw and are not reset by re-accepting', async () => {
    const fresh = await signIn(`consent-${run}@example.test`);
    // signIn accepted the Terms, which turns every Privacy choice on by default except
    // receipt scanning, which asks the first time it is used
    // (analytics/marketing are always on under the Terms in any case).
    const initial = await fresh('GET', '/me/consents');
    expect(initial.status).toBe(200);
    const byPurpose = Object.fromEntries(initial.body.data.map((c: any) => [c.purpose, c.granted]));
    expect(byPurpose).toEqual({ ai_assistant: true, ai_diary: true, voice: true, whatsapp: true, analytics: true, marketing: true, receipt_scan: false });
    const me = await fresh('GET', '/me');
    expect(me.body.data.consents).toHaveLength(7);

    // Withdrawal attempts for always-on purposes are not applied; voice still withdraws.
    const withdrawn = await fresh('PUT', '/me/consents', { consents: { analytics: false, marketing: false, voice: false }, source: 'settings' });
    expect(withdrawn.body.data.find((c: any) => c.purpose === 'analytics').granted).toBe(true);
    expect(withdrawn.body.data.find((c: any) => c.purpose === 'analytics').withdrawnAt).toBeNull();
    expect(withdrawn.body.data.find((c: any) => c.purpose === 'marketing').granted).toBe(true);
    expect(withdrawn.body.data.find((c: any) => c.purpose === 'voice').granted).toBe(false);
    expect(withdrawn.body.data.find((c: any) => c.purpose === 'voice').withdrawnAt).toBeTruthy();

    // Re-accepting the same legal version must not override withdrawals.
    await fresh('POST', '/me/legal-acceptance', { version: LEGAL_VERSION });
    const afterReaccept = await fresh('GET', '/me/consents');
    expect(afterReaccept.body.data.find((c: any) => c.purpose === 'analytics').granted).toBe(true);
    expect(afterReaccept.body.data.find((c: any) => c.purpose === 'marketing').granted).toBe(true);
    expect(afterReaccept.body.data.find((c: any) => c.purpose === 'voice').granted).toBe(false);

    // Voice consent off blocks Azure Speech token issuance.
    expect((await fresh('GET', '/speech/token')).status).toBe(403);
    await fresh('PUT', '/me/consents', { consents: { voice: true }, source: 'settings' });
    // Granted: no longer consent-blocked (200 if Speech configured, 503 if not in test env).
    expect([200, 503]).toContain((await fresh('GET', '/speech/token')).status);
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

  it('previews the WhatsApp good morning message and guards its settings', async () => {
    await bob('POST', '/tasks', { title: `Pay rent ${run}`, dueAt: atLocalTime(today, '23:30', TZ).toISOString() });
    const preview = await bob('GET', '/whatsapp/preview');
    expect(preview.status).toBe(200);
    expect(preview.body.data.text).toContain('Good morning, ');
    expect(preview.body.data.text).toContain(`Pay rent ${run}`);
    expect(preview.body.data.text).toContain('https://www.dayvune.com/');
    const status = await bob('GET', '/whatsapp');
    // WhatsApp consent is on by default from Terms acceptance; still not entitled/connected.
    expect(status.body.data).toMatchObject({ entitled: false, consented: true, connected: false });
    expect([403, 503]).toContain((await bob('POST', '/whatsapp/link', {})).status); // free plan, or not configured
    await bob('PUT', '/me/consents', { consents: { whatsapp: false } });
    expect((await bob('GET', '/whatsapp')).body.data.consented).toBe(false);
    expect((await bob('PUT', '/whatsapp', { enabled: true })).status).toBe(403); // no consent
    await bob('PUT', '/me/consents', { consents: { whatsapp: true } });
    expect((await bob('GET', '/whatsapp')).body.data.consented).toBe(true);
    expect((await bob('PUT', '/whatsapp', { enabled: true })).status).toBe(404); // not connected
    await bob('PUT', '/me/consents', { consents: { whatsapp: false } });
    expect((await bob('GET', '/whatsapp')).body.data.consented).toBe(false);
    const unsigned = await fetch(`${API}/whatsapp/webhook`, { method: 'POST', body: '{}' });
    expect([400, 503]).toContain(unsigned.status);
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
    expect(r.body.data.nextFireAt).toBe(at);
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

  it('records one-tap sleep and mood check-ins, one per day', async () => {
    expect((await alice('GET', `/checkins?date=${today}`)).body.data).toEqual({ date: today, sleep: null });
    expect((await alice('PUT', '/checkins', { date: today, sleep: 3 })).body.data).toEqual({ date: today, sleep: 3 });
    expect((await alice('PUT', '/checkins', { date: today, sleep: 2 })).body.data.sleep).toBe(2);
    expect((await alice('PUT', '/checkins', { date: addDays(today, 1), sleep: 2 })).status).toBe(400);
    expect((await alice('PUT', '/checkins', { date: today, sleep: 4 })).status).toBe(400);
    expect((await bob('GET', `/checkins?date=${today}`)).body.data.sleep).toBeNull();

    const yesterday = addDays(today, -1);
    await alice('PUT', '/health/mood/day', { date: yesterday, mood: 2 });
    await alice('PUT', '/health/mood/day', { date: yesterday, mood: 4 });
    const moods = await alice('GET', `/health/mood?from=${yesterday}&to=${yesterday}`);
    expect(moods.body.data.map((m: any) => m.mood)).toEqual([4]);
    await alice('PUT', '/health/mood/day', { date: yesterday, mood: null });
    expect((await alice('GET', `/health/mood?from=${yesterday}&to=${yesterday}`)).body.data).toHaveLength(0);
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

  it('allows at most 3 photos per journal day, including when a photo is moved', async () => {
    const pia = await signIn(`pia-${run}@example.test`);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
    const upload = (date: string) => {
      const fd = new FormData();
      fd.append('file', new Blob([png], { type: 'image/png' }), 'p.png');
      fd.append('takenOn', date);
      return pia('POST', '/photos/upload', fd);
    };
    const day = addDays(today, -3);
    const other = addDays(today, -4);
    for (let i = 0; i < 3; i++) expect((await upload(day)).status).toBe(201);
    const fourth = await upload(day);
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.message).toMatch(/up to 3 photos a day/);
    // Another day is fine; moving it into the full day is not, but editing a photo already there is.
    const elsewhere = await upload(other);
    expect(elsewhere.status).toBe(201);
    expect((await pia('PUT', `/photos/${elsewhere.body.data.id}`, { takenOn: day })).status).toBe(409);
    const there = (await pia('GET', `/photos?from=${day}&to=${day}`)).body.data;
    expect(there).toHaveLength(3);
    expect((await pia('PUT', `/photos/${there[0].id}`, { takenOn: day, caption: 'still here' })).status).toBe(200);
    // Removing one makes room again.
    await pia('DELETE', `/photos/${there[0].id}`);
    expect((await upload(day)).status).toBe(201);
  });

  it('builds the diary from real records, supports corrections, and preserves journal entries on regeneration', async () => {
    const t = await alice('POST', '/tasks', { title: 'Finish report', priority: 'high' });
    await alice('PUT', `/tasks/${t.body.data.id}`, { status: 'completed' });
    const e = await alice('POST', '/diary/entries', { entryDate: today, kind: 'journal', content: 'Went shopping with family 🛍️' });
    expect(e.status).toBe(201);
    const day = await alice('GET', `/diary/day/${today}`);
    const labels = day.body.data.timeline.map((i: any) => i.label);
    expect(labels).toContain('Completed “Finish report”');
    // Quiet diary: water and sleep are summarised in stats, not listed one entry per log.
    expect(day.body.data.timeline.some((i: any) => ['water', 'sleep_wake', 'sleep_bed', 'medicine', 'habit', 'mood', 'reminder', 'expense'].includes(i.sourceType))).toBe(false);
    expect(day.body.data.stats.waterMl).toBeGreaterThan(0);
    expect(day.body.data.stats.sleepMinutes).toBeGreaterThan(0);
    const auto = day.body.data.timeline.find((i: any) => i.sourceType === 'task');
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
    // Several kinds of request at once: the clear ones are offered, the unclear one is named, nothing is lost.
    const mixed = (await alice('POST', '/assistant/command', { text: 'Remind me to water the plants at 6 PM and I spent 45 on chalk and add a task to sort the shelf and remind me to ring Ravi' })).body.data;
    expect(mixed.kind).toBe('confirm');
    expect(mixed.items.map((i: any) => i.fields[0].value).join('|')).toMatch(/water the plants.*chalk.*sort the shelf/i);
    expect(mixed.items).toHaveLength(3);
    expect(mixed.warnings.join(' ')).toMatch(/ring Ravi.*What time/);
    const savedAll = (await alice('POST', '/assistant/confirm', { actionToken: mixed.actionToken })).body.data;
    expect(savedAll.kind).toBe('done');
    expect(savedAll.message).toContain('Saved 3 items');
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

  it('shrinks a task to a 2-minute step, counts moves to later days, and brings the full task back', async () => {
    const at = (d: string, t = '18:00') => atLocalTime(d, t, TZ).toISOString();
    const t = (await alice('POST', '/tasks', { title: 'Finish the quarterly report', dueAt: at(today, '23:30'), remind: false })).body.data;
    expect(t).toMatchObject({ rolloverCount: 0, isShrunk: false, originalTitle: null });
    const put = async (body: unknown) => (await alice('PUT', `/tasks/${t.id}`, body)).body.data;
    expect((await put({ dueAt: at(today, '23:45') })).rolloverCount).toBe(0); // same day
    expect((await put({ dueAt: at(addDays(today, 1)) })).rolloverCount).toBe(1);
    expect((await put({ dueAt: at(today, '23:30') })).rolloverCount).toBe(1); // earlier is not a move away
    expect((await put({ dueAt: at(addDays(today, 3)), rolloverCount: 50, isShrunk: true })).rolloverCount).toBe(2); // counters can't be set by hand

    expect((await bob('POST', `/tasks/${t.id}/shrink`, { step: 'x' })).status).toBe(404);
    expect((await bob('POST', `/tasks/${t.id}/restore`)).status).toBe(404);
    expect((await alice('POST', `/tasks/${t.id}/shrink`, { step: '   ' })).status).toBe(400);
    const small = await alice('POST', `/tasks/${t.id}/shrink`, { step: 'Open the report' });
    expect(small.body.data).toMatchObject({ title: 'Open the report', isShrunk: true, originalTitle: 'Finish the quarterly report' });
    // Shrinking again keeps the first full title; search still finds it.
    expect((await alice('POST', `/tasks/${t.id}/shrink`, { step: 'Write one line' })).body.data.originalTitle).toBe('Finish the quarterly report');
    expect((await alice('GET', '/tasks?q=quarterly')).body.data.map((x: any) => x.id)).toContain(t.id);

    await put({ status: 'completed' });
    const labels = async () => (await alice('GET', `/diary/day/${today}`)).body.data.timeline.map((i: any) => i.label);
    expect(await labels()).toContain('Started tiny on “Finish the quarterly report”');
    expect((await alice('POST', `/tasks/${t.id}/shrink`, { step: 'x' })).status).toBe(404); // only open tasks
    const full = await alice('POST', `/tasks/${t.id}/restore`);
    expect(full.body.data).toMatchObject({ title: 'Finish the quarterly report', status: 'pending', isShrunk: false, originalTitle: null, rolloverCount: 0, completedAt: null });
    expect(await labels()).not.toContain('Started tiny on “Finish the quarterly report”');
    await alice('DELETE', `/tasks/${t.id}`);
  });

  it('a 2-minute start on a goal step leaves the step open', async () => {
    const g = (await alice('POST', '/goals', { title: 'Write a book' })).body.data;
    const m = (await alice('POST', `/goals/${g.id}/milestones`, { title: 'Draft chapter one' })).body.data.milestones[0];
    await alice('POST', `/milestones/${m.id}/task`, { when: 'today' });
    const task = (await alice('GET', '/tasks?q=Draft%20chapter%20one')).body.data[0];
    await alice('POST', `/tasks/${task.id}/shrink`, { step: 'Write one sentence' });
    await alice('PUT', `/milestones/${m.id}`, { title: 'Draft chapter 1' });
    const done = (await alice('PUT', `/tasks/${task.id}`, { status: 'completed' })).body.data;
    expect(done).toMatchObject({ title: 'Write one sentence', originalTitle: 'Draft chapter 1' });
    const step = (await alice('GET', '/goals')).body.data.find((x: any) => x.id === g.id).milestones[0];
    expect(step.done).toBe(false);
  });

  it('suggests two tiny steps', async () => {
    const r = await alice('POST', '/tiny-steps', { title: 'Clean the garage' });
    expect(r.status).toBe(200);
    expect(r.body.data.steps).toHaveLength(2);
    expect((await alice('POST', '/tiny-steps', { title: '' })).status).toBe(400);
  });

  it('attaches habits to a moment, and notes a bounce back in the diary', async () => {
    const eve = await signIn(`eve-${run}@example.test`);
    const old = (await eve('POST', '/habits', { name: 'Plain habit' })).body.data;
    expect(old).toMatchObject({ cueType: 'routine', anchorRoutine: null, dayPeriod: null });
    const h = (await eve('POST', '/habits', { name: 'Stretch', anchorRoutine: 'Finish lunch' })).body.data;
    expect(h).toMatchObject({ cueType: 'routine', anchorRoutine: 'Finish lunch', dayPeriod: 'day' });
    const timed = (await eve('PUT', `/habits/${h.id}`, { cueType: 'time', cueTime: '07:00' })).body.data;
    expect(timed).toMatchObject({ cueType: 'time', cueTime: '07:00', anchorRoutine: null, dayPeriod: 'morning' });
    expect((await eve('PUT', `/habits/${h.id}`, { dayPeriod: 'evening' })).body.data).toMatchObject({ cueTime: '07:00', dayPeriod: 'evening' });
    expect((await eve('PUT', `/habits/${h.id}`, { name: 'Stretch well' })).body.data).toMatchObject({ cueTime: '07:00', dayPeriod: 'evening' });
    expect((await eve('POST', '/habits', { name: 'x', dayPeriod: 'noon' })).status).toBe(400);

    const log = (d: string, done = true) => eve('POST', `/habits/${h.id}/logs`, { date: d, done });
    const lines = async (d = today) => (await eve('GET', `/diary/day/${d}`)).body.data.timeline.filter((i: any) => i.sourceType === 'habit').map((i: any) => i.label);
    await log(addDays(today, -2));
    expect(await lines()).toEqual([]);
    // Shrunk habits still use their full name in the diary.
    expect((await bob('POST', `/habits/${h.id}/shrink`, { step: 'x' })).status).toBe(404);
    expect((await eve('POST', `/habits/${h.id}/shrink`, { step: 'One slow stretch' })).body.data).toMatchObject({ name: 'One slow stretch', isShrunk: true, originalName: 'Stretch well' });
    await log(today);
    expect(await lines()).toEqual(['Bounced back on Stretch well after a rest day—rhythm intact.']);
    await log(addDays(today, -1)); // yesterday filled in later: nothing was missed
    expect(await lines()).toEqual([]);
    expect((await eve('POST', `/habits/${h.id}/restore`)).body.data).toMatchObject({ name: 'Stretch well', isShrunk: false, originalName: null });
  });

  it('stacks a habit and shrinks a task through the assistant, only after confirming', async () => {
    const fay = await signIn(`fay-${run}@example.test`);
    const cmd = (await fay('POST', '/assistant/command', { text: 'I want to stretch after evening tea' })).body.data;
    expect(cmd).toMatchObject({ kind: 'confirm', message: 'Shall I stack this?' });
    expect(cmd.preview.fields).toEqual([
      { label: 'Cue', value: 'After evening tea' },
      { label: 'Habit', value: 'Stretch' },
      { label: 'Day period', value: 'Evening' },
    ]);
    expect((await fay('GET', '/habits')).body.data).toEqual([]);
    expect((await fay('POST', '/assistant/confirm', { actionToken: cmd.actionToken })).body.data.message).toContain('Stretch, after evening tea');
    expect((await fay('GET', '/habits')).body.data).toMatchObject([{ name: 'Stretch', anchorRoutine: 'evening tea', dayPeriod: 'evening' }]);
    expect((await fay('POST', '/assistant/command', { text: 'I want to stretch after lunch' })).body.data.warnings).toHaveLength(1);

    const none = (await fay('POST', '/assistant/command', { text: 'Shrink the tax form' })).body.data;
    expect(none.kind).toBe('clarify');
    for (const title of ['Clean the garage', 'Clean the kitchen']) await fay('POST', '/tasks', { title });
    expect((await fay('POST', '/assistant/command', { text: 'Make clean the smaller' })).body.data.kind).toBe('clarify');
    const s = (await fay('POST', '/assistant/command', { text: 'Shrink clean the garage' })).body.data;
    expect(s.preview.fields[0]).toEqual({ label: 'Full task', value: 'Clean the garage' });
    await fay('POST', '/assistant/confirm', { actionToken: s.actionToken });
    expect((await fay('GET', '/tasks?q=garage')).body.data).toMatchObject([{ isShrunk: true, originalTitle: 'Clean the garage', title: s.preview.fields[1].value }]);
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
    // Dismiss one, then clear the inbox; the other user's inbox is untouched.
    expect((await bob('DELETE', `/notifications/${found[0].id}`)).status).toBe(404);
    expect((await alice('DELETE', `/notifications/${found[0].id}`)).status).toBe(204);
    expect((await alice('POST', '/notifications/clear')).status).toBe(200);
    expect((await alice('GET', '/notifications')).body.data).toHaveLength(0);
  }, 120_000);

  it('tracks money: tags, expenses, filters, budgets, summary, CSV and diary', async () => {
    await alice('PUT', '/me/preferences', { currency: 'INR' });
    const food = await alice('POST', '/money/tags', { name: `Food ${run}`, color: '#f97316', emoji: '🍔' });
    expect(food.status).toBe(201);
    const kids = await alice('POST', '/money/tags', { name: `Kids ${run}`, color: '#a855f7' });
    // Tag names are unique per user, case-insensitively.
    expect((await alice('POST', '/money/tags', { name: `food ${run}`, color: '#000000' })).status).toBe(409);

    const at = new Date().toISOString();
    const e1 = await alice('POST', '/money/expenses', { amount: 249.5, description: `Pizza ${run}`, spentAt: at, paymentMethod: 'upi', tagIds: [food.body.data.id, kids.body.data.id] });
    expect(e1.status).toBe(201);
    expect(e1.body.data.tags.map((t: any) => t.name).sort()).toEqual([`Food ${run}`, `Kids ${run}`]);
    await alice('POST', '/money/expenses', { amount: 100, description: `Bus ${run}`, spentAt: at, tagIds: [] });
    expect((await alice('POST', '/money/expenses', { amount: 1.234, description: 'x', spentAt: at })).status).toBe(400);
    expect((await alice('POST', '/money/expenses', { amount: 10, description: 'future', spentAt: new Date(Date.now() + 3 * 86_400_000).toISOString() })).status).toBe(400);

    const byTag = await alice('GET', `/money/expenses?tag=${food.body.data.id}`);
    expect(byTag.body.data.map((e: any) => e.description)).toEqual([`Pizza ${run}`]);
    const untagged = await alice('GET', `/money/expenses?tag=untagged&q=${run}`);
    expect(untagged.body.data.map((e: any) => e.description)).toEqual([`Bus ${run}`]);
    expect(untagged.body.meta.sum).toBe(100);

    await alice('PUT', '/money/budgets', { tagId: food.body.data.id, monthlyLimit: 200 });
    const s = await alice('GET', `/money/summary?month=${today.slice(0, 7)}`);
    expect(s.status).toBe(200);
    expect(s.body.data.total).toBeGreaterThanOrEqual(349.5);
    const foodStat = s.body.data.byTag.find((t: any) => t.tagId === food.body.data.id);
    expect(foodStat).toMatchObject({ total: 249.5, budget: 200, previousToDate: 0 });
    expect(s.body.data.billsOverdue).toBe(0);

    const sug = await alice('GET', `/money/suggest?q=${encodeURIComponent(`Pizz`)}`);
    expect(sug.body.data.some((x: any) => x.description === `Pizza ${run}` && x.tagIds.length === 2)).toBe(true);

    // The export is raw CSV, not a JSON envelope, so fetch it directly.
    const token = (await (await fetch(`${API}/dev/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `alice-${run}@example.test`, name: 'alice' }) })).json()).data.token;
    await fetch(`${API}/me/legal-acceptance`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ version: LEGAL_VERSION }) });
    const csv = await fetch(`${API}/money/export?q=${run}`, { headers: { authorization: `Bearer ${token}` } });
    const csvText = await csv.text();
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csvText).toContain(`Pizza ${run}`);
    expect(csvText).toContain('249.50');

    const day = await alice('GET', `/diary/day/${today}`);
    // Spending shows in the day's summary line (stats), not as one diary entry per expense.
    expect(day.body.data.timeline.some((t: any) => t.sourceType === 'expense')).toBe(false);
    expect(day.body.data.stats.spent).toBeGreaterThanOrEqual(349.5);
    expect(day.body.data.stats.currency).toBe('INR');

    // Deleting a tag keeps the expense, just untagged from it.
    expect((await alice('DELETE', `/money/tags/${kids.body.data.id}`)).status).toBe(204);
    const after = await alice('GET', `/money/expenses?q=Pizza ${run}`);
    expect(after.body.data[0].tags.map((t: any) => t.name)).toEqual([`Food ${run}`]);
  });

  it('pays bills, rolls the due date and keeps a reminder', async () => {
    const due = addDays(today, 5);
    const bill = await alice('POST', '/money/bills', { name: `Rent ${run}`, amount: 15000, frequency: 'monthly', nextDue: due, remindDaysBefore: 2 });
    expect(bill.status).toBe(201);
    const reminders = await alice('GET', '/reminders');
    expect(reminders.body.data.some((r: any) => r.title === `Pay Rent ${run}`)).toBe(true);
    const paid = await alice('POST', `/money/bills/${bill.body.data.id}/pay`, { amount: 14800 });
    expect(paid.status).toBe(200);
    expect(paid.body.data.expense).toMatchObject({ amount: 14800, description: `Rent ${run}`, billId: bill.body.data.id });
    const [y, m, d] = due.split('-').map(Number) as [number, number, number];
    const next = new Date(Date.UTC(y, m, 1));
    const expected = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate())).padStart(2, '0')}`;
    expect(paid.body.data.bill.nextDue).toBe(expected);
    expect((await alice('GET', `/money/summary?month=${today.slice(0, 7)}`)).body.data.billsPaid).toBeGreaterThanOrEqual(1);
    expect((await alice('DELETE', `/money/bills/${bill.body.data.id}`)).status).toBe(204);
    // Past payments stay as expenses.
    const left = await alice('GET', `/money/expenses?q=Rent ${run}`);
    expect(left.body.data).toHaveLength(1);
    expect(left.body.data[0].billId).toBeNull();
    expect((await alice('GET', '/reminders')).body.data.some((r: any) => r.title === `Pay Rent ${run}`)).toBe(false);
  });

  it("keeps each user's money private, including tag ids", async () => {
    const tag = await alice('POST', '/money/tags', { name: `Private ${run}`, color: '#22c55e' });
    const exp = await alice('POST', '/money/expenses', { amount: 999, description: `Secret gift ${run}`, spentAt: new Date().toISOString(), tagIds: [tag.body.data.id] });
    expect((await bob('GET', `/money/expenses?q=${run}`)).body.data).toHaveLength(0);
    expect((await bob('GET', '/money/tags')).body.data.some((t: any) => t.id === tag.body.data.id)).toBe(false);
    expect((await bob('PUT', `/money/expenses/${exp.body.data.id}`, { amount: 1 })).status).toBe(404);
    expect((await bob('DELETE', `/money/tags/${tag.body.data.id}`)).status).toBe(404);
    // Bob can't attach Alice's tag id to his own expense or budget (FKs alone would allow it; RLS re-check doesn't).
    expect((await bob('POST', '/money/expenses', { amount: 5, description: 'mine', spentAt: new Date().toISOString(), tagIds: [tag.body.data.id] })).status).toBe(400);
    expect((await bob('PUT', '/money/budgets', { tagId: tag.body.data.id, monthlyLimit: 10 })).status).toBe(400);
    expect((await bob('GET', '/search?q=Secret gift')).body.data.some((r: any) => r.type === 'expense')).toBe(false);
    const bs = await bob('GET', `/money/summary?month=${today.slice(0, 7)}`);
    expect(bs.body.data.total).toBe(0);
  });

  it('logs spending through the assistant with confirmation', async () => {
    await alice('POST', '/money/tags', { name: `Groceries${run}`, color: '#22c55e' });
    const r = await alice('POST', '/assistant/command', { text: `I spent 320 on groceries${run} via UPI` });
    expect(r.body.data.kind).toBe('confirm');
    const fields = Object.fromEntries(r.body.data.preview.fields.map((f: any) => [f.label, f.value]));
    expect(fields.Tags).toBe(`Groceries${run}`);
    expect(fields['Paid by']).toBe('UPI');
    const done = await alice('POST', '/assistant/confirm', { actionToken: r.body.data.actionToken });
    expect(done.body.data.kind).toBe('done');
    const q = await alice('POST', '/assistant/command', { text: `how much did I spend on groceries${run} this month` });
    expect(q.body.data.message).toContain('320');
  });

  it('track rituals: water, breathing, sleep hours, meals on time and movement', async () => {
    const eve = await signIn(`eve-${run}@example.test`);
    let d = (await eve('GET', `/rituals?date=${today}`)).body.data;
    expect(d).toMatchObject({ water: { glasses: 0 }, meditation: { minutes: 0 }, sleep: { minutes: null }, move: { walk: 0, exercise: 0, goal: 30 } });
    await eve('POST', '/rituals/water', { date: today, delta: 1 });
    d = (await eve('POST', '/rituals/water', { date: today, delta: 1 })).body.data;
    expect(d.water).toMatchObject({ glasses: 2, totalMl: 500 });
    d = (await eve('POST', '/rituals/water', { date: today, delta: -1 })).body.data;
    expect(d.water.glasses).toBe(1);
    d = (await eve('POST', '/rituals/minutes', { date: today, kind: 'meditation', minutes: 3 })).body.data;
    expect(d.meditation).toEqual({ minutes: 3, sessions: 1 });
    d = (await eve('PUT', '/rituals/sleep', { date: today, minutes: 450 })).body.data;
    expect(d.sleep.minutes).toBe(450);
    expect(d.sleep.week).toHaveLength(7);
    await eve('POST', '/rituals/minutes', { date: today, kind: 'walk', minutes: 10 });
    d = (await eve('POST', '/rituals/minutes', { date: today, kind: 'exercise', minutes: 15 })).body.data;
    expect(d.move).toMatchObject({ walk: 10, exercise: 15 });
    d = (await eve('POST', '/rituals/minutes/undo', { date: today, kind: 'move' })).body.data;
    expect(d.move).toMatchObject({ walk: 10, exercise: 0 });
    // A past day's meal is logged at the usual time, so it counts as on time.
    const yesterday = addDays(today, -1);
    d = (await eve('PUT', '/rituals/meal', { date: yesterday, meal: 'lunch', eaten: true })).body.data;
    expect(d.meals.find((m: any) => m.meal === 'lunch')).toMatchObject({ target: '13:00', onTime: true });
    expect((await eve('PUT', '/rituals/meal', { date: addDays(today, 1), meal: 'lunch', eaten: true })).status).toBe(400);
    // It all feeds the diary's day summary, and nobody else sees it.
    const stats = (await eve('GET', `/diary/day/${today}`)).body.data.stats;
    expect(stats).toMatchObject({ meditationMinutes: 3, activeMinutes: 10, sleepMinutes: 450, waterMl: 250 });
    expect((await bob('GET', `/rituals?date=${today}`)).body.data.meditation.minutes).toBe(0);

    // The sleep clock: bed 11 PM the evening before → up 6:30, stored as one exact night.
    const night = (await eve('PUT', '/rituals/sleep-window', { date: yesterday, bed: '23:00', wake: '06:30' })).body.data;
    expect(night.sleep).toMatchObject({ minutes: 450, bed: '23:00', wake: '06:30' });
    // Moving it replaces that night instead of adding a second one.
    const moved = (await eve('PUT', '/rituals/sleep-window', { date: yesterday, bed: '00:15', wake: '07:00' })).body.data;
    expect(moved.sleep).toMatchObject({ minutes: 405, bed: '00:15', wake: '07:00' });
    expect((await eve('GET', `/diary/day/${yesterday}`)).body.data.stats.sleepMinutes).toBe(405);
    const cleared = (await eve('PUT', '/rituals/sleep-window', { date: yesterday, bed: null, wake: null })).body.data;
    expect(cleared.sleep).toMatchObject({ minutes: null, bed: null, wake: null });
  });

  it('goal steps can be planned as tasks, and finishing either finishes both', async () => {
    const dan = await signIn(`dan-${run}@example.test`);
    const g = await dan('POST', '/goals', { title: `Get fit ${run}`, description: 'energy' });
    let goal = (await dan('POST', `/goals/${g.body.data.id}/milestones`, { title: 'Buy shoes' })).body.data;
    const step = goal.milestones[0];
    expect(step.task).toBeNull();
    goal = (await dan('POST', `/milestones/${step.id}/task`, { when: 'today' })).body.data;
    const planned = goal.milestones[0].task;
    expect(planned).toMatchObject({ id: expect.any(String) });
    expect(localDate(new Date(planned.dueAt), TZ)).toBe(today);
    // Planning again moves the same task instead of making a duplicate.
    goal = (await dan('POST', `/milestones/${step.id}/task`, { when: 'someday' })).body.data;
    expect(goal.milestones[0].task).toEqual({ id: planned.id, dueAt: null });
    expect((await dan('GET', '/tasks?status=pending')).body.data.filter((t: any) => t.title === 'Buy shoes')).toHaveLength(1);
    // Completing the task finishes the step…
    await dan('PUT', `/tasks/${planned.id}`, { status: 'completed' });
    goal = (await dan('GET', '/goals')).body.data[0];
    expect(goal.milestones[0]).toMatchObject({ done: true, task: null });
    // …and finishing a step finishes its task.
    goal = (await dan('POST', `/goals/${g.body.data.id}/milestones`, { title: 'Run 2 km' })).body.data;
    const second = goal.milestones.find((m: any) => m.title === 'Run 2 km');
    goal = (await dan('POST', `/milestones/${second.id}/task`, { when: 'someday' })).body.data;
    const taskId = goal.milestones.find((m: any) => m.id === second.id).task.id;
    await dan('PUT', `/milestones/${second.id}`, { done: true });
    expect((await dan('GET', '/tasks?status=completed')).body.data.some((t: any) => t.id === taskId)).toBe(true);
  });

  it('focus sessions are saved per task, counted per day, and cannot claim time that did not pass', async () => {
    const fay = await signIn(`fay-${run}@example.test`);
    const other = await signIn(`gus-${run}@example.test`);
    const task = (await fay('POST', '/tasks', { title: `Write essay ${run}` })).body.data;
    const startedAt = new Date(Date.now() - 26 * 60_000).toISOString();
    const saved = await fay('POST', '/focus/sessions', { taskId: task.id, technique: 'pomodoro', plannedMinutes: 25, focusedMinutes: 25, completed: true, startedAt });
    expect(saved.status).toBe(201);
    expect(saved.body.data).toMatchObject({ taskId: task.id, taskTitle: `Write essay ${run}`, technique: 'pomodoro', focusedMinutes: 25, completed: true });
    await fay('POST', '/focus/sessions', { technique: 'plant', plannedMinutes: 20, focusedMinutes: 7, completed: false, startedAt });
    const focusDate = localDate(new Date(startedAt), TZ);
    const d = (await fay('GET', `/focus?date=${focusDate}`)).body.data;
    expect(d).toMatchObject({ date: focusDate, focusedMinutes: 32, completed: 1 });
    expect(d.sessions).toHaveLength(2);
    // The week view counts only plants grown to the end (the one above was stopped early).
    expect((await fay('GET', `/focus/days?from=${focusDate}&to=${focusDate}`)).body.data).toEqual([{ date: focusDate, focusedMinutes: 32, sessions: 2, completed: 1, plants: 0 }]);
    // Guards: more focus than elapsed time, a future start, another user's task, an unknown technique.
    expect((await fay('POST', '/focus/sessions', { technique: 'candle', plannedMinutes: 30, focusedMinutes: 30, completed: true, startedAt: new Date(Date.now() - 5 * 60_000).toISOString() })).status).toBe(400);
    expect((await fay('POST', '/focus/sessions', { technique: 'candle', plannedMinutes: 30, focusedMinutes: 0, completed: false, startedAt: new Date(Date.now() + 3600_000).toISOString() })).status).toBe(400);
    expect((await other('POST', '/focus/sessions', { taskId: task.id, technique: 'candle', plannedMinutes: 30, focusedMinutes: 0, completed: false, startedAt })).status).toBe(404);
    expect((await fay('POST', '/focus/sessions', { technique: 'juggling', plannedMinutes: 30, focusedMinutes: 0, completed: false, startedAt })).status).toBe(400);
    // Other people never see your sessions.
    expect((await other('GET', `/focus?date=${focusDate}`)).body.data.sessions).toHaveLength(0);
  });

  it('body & food: targets from height and weight, one-tap foods, and logs that keep their own numbers', async () => {
    const hal = await signIn(`hal-${run}@example.test`);
    const ivy = await signIn(`ivy-${run}@example.test`);
    let d = (await hal('GET', '/body')).body.data;
    expect(d).toMatchObject({ profile: null, targets: null, bmi: null, intake: { kcal: 0, proteinG: 0, fiberG: 0 } });

    // Height alone isn't enough for targets; a weight completes them.
    d = (await hal('PUT', '/body/profile', { heightCm: 175, sex: 'male', birthYear: Number(today.slice(0, 4)) - 30, activity: 'moderate', goal: 'maintain' })).body.data;
    expect(d.targets).toBeNull();
    d = (await hal('PUT', '/body/weight', { date: today, weightKg: 70 })).body.data;
    expect(d.weight.latest).toEqual({ date: today, kg: 70 });
    expect(d.targets).toMatchObject({ calories: 2550, proteinG: 70, fiberG: 36, suggested: { waterMl: 2500 }, custom: { calories: false } });
    expect(d.bmi).toEqual({ value: 22.9, band: 'healthy' });
    // Logging the same day again replaces the weight.
    d = (await hal('PUT', '/body/weight', { date: today, weightKg: 70.44 })).body.data;
    expect(d.weight.history.filter((w: any) => w.date === today)).toEqual([{ date: today, kg: 70.4 }]);

    // A new food is saved to "my foods" and logged; the second time it's one tap.
    d = (await hal('POST', '/food-logs', { date: today, meal: 'lunch', servings: 2, food: { name: `Dal ${run}`, portion: '1 bowl', emoji: '🍲', kcal: 180, proteinG: 9, fiberG: 4 } })).body.data;
    expect(d.intake).toMatchObject({ kcal: 360, proteinG: 18, fiberG: 8 });
    const dal = d.foods.find((f: any) => f.name === `Dal ${run}`);
    expect(dal).toMatchObject({ portion: '1 bowl', uses: 1 });
    d = (await hal('POST', '/food-logs', { date: today, meal: 'dinner', foodId: dal.id })).body.data;
    expect(d.intake.kcal).toBe(540);
    expect(d.foods.find((f: any) => f.id === dal.id).uses).toBe(2);
    const dinner = d.logs.find((l: any) => l.meal === 'dinner');
    d = (await hal('PUT', `/food-logs/${dinner.id}`, { servings: 0.5 })).body.data;
    expect(d.intake).toMatchObject({ kcal: 450, proteinG: 22.5, fiberG: 10 });
    // Editing the food later never rewrites what was already logged.
    d = (await hal('PUT', `/foods/${dal.id}`, { kcal: 200 })).body.data;
    expect(d.intake.kcal).toBe(450);

    // Your own target wins until you clear it.
    d = (await hal('PUT', '/body/profile', { caloriesTarget: 2000 })).body.data;
    expect(d.targets).toMatchObject({ calories: 2000, custom: { calories: true }, suggested: { calories: 2550 } });
    d = (await hal('PUT', '/body/profile', { caloriesTarget: null })).body.data;
    expect(d.targets.calories).toBe(2550);

    // "Describe it": your own foods are matched first, with amounts read from the text.
    const est = (await hal('POST', '/food-estimate', { text: `2 bowls of dal ${run}, zzqq ${run}` })).body.data;
    expect(est.items[0]).toMatchObject({ match: 'my-food', foodId: dal.id, servings: 2, kcal: 200 });
    expect(est.items[1]).toMatchObject({ match: 'none', kcal: 0 });
    if (!est.ai.available) expect(est.ai.note).toMatch(/Azure OpenAI/);
    expect((await hal('POST', '/food-estimate', { text: '   ' })).status).toBe(400);
    // …and a checked meal is logged in one go.
    const before = d.intake.kcal;
    d = (await hal('POST', '/food-logs/batch', { date: today, meal: 'snack', items: [{ foodId: dal.id, servings: 1 }, { food: { name: `Pav bhaji ${run}`, kcal: 400, proteinG: 10, fiberG: 6, source: 'AI estimate' } }] })).body.data;
    expect(d.intake.kcal).toBe(before + 200 + 400);
    expect(d.foods.find((f: any) => f.name === `Pav bhaji ${run}`)).toMatchObject({ source: 'AI estimate', uses: 1 });
    expect((await hal('POST', '/food-logs/batch', { date: today, meal: 'snack', items: [] })).status).toBe(400);
    for (const l of d.logs.filter((x: any) => x.meal === 'snack')) d = (await hal('DELETE', `/food-logs/${l.id}`)).body.data ?? d;

    // Guards and isolation.
    expect((await hal('PUT', '/body/weight', { date: addDays(today, 2), weightKg: 70 })).status).toBe(400);
    expect((await hal('POST', '/food-logs', { date: today, meal: 'lunch' })).status).toBe(400);
    expect((await ivy('POST', '/food-logs', { date: today, meal: 'lunch', foodId: dal.id })).status).toBe(404);
    expect((await ivy('GET', '/body')).body.data).toMatchObject({ profile: null, logs: [], foods: [] });

    d = (await hal('DELETE', `/food-logs/${dinner.id}`)).body.data;
    expect(d.intake.kcal).toBe(360);
  });

  it('water follows your weight and your glass size; target weight and the last 7 days come back', async () => {
    const hal = await signIn(`wren-${run}@example.test`);
    const today = (await hal('GET', '/rituals')).body.data.date as string;
    // Before any weigh-in the goal is the stored default.
    expect((await hal('GET', '/me')).body.data.preferences).toMatchObject({ waterGoalAuto: true, waterGoalMl: 2500 });
    await hal('PUT', '/body/profile', { heightCm: 172, goal: 'maintain' });
    await hal('PUT', '/body/weight', { date: today, weightKg: 80 });
    await hal('POST', '/food-logs', { date: today, meal: 'lunch', food: { name: `Rice ${run}`, kcal: 350, proteinG: 7, fiberG: 2 } });
    // 80 kg × 35 ml = 2.8 L → 2,750 ml (nearest 250), counted in glasses of your size.
    let me = (await hal('GET', '/me')).body.data.preferences;
    expect(me).toMatchObject({ waterGoalAuto: true, waterGoalMl: 2750, glassMl: 250 });
    me = (await hal('PUT', '/me/preferences', { glassMl: 300 })).body.data;
    let r = (await hal('GET', `/rituals?date=${today}`)).body.data;
    expect(r.water).toMatchObject({ glassMl: 300, goalMl: 2750, goalGlasses: 10, goalAuto: true });
    const before = r.water.totalMl;
    r = (await hal('POST', '/rituals/water', { date: today, delta: 1 })).body.data;
    expect(r.water.totalMl).toBe(before + 300);
    r = (await hal('POST', '/rituals/water', { date: today, delta: -1 })).body.data;
    expect(r.water.totalMl).toBe(before);
    // Setting your own goal stops it following your weight; you can switch back.
    me = (await hal('PUT', '/me/preferences', { waterGoalMl: 3000 })).body.data;
    expect(me).toMatchObject({ waterGoalMl: 3000, waterGoalAuto: false });
    me = (await hal('PUT', '/me/preferences', { waterGoalAuto: true, glassMl: 250 })).body.data;
    expect(me).toMatchObject({ waterGoalMl: 2750, waterGoalAuto: true, glassMl: 250 });
    expect((await hal('PUT', '/me/preferences', { glassMl: 20 })).status).toBe(400);

    let d = (await hal('PUT', '/body/profile', { goal: 'lose', targetWeightKg: 65 })).body.data;
    expect(d.profile).toMatchObject({ goal: 'lose', targetWeightKg: 65 });
    expect(d.glassMl).toBe(250);
    expect(d.recent).toHaveLength(7);
    expect(d.recent.at(-1)).toMatchObject({ date: today, foodLogged: true });
    d = (await hal('PUT', '/body/profile', { goal: 'maintain', targetWeightKg: null })).body.data;
    expect(d.profile).toMatchObject({ goal: 'maintain', targetWeightKg: null });
    expect((await hal('PUT', '/body/profile', { targetWeightKg: 5 })).status).toBe(400);
  });

  it('goals keep a note from future me, and editing other fields leaves it alone', async () => {
    const erin = await signIn(`erin-${run}@example.test`);
    const g = await erin('POST', '/goals', { title: `Half marathon ${run}`, futureNote: 'You did it — remember the first 2 km?' });
    expect(g.status).toBe(201);
    expect(g.body.data.futureNote).toBe('You did it — remember the first 2 km?');
    const renamed = await erin('PUT', `/goals/${g.body.data.id}`, { title: `Half marathon ${run}!` });
    expect(renamed.body.data.futureNote).toBe('You did it — remember the first 2 km?');
    const cleared = await erin('PUT', `/goals/${g.body.data.id}`, { futureNote: null });
    expect(cleared.body.data.futureNote).toBeNull();
    expect((await erin('POST', '/goals', { title: 'x', futureNote: 'a'.repeat(1001) })).status).toBe(400);
  });

  it('saved to try: links and ideas, days from the note, safe previews, tasks, suggestions and the assistant', async () => {
    const sky = await signIn(`sky-${run}@example.test`);
    const other = await signIn(`rook-${run}@example.test`);
    const tomorrow = addDays(today, 1);

    // A plain idea: the title comes from the note, the day and time from its words.
    let r = await sky('POST', '/saved', { note: 'Paneer tikka recipe. Try it tomorrow evening', tags: ['recipe', '#Recipe', 'dinner'] });
    expect(r.status).toBe(201);
    const idea = r.body.data;
    expect(idea).toMatchObject({ title: 'Paneer tikka recipe', tryOn: tomorrow, tryAt: '19:00', status: 'to_try', tags: ['recipe', 'dinner'], url: null, site: null });

    // A link to a private address is saved, but never fetched for a preview.
    r = await sky('POST', '/saved', { url: 'http://127.0.0.1:7071/api/health', note: 'local' });
    expect(r.body.data).toMatchObject({ site: 'web', thumbnailUrl: null, title: '127.0.0.1/api/health' });
    const local = r.body.data;
    expect((await sky('POST', '/saved/preview', { url: 'http://169.254.169.254/latest/meta-data/' })).body.data).toMatchObject({ title: null, thumbnailUrl: null });
    expect((await sky('POST', '/saved/preview', { url: 'ftp://example.com/x' })).status).toBe(400);
    expect((await sky('POST', '/saved', {})).status).toBe(400);
    expect((await sky('POST', '/saved', { url: 'javascript:alert(1)' })).status).toBe(400);

    // Suggestions for tomorrow: the one saved for that day first.
    const ideas = (await sky('GET', `/saved/ideas?date=${tomorrow}`)).body.data;
    expect(ideas[0]).toMatchObject({ id: idea.id, reason: 'for_day', tryAt: '19:00' });

    // Plan My Day for tomorrow offers it too.
    const plan = (await sky('POST', '/assistant/plan-day', { date: tomorrow })).body.data;
    expect(plan.ideas.map((i: any) => i.id)).toContain(idea.id);

    // "Add to tasks": due (and slotted) on its day; finishing the task marks the idea tried.
    r = await sky('POST', `/saved/${idea.id}/task`, {});
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'planned', task: { status: 'pending' } });
    const taskId = r.body.data.taskId;
    const tasks = (await sky('GET', '/tasks?status=pending')).body.data;
    expect(tasks.find((t: any) => t.id === taskId)).toMatchObject({ title: 'Try: Paneer tikka recipe' });
    expect(tasks.find((t: any) => t.id === taskId).scheduledStart).toBeTruthy();
    expect((await sky('GET', `/saved/ideas?date=${tomorrow}`)).body.data.map((i: any) => i.id)).not.toContain(idea.id);
    await sky('PUT', `/tasks/${taskId}`, { status: 'completed' });
    let list = (await sky('GET', '/saved')).body.data;
    expect(list.find((i: any) => i.id === idea.id)).toMatchObject({ status: 'tried' });
    await sky('PUT', `/tasks/${taskId}`, { status: 'pending' });
    list = (await sky('GET', '/saved?status=planned')).body.data;
    expect(list.map((i: any) => i.id)).toEqual([idea.id]);
    // Deleting the task leaves the idea to try again.
    await sky('DELETE', `/tasks/${taskId}`);
    expect((await sky('GET', '/saved?status=to_try')).body.data.map((i: any) => i.id)).toContain(idea.id);

    // Edit, filter by tag, delete.
    r = await sky('PUT', `/saved/${local.id}`, { title: 'My local link', tags: ['learn'], tryOn: null });
    expect(r.body.data).toMatchObject({ title: 'My local link', tags: ['learn'], tryOn: null });
    expect((await sky('GET', '/saved?tag=LEARN')).body.data.map((i: any) => i.id)).toEqual([local.id]);
    expect((await sky('PUT', `/saved/${local.id}`, { title: '' })).status).toBe(400);

    // The assistant saves a link (after you confirm) and answers what's saved.
    const cmd = (await sky('POST', '/assistant/command', { text: 'save https://example.com/blog/pasta try this saturday #recipe' })).body.data;
    expect(cmd.kind).toBe('confirm');
    expect(JSON.stringify(cmd.preview)).toContain('example.com/blog/pasta');
    const done = (await sky('POST', '/assistant/confirm', { actionToken: cmd.actionToken })).body.data;
    expect(done.kind).toBe('done');
    const saved = (await sky('GET', '/saved')).body.data.find((i: any) => i.url === 'https://example.com/blog/pasta');
    expect(saved).toMatchObject({ tags: ['recipe'], note: 'try this saturday', site: 'web' });
    expect(saved.tryOn).toBeTruthy();
    const q = (await sky('POST', '/assistant/command', { text: 'what did I save to try?' })).body.data;
    expect(q.kind).toBe('answer');
    expect(q.message).toContain('Paneer tikka recipe');

    // Private to each user.
    expect((await other('GET', '/saved')).body.data).toEqual([]);
    expect((await other('PUT', `/saved/${local.id}`, { title: 'x' })).status).toBe(404);
    expect((await other('POST', `/saved/${local.id}/task`, {})).status).toBe(404);
    expect((await sky('DELETE', `/saved/${local.id}`)).status).toBe(204);
  });

  it('tasks: remind me, at most 3 must-dos, and partial updates keep other fields', async () => {
    const carol = await signIn(`carol-${run}@example.test`);
    const due = new Date(Date.now() + 2 * 3600_000).toISOString();
    const t = await carol('POST', '/tasks', { title: `Call bank ${run}`, dueAt: due, remind: true, priority: 'high' });
    expect(t.status).toBe(201);
    expect(t.body.data.remind).toBe(true);
    // The task's reminder exists, linked to it.
    const rems = (await carol('GET', '/reminders')).body.data.filter((r: any) => r.taskId === t.body.data.id);
    expect(rems).toHaveLength(1);
    // A partial update must not reset priority or the reminder (Zod defaults used to leak in).
    const renamed = await carol('PUT', `/tasks/${t.body.data.id}`, { title: `Call the bank ${run}` });
    expect(renamed.body.data).toMatchObject({ priority: 'high', remind: true, status: 'pending' });
    expect((await carol('GET', '/reminders')).body.data.find((r: any) => r.taskId === t.body.data.id).title).toBe(`Call the bank ${run}`);
    // Completing removes the reminder.
    await carol('PUT', `/tasks/${t.body.data.id}`, { status: 'completed' });
    expect((await carol('GET', '/reminders')).body.data.some((r: any) => r.taskId === t.body.data.id)).toBe(false);
    // "Remind me" needs a time.
    expect((await carol('POST', '/tasks', { title: 'No time', remind: true })).status).toBe(400);

    for (const n of [1, 2, 3]) expect((await carol('POST', '/tasks', { title: `Must ${n}`, isTopPriority: true })).status).toBe(201);
    const fourth = await carol('POST', '/tasks', { title: 'Must 4', isTopPriority: true });
    expect(fourth.status).toBe(409);
    const plain = await carol('POST', '/tasks', { title: 'Plain' });
    expect((await carol('PUT', `/tasks/${plain.body.data.id}`, { isTopPriority: true })).status).toBe(409);
  });

  it('support: private threads, team replies with a notification, reopening, and no access for others', async () => {
    const uma = await signIn(`uma-${run}@example.test`);
    const other = await signIn(`vic-${run}@example.test`);
    const team = await signIn('support@example.test'); // listed in SUPPORT_OPERATOR_IDS
    expect((await uma('GET', '/me')).body.data.capabilities).toMatchObject({ support: true, supportTeam: false });
    expect((await team('GET', '/me')).body.data.capabilities.supportTeam).toBe(true);

    expect((await uma('POST', '/support/requests', { topic: 'nope', subject: 'Hello', message: 'x' })).status).toBe(400);
    const c = await uma('POST', '/support/requests', { topic: 'refund', subject: `Refund ${run}`, message: 'Paid twice <b>please</b>' });
    expect(c.status).toBe(201);
    const { id, ref } = c.body.data;
    expect(ref).toBeGreaterThan(1000);
    expect(c.body.data).toMatchObject({ status: 'waiting', unread: false });

    // Nobody else can see it, write to it or close it; only the team reaches the inbox.
    expect((await other('GET', '/support/requests')).body.data).toEqual([]);
    expect((await other('GET', `/support/requests/${id}`)).status).toBe(404);
    expect((await other('POST', `/support/requests/${id}/messages`, { message: 'hi' })).status).toBe(404);
    expect((await other('POST', `/support/requests/${id}/read`)).status).toBe(404);
    expect((await other('POST', `/support/requests/${id}/close`)).status).toBe(404);
    for (const who of [uma, other]) {
      expect((await who('GET', '/support/team/requests')).status).toBe(403);
      expect((await who('GET', `/support/team/requests/${id}`)).status).toBe(403);
      expect((await who('POST', `/support/team/requests/${id}/messages`, { message: 'fake reply' })).status).toBe(403);
      expect((await who('POST', `/support/team/requests/${id}/close`)).status).toBe(403);
    }
    // Even the team can't use the user's routes to read someone else's thread.
    expect((await team('GET', `/support/requests/${id}`)).status).toBe(404);

    // The team is told once, sees who asked, and replies.
    await uma('POST', `/support/requests/${id}/messages`, { message: 'One more detail' });
    const alerts = (await team('GET', '/notifications')).body.data.filter((n: any) => n.link === `/support/team/${id}`);
    expect(alerts).toHaveLength(1);
    expect((await team('GET', '/support/team/requests')).body.data.find((r: any) => r.id === id)).toMatchObject({ userEmail: `uma-${run}@example.test` });
    const seen = (await team('GET', `/support/team/requests/${id}`)).body.data;
    expect(seen.messages.map((m: any) => m.body)).toEqual(['Paid twice <b>please</b>', 'One more detail']);
    expect(seen.orders).toEqual([]);
    expect(seen).not.toHaveProperty('userId');
    expect((await team('POST', `/support/team/requests/${id}/messages`, { message: 'Refunded' })).status).toBe(201);

    // The user gets a notification that opens the thread; reading clears it.
    const note = async () => (await uma('GET', '/notifications')).body.data.find((n: any) => n.link === `/support/${id}`);
    expect(await note()).toMatchObject({ kind: 'system', readAt: null });
    const mine = (await uma('GET', `/support/requests/${id}`)).body.data;
    expect(mine).toMatchObject({ status: 'answered', unread: true });
    expect(mine.messages.at(-1)).toMatchObject({ sender: 'team', body: 'Refunded' });
    expect((await uma('POST', `/support/requests/${id}/read`)).status).toBe(204);
    expect((await note()).readAt).toBeTruthy();
    expect((await uma('GET', '/support/requests')).body.data[0].unread).toBe(false);

    // Closing, then writing again, puts it back in the queue and alerts the team again.
    expect((await uma('POST', `/support/requests/${id}/close`)).status).toBe(204);
    expect((await uma('POST', `/support/requests/${id}/messages`, { message: 'Not arrived yet' })).body.data.status).toBe('waiting');
    expect((await team('GET', '/notifications')).body.data.filter((n: any) => n.link === `/support/team/${id}`)).toHaveLength(2);

    // It is part of the person's export.
    expect((await uma('POST', '/me/export', { confirm: 'EXPORT' })).body.support_messages).toHaveLength(4);
    expect((await team('POST', `/support/team/requests/${id}/close`)).status).toBe(204);
  });

  it('admin view: only for admins, searchable, without planner content, and visits are recorded', async () => {
    const email = `zed-${run}@example.test`;
    const zed = await signIn(email);
    const admin = await signIn('admin@example.test'); // listed in ADMIN_USER_IDS
    const team = await signIn('support@example.test'); // answers support, but is not an admin
    await zed('POST', '/tasks', { title: `Private plan ${run}` });
    const id = (await zed('GET', '/me')).body.data.profile.id;

    for (const who of [zed, team]) {
      expect((await who('GET', '/me')).body.data.capabilities.admin).toBe(false);
      expect((await who('GET', '/manage/overview')).status).toBe(403);
      expect((await who('GET', '/manage/attention')).status).toBe(403);
      expect((await who('POST', '/manage/users/search', {})).status).toBe(403);
      expect((await who('GET', `/manage/users/${id}`)).status).toBe(403);
    }
    expect((await fetch(`${API}/manage/overview`)).status).toBe(401);

    expect((await admin('GET', '/me')).body.data.capabilities).toMatchObject({ admin: true, supportTeam: false });
    const o = (await admin('GET', '/manage/overview')).body.data;
    expect(o.users.total).toBeGreaterThanOrEqual(3);
    expect(o.paying.total).toBe(o.paying.byPlan.founding + o.paying.byPlan.base + o.paying.byPlan.ai_premium);

    const find = async (body: unknown) => (await admin('POST', '/manage/users/search', body)).body.data;
    const hit = await find({ q: email.toUpperCase(), plan: 'free', whatsapp: 'off' });
    expect(hit).toMatchObject({ total: 1, users: [{ id, email, plan: 'free', planActive: true, whatsapp: 'none' }] });
    expect((await find({ q: email, plan: 'paying' })).total).toBe(0);
    expect((await find({ q: email, expiringDays: 30, sort: 'expiry' })).total).toBe(0);
    expect((await find({ q: '%' + run })).total).toBe(0); // plain text, not a pattern
    expect((await admin('POST', '/manage/users/search', { plan: 'gold' })).status).toBe(400);
    expect((await admin('GET', '/manage/attention')).status).toBe(200);

    const first = await admin('GET', `/manage/users/${id}`);
    expect(first.status).toBe(200);
    expect(JSON.stringify(first.body)).not.toContain('Private plan');
    // A refresh is not a second visit.
    const again = (await admin('GET', `/manage/users/${id}`)).body.data;
    expect(again.views).toHaveLength(1);
    expect(again.views[0].by).toBe('admin@example.test');
    expect((await admin('GET', '/manage/users/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('receipt scan limits: only admins set them, and they apply straight away', async () => {
    const user = await signIn(`scan-${run}@example.test`);
    const admin = await signIn('admin@example.test');
    const defaults = { free: 5, founding: 30, base: 30, ai_premium: 30 };
    expect((await user('GET', '/manage/scan-limits')).status).toBe(403);
    expect((await user('PUT', '/manage/scan-limits', { ...defaults, free: 999 })).status).toBe(403);
    try {
      const set = await admin('PUT', '/manage/scan-limits', { ...defaults, free: 7 });
      expect(set.body.data).toMatchObject({ limits: { ...defaults, free: 7 }, defaults, updatedBy: 'admin@example.test' });
      expect((await user('GET', '/billing/ai-usage')).body.data.scans).toEqual({ used: 0, limit: 7, left: 7 });
      expect((await admin('PUT', '/manage/scan-limits', { ...defaults, free: 50 })).status).toBe(200);
      // A scan is also an AI request, and Free has 20 of those.
      expect((await user('GET', '/billing/ai-usage')).body.data.scans).toEqual({ used: 0, limit: 50, left: 20 });
      for (const bad of [{ free: 5 }, { ...defaults, base: -1 }, { ...defaults, base: 2.5 }]) expect((await admin('PUT', '/manage/scan-limits', bad)).status).toBe(400);
    } finally {
      await admin('PUT', '/manage/scan-limits', defaults);
    }
  });
});
