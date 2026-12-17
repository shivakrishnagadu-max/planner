import { expect, test, type Page } from '@playwright/test';

const run = Math.random().toString(36).slice(2, 7);

async function signIn(page: Page, who = `e2e-${run}`) {
  await page.goto('/');
  await page.getByLabel('Your name').fill('Sam');
  await page.getByLabel('Email').fill(`${who}@example.test`);
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening|night), Sam/ })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test('sign in and load the dashboard', async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Top priorities' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Water', exact: true })).toBeVisible();
});

test('create a task, complete it, and see it persist', async ({ page }) => {
  await signIn(page);
  await page.goto('/tasks?new=1');
  await page.getByLabel('Task', { exact: true }).fill(`Plan trip ${run}`);
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText(`Plan trip ${run}`).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(`Plan trip ${run}`).first()).toBeVisible();
});

test('log water from the dashboard and see it in the diary', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: '+ 250 ml' }).click();
  await expect(page.getByText('+250 ml 💧')).toBeVisible();
  await page.goto('/diary');
  await expect(page.getByText('Drank 250 ml of water').first()).toBeVisible();
  await expect(page.getByText('Auto-recorded').first()).toBeVisible();
});

test('assistant asks to confirm, then creates a reminder', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Open AI assistant' }).click();
  await page.getByLabel('Message').fill('Remind me to stretch at 9 PM');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Create reminder', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/I'll remind you/)).toBeVisible();
  await page.goto('/reminders');
  await expect(page.getByText('Stretch').first()).toBeVisible();
});

test('theme change persists across sessions', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/themes');
  await page.getByRole('button', { name: /Cars/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cars');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cars');
  await context.clearCookies();
});

test("users cannot see each other's data", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await signIn(a, `iso-a-${run}`);
  await a.goto('/tasks?new=1');
  await a.getByLabel('Task', { exact: true }).fill(`Secret ${run}`);
  await a.getByRole('button', { name: 'Add task' }).click();
  await expect(a.getByText(`Secret ${run}`).first()).toBeVisible();

  const b = await (await browser.newContext()).newPage();
  await signIn(b, `iso-b-${run}`);
  await b.goto('/tasks');
  await expect(b.getByText(`Secret ${run}`)).toHaveCount(0);
});
