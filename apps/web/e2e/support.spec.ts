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

test('ask support, get a reply from the team, and mark it sorted', async ({ browser }) => {
  test.slow(); // two people, two browsers
  const subject = `Calendar is blank ${run}`;
  const user = await (await browser.newContext()).newPage();
  await signIn(user, `help-${run}@example.test`, 'Uma');
  await user.getByRole('link', { name: 'Help & support' }).click();
  await user.getByRole('button', { name: 'New request' }).click();
  await user.getByLabel('What is it about?').selectOption('bug');
  await user.getByLabel('Subject').fill(subject);
  await user.getByLabel('Message').fill('Nothing shows on Monday.\nIt worked last week.');
  await user.getByRole('button', { name: 'Send to support' }).click();
  await expect(user.getByRole('heading', { name: subject })).toBeVisible();
  await expect(user.getByText('Waiting for team reply')).toBeVisible();

  // The team account (SUPPORT_OPERATOR_IDS) answers.
  const team = await (await browser.newContext()).newPage();
  await signIn(team, 'support@example.test', 'Dee');
  await team.goto('/support');
  await team.getByRole('link', { name: 'Team inbox' }).click();
  await team.getByRole('link', { name: new RegExp(subject) }).click();
  await expect(team.getByText('Nothing shows on Monday.')).toBeVisible();
  await team.getByLabel('Reply as Dayvune support').fill('Fixed, please reload.');
  await team.getByRole('button', { name: 'Send' }).click();
  await expect(team.getByRole('list', { name: 'Conversation' }).getByText('Fixed, please reload.')).toBeVisible();

  // The user opens the reply from the bell.
  await user.goto('/today');
  await user.getByRole('button', { name: /Notifications \(1 unread\)/ }).click();
  await expect(user.getByText('Dayvune support replied')).toBeVisible();
  await user.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(user.getByText('Fixed, please reload.')).toBeVisible();
  await expect(user.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
  await user.getByRole('button', { name: 'This is sorted' }).click();
  await expect(user.getByText('Closed', { exact: true })).toBeVisible();

  // Someone outside the team is sent away from the inbox.
  await user.goto('/support/team');
  await expect(user).toHaveURL(/\/support$/);
  await expect(user.getByRole('link', { name: 'Team inbox' })).toHaveCount(0);
});
