import { expect, test } from '@playwright/test';

test('mobile layout uses bottom navigation', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Your name').fill('Mo');
  await page.getByLabel('Email').fill(`mobile-${Date.now()}@example.test`);
  await page.getByLabel(/I am 18 or older, I agree to the Dayvune Terms of Service/).check();
  await page.getByRole('button', { name: 'Start planning' }).click();
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveText(['Today', 'Plan', 'Track', 'Money', 'Journal']);
  await nav.getByRole('link', { name: 'Journal' }).click();
  await expect(page).toHaveURL(/\/journal/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
