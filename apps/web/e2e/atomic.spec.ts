import { expect, test, type Page } from '@playwright/test';

/** Atomic Habits touches: 2-minute shrink, habit stacking, never miss twice. */
const run = Math.random().toString(36).slice(2, 7);
const TZ = 'Asia/Kolkata'; // playwright.config timezoneId
const day = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(Date.now() + n * 86_400_000));

async function signIn(page: Page, who: string) {
  await page.goto('/login');
  await page.getByLabel('Your name').fill('Sam');
  await page.getByLabel('Email').fill(`${who}-${run}@example.test`);
  await page.getByLabel(/I agree to the Dayvune Terms of Service/).check();
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.getByRole('heading', { name: 'To do today' })).toBeVisible();
  const token = await page.evaluate(() => sessionStorage.getItem('lp-dev-token'));
  const call = async (method: string, path: string, data?: unknown) => {
    const r = await page.request.fetch(`/api${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
    expect(r.ok(), `${method} ${path}`).toBe(true);
    return (await r.json()).data;
  };
  await call('PUT', '/me/profile', { timezone: TZ });
  return call;
}

test('a task that keeps moving can be shrunk, timed for 2 minutes, and picked up again', async ({ page }) => {
  const call = await signIn(page, 'shrink');
  const due = (n: number) => `${day(n)}T23:30:00+05:30`;
  const t = await call('POST', '/tasks', { title: 'Finish the quarterly report', dueAt: due(0) });
  for (const n of [1, 2, 0]) await call('PUT', `/tasks/${t.id}`, { dueAt: due(n) });
  await call('POST', '/tasks', { title: 'Call the bank', dueAt: due(-4) });
  await page.goto('/today');

  // Two moves, or a few days late, both offer it. Nothing is called overdue.
  await expect(page.getByText('Too big today? Shrink to 2 mins')).toHaveCount(2);
  await expect(page.getByText(/overdue/i)).toHaveCount(0);

  await page.locator('li', { hasText: 'Finish the quarterly report' }).getByText('Too big today?').click();
  const sheet = page.getByRole('dialog', { name: 'Just start tiny' });
  await expect(sheet.locator('button[aria-pressed]').first()).toBeVisible();
  await sheet.getByLabel('Or write your own').fill('Open the report');
  await sheet.getByRole('button', { name: 'Hourglass' }).click();
  await sheet.getByRole('button', { name: 'Start 2-min timer now' }).click();
  await expect(page).toHaveURL(/\/focus/);
  await expect(page.locator('main')).toContainText(/2:00|1:5\d/);

  await page.goto('/today');
  await expect(page.getByText('Full task: Finish the quarterly report')).toBeVisible();
  await page.getByRole('button', { name: 'Complete “Open the report”' }).click();
  await expect(page.getByText('Started = half done.')).toBeVisible();
  await page.getByRole('button', { name: 'Keep going (+10m)' }).click();
  await expect(page).toHaveURL(/\/focus/);
  await expect(page.locator('main')).toContainText('Finish the quarterly report');
  await expect(page.locator('main')).toContainText(/10:00|9:5\d/);

  // From the ··· menu, and stopping there as a win.
  await page.goto('/today');
  await page.getByRole('button', { name: 'More for “Call the bank”' }).click();
  await page.getByRole('menuitem', { name: 'Make it smaller' }).click();
  await page.getByLabel('Or write your own').fill('Find the number');
  await page.getByRole('button', { name: 'Use this 2-min step' }).click();
  await page.getByRole('button', { name: 'Complete “Find the number”' }).click();
  await page.getByRole('button', { name: 'Done for today' }).click();
  await page.goto('/journal');
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByText('Started tiny on “Call the bank”').first()).toBeVisible();
});

test('stack a habit on a moment, by hand and through the assistant', async ({ page }) => {
  await signIn(page, 'stack');
  await page.goto('/track');
  const newHabit = page.getByRole('button', { name: /New habit or hobby/ });
  await newHabit.scrollIntoViewIfNeeded();
  await newHabit.click();
  const habitDialog = page.getByRole('dialog', { name: 'New habit' });
  await expect(habitDialog).toBeVisible();
  await habitDialog.getByLabel('Your habit').fill('Tidy my desk');
  // The moment chips sit in a horizontal scroller inside a taller dialog now
  // (Anytime segment + attribution line), so bring the chip into view first.
  const finishLunch = habitDialog.getByRole('button', { name: 'Finish lunch', exact: true });
  await finishLunch.scrollIntoViewIfNeeded();
  await finishLunch.click();
  await expect(habitDialog.getByRole('group', { name: 'Part of the day' }).getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');
  await habitDialog.getByRole('button', { name: 'Light this diya' }).click();
  await expect(page.getByText('After lunch').first()).toBeVisible();

  await page.goto('/today?mode=day');
  await expect(page.getByRole('region', { name: 'Day · now' }).getByText('After lunch')).toBeVisible();
  const tidyDesk = page.getByRole('button', { name: 'Mark done: Tidy my desk' });
  await tidyDesk.scrollIntoViewIfNeeded();
  await tidyDesk.click();
  await expect(page.getByText('Smoothly stacked.')).toBeVisible();

  await page.getByRole('button', { name: 'Open AI assistant' }).click();
  const assistant = page.getByRole('dialog', { name: 'AI assistant' });
  await expect(assistant).toBeVisible();
  await assistant.getByRole('button', { name: 'I want to stretch after evening tea' }).click();
  await expect(assistant.getByText('Shall I stack this?')).toBeVisible();
  const confirm = assistant.getByRole('button', { name: 'Confirm', exact: true });
  await confirm.scrollIntoViewIfNeeded();
  await confirm.click();
  await expect(page.getByText(/^Stacked: Stretch, after evening tea/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Evening', exact: true }).getByText('After evening tea')).toBeVisible();
});

test('one missed day is a soft nudge; a couple offers a smaller habit', async ({ page }) => {
  const call = await signIn(page, 'bounce');
  const once = await call('POST', '/habits', { name: 'Read', anchorRoutine: 'Wake up' });
  await call('POST', `/habits/${once.id}/logs`, { date: day(-2), done: true });
  const twice = await call('POST', '/habits', { name: 'Walk 20 minutes' });
  await call('POST', `/habits/${twice.id}/logs`, { date: day(-4), done: true });

  await page.goto('/track');
  await expect(page.locator('.bounce-halo')).toHaveCount(1);
  await page.goto('/today');
  await page.getByRole('button', { name: 'Bounce back' }).click();
  await expect(page.getByText(/Missing once is life\..*Never Miss Twice/)).toBeVisible();
  await page.getByRole('button', { name: 'Bounce back' }).click();
  await expect(page.getByText('Missed yesterday? Handled today.')).toBeVisible();

  await expect(page.getByText(/Been a full couple of days\?/)).toBeVisible();
  await page.getByRole('button', { name: 'Shrink it' }).click();
  await page.getByLabel('Or write your own').fill('Put on my shoes');
  await page.getByRole('button', { name: 'Use this 2-min step' }).click();
  await expect(page.getByText('Put on my shoes').first()).toBeVisible();
  await expect(page.getByText(/Been a full couple of days\?/)).toHaveCount(0);

  await page.goto('/track');
  await expect(page.getByTestId('bounce-bridge')).toHaveCount(1);
  await expect(page.getByText('Full habit: Walk 20 minutes')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Put on my shoes' }).click();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(page.getByText('Walk 20 minutes', { exact: true }).first()).toBeVisible();

  await page.goto('/journal');
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByText('Bounced back on Read after a rest day—rhythm intact.').first()).toBeVisible();
});
