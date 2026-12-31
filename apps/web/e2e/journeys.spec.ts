import { expect, test, type Page } from '@playwright/test';

const run = Math.random().toString(36).slice(2, 7);

async function signIn(page: Page, who = `e2e-${run}`) {
  await page.goto('/login');
  await page.getByLabel('Your name').fill('Sam');
  await page.getByLabel('Email').fill(`${who}@example.test`);
  await page.getByLabel(/I agree to the Dayvune Terms of Service/).check();
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening|night), Sam/ })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test('sign in and land on Today', async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'To do today' })).toBeVisible();
  // A new account takes on the device's time zone (it starts in UTC).
  const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  await expect(page.getByText(zone, { exact: true }).first()).toBeVisible();
  // The big animated mood card sits on Today in morning/day views.
  await page.goto('/today?mode=day');
  await expect(page.getByRole('heading', { name: 'How are you feeling?' })).toBeVisible();
  await page.goto('/today?mode=evening');
  await expect(page.getByRole('heading', { name: 'How was today?' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'How did you sleep?' })).toHaveCount(0);
  // The simplified planner has five sections (plus the focus zone) and no streak counters.
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(['Today', 'Plan', 'Saved to try', 'Focus zone', 'Track', 'Money', 'Journal', 'Upgrade', 'Settings']);
  // Zero-guilt copy ("No streaks to keep.") is allowed; streak counters/fire are not.
  await expect(page.getByText(/🔥|streak/i).filter({ hasNotText: /no streaks to keep/i })).toHaveCount(0);
  await expect(page.getByText(/\d+\s*-?\s*day streak|streak:?\s*\d+/i)).toHaveCount(0);
});

test('add a task for today from Today, and see it persist in Plan', async ({ page }) => {
  await signIn(page);
  await page.getByLabel('New task for today').fill(`Plan trip ${run}`);
  await page.getByRole('button', { name: 'Add task for today' }).click();
  await expect(page.getByText(`Plan trip ${run}`).first()).toBeVisible();
  await page.goto('/plan/tasks');
  await expect(page.getByText(`Plan trip ${run}`).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(`Plan trip ${run}`).first()).toBeVisible();
});

test('focus on a task: pick a technique, pause, resume and end', async ({ page }) => {
  await signIn(page);
  await page.getByLabel('New task for today').fill(`Revise notes ${run}`);
  await page.getByRole('button', { name: 'Add task for today' }).click();
  await page.goto('/plan/tasks');
  await page.getByRole('link', { name: `Focus on “Revise notes ${run}”` }).first().click();
  await expect(page).toHaveURL(/\/focus\?task=/);
  await expect(page.getByRole('radio', { name: new RegExp(`Revise notes ${run}`) })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: /Hourglass/ }).click();
  await page.getByRole('radio', { name: '15 min' }).click();
  await page.getByRole('button', { name: /Start hourglass/ }).click();
  await expect(page.getByText(/Hourglass · Focus/i)).toBeVisible();
  await expect(page.getByText(/^14:5\d$/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText(/Paused/)).toBeVisible();
  // The session keeps going while you use the rest of the app.
  await page.goto('/plan');
  await expect(page.getByRole('link', { name: /Back to the focus zone/ })).toBeVisible();
  await page.getByRole('link', { name: /Back to the focus zone/ }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByRole('button', { name: 'End' }).click();
  await page.getByRole('button', { name: 'End', exact: true }).last().click();
  await expect(page.getByText('Stopped within the first minute.')).toBeVisible();
  await expect(page.getByText('Under a minute, so nothing was saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the focus zone' }).click();
  await expect(page.getByRole('heading', { name: '1 · Pick a task' })).toBeVisible();
});

test('old links still work', async ({ page }) => {
  await signIn(page);
  await page.goto('/tasks?new=1');
  await expect(page).toHaveURL(/\/plan\/tasks/);
  await page.getByLabel('Task', { exact: true }).fill(`Old link ${run}`);
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText(`Old link ${run}`).first()).toBeVisible();
  await page.goto('/diary');
  await expect(page).toHaveURL(/\/journal$/);
});

test('one-tap sleep check-in shows in the journal summary', async ({ page }) => {
  await signIn(page);
  // The sleep question is part of the morning view; pin it so the test passes at any hour.
  await page.goto('/today?mode=morning');
  await page.getByRole('radiogroup', { name: 'How did you sleep?' }).getByRole('radio', { name: 'Great' }).click();
  await expect(page.getByRole('radiogroup', { name: 'How did you sleep?' }).getByRole('radio', { name: 'Great' })).toHaveAttribute('aria-checked', 'true');
  await page.goto('/journal');
  await expect(page.getByText(/slept well/i).first()).toBeVisible();
});

test('new event fills in type, category, all day and repeat from the title', async ({ page }) => {
  await signIn(page);
  await page.goto('/plan?new=1');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill(`Mom's birthday ${run}`);
  await expect(dialog.getByLabel('Type')).toHaveValue('birthday');
  await expect(dialog.getByLabel('Category')).toHaveValue('family');
  await expect(dialog.getByLabel('Repeats')).toHaveValue('FREQ=YEARLY');
  await expect(dialog.getByRole('switch', { name: 'All-day event' })).toHaveAttribute('aria-checked', 'true');
  // A field chosen by hand is never overwritten.
  await dialog.getByLabel('Category').selectOption('social');
  await dialog.getByLabel('Title').fill(`Dentist tomorrow 5pm ${run}`);
  await expect(dialog.getByLabel('Type')).toHaveValue('appointment');
  await expect(dialog.getByLabel('Category')).toHaveValue('social');
  await expect(dialog.getByLabel('Starts')).toHaveValue(/T17:00$/);
  await dialog.getByRole('button', { name: /Tidy title/ }).click();
  await expect(dialog.getByLabel('Title')).toHaveValue(`Dentist ${run}`);
});

test('assistant asks to confirm, then creates a reminder', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Open AI assistant' }).click();
  await page.getByLabel('Message').fill('Remind me to stretch at 9 PM');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Create reminder', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/I'll remind you/)).toBeVisible();
  await page.goto('/plan/tasks');
  await expect(page.getByText('Stretch').first()).toBeVisible();
});

test('theme change persists across sessions', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Show themes' }).click();
  await page.getByRole('button', { name: /Cars/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cars');
  // Drop only the cached theme; auth tokens also live in localStorage now,
  // and clearing them would log us out instead of proving the server theme.
  await page.evaluate(() => localStorage.removeItem('lp-theme'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cars');
  await context.clearCookies();
});

test("users cannot see each other's data", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await signIn(a, `iso-a-${run}`);
  await a.goto('/plan/tasks?new=1');
  await a.getByLabel('Task', { exact: true }).fill(`Secret ${run}`);
  await a.getByRole('button', { name: 'Add task' }).click();
  await expect(a.getByText(`Secret ${run}`).first()).toBeVisible();

  const b = await (await browser.newContext()).newPage();
  await signIn(b, `iso-b-${run}`);
  await b.goto('/plan/tasks');
  await expect(b.getByText(`Secret ${run}`)).toHaveCount(0);
});
