import { expect, test, type Page } from '@playwright/test';

const run = Math.random().toString(36).slice(2, 7);

async function signIn(page: Page, email: string, name: string) {
  await page.goto('/login');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/I am 18 or older, I agree to the Dayvune Terms of Service/).check();
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

test('admins can find a user; everyone else is sent away', async ({ browser }) => {
  test.slow(); // two people, two browsers
  const email = `find-${run}@example.test`;
  const user = await (await browser.newContext()).newPage();
  await signIn(user, email, 'Finn');
  await expect(user.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await user.goto('/admin/users');
  await expect(user).toHaveURL(/\/today$/);

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, 'admin@example.test', 'Ada');
  await admin.getByRole('link', { name: 'Admin' }).click();
  await expect(admin.getByText('Payments this month')).toBeVisible();
  await admin.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Users' }).click();
  await admin.getByLabel('Search', { exact: true }).fill(email);
  await expect(admin.getByRole('status').filter({ hasText: /^1 user$/ })).toBeVisible();
  await expect(admin).not.toHaveURL(new RegExp(run));
  await admin.getByRole('table').getByRole('link').click();
  await expect(admin.getByText(email)).toBeVisible();
  await expect(admin.getByText('Who viewed this page')).toBeVisible();
  await expect(admin.getByText('admin@example.test').first()).toBeVisible();

  await admin.goto('/admin/limits');
  await admin.getByRole('button', { name: 'Use suggested numbers' }).click();
  await admin.getByLabel('Free', { exact: true }).fill('6');
  await admin.getByRole('button', { name: 'Save limits' }).click();
  await expect(admin.getByText('Scan limits saved')).toBeVisible();
  await admin.reload();
  await expect(admin.getByLabel('Free', { exact: true })).toHaveValue('6');
  await admin.getByRole('button', { name: 'Use suggested numbers' }).click();
  await admin.getByRole('button', { name: 'Save limits' }).click();
  await expect(admin.getByText('Scan limits saved')).toBeVisible();
});
