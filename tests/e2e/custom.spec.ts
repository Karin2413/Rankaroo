import { expect, test } from '@playwright/test';
import { createRoom, joinRoom, phone, waitForQuestion, type Player } from './helpers.ts';

const shots = 'docs/screens';

test('players send in questions, the host reviews them, and an own-only game plays them', async ({ browser }) => {
  const players: Player[] = [];
  for (const n of ['Karin', 'Sam', 'Noor']) players.push(await phone(browser, n));
  const [host, sam, noor] = players as [Player, Player, Player];
  const code = await createRoom(host);
  for (const p of [sam, noor]) await joinRoom(p, code);

  // Own only, 3 rounds, and let everyone send questions in.
  await host.page.getByRole('button', { name: 'Change settings' }).click();
  await host.page.getByRole('radio', { name: '3 rounds' }).check();
  await host.page.getByRole('radio', { name: /Own only/ }).check();
  await host.page.getByLabel('Everyone can add questions. You approve each one first.').check();
  await host.page.getByRole('button', { name: 'Save settings' }).click();
  await expect(host.page.getByText('Add 3 more approved questions, or pick fewer rounds.')).toBeVisible();

  // Sam pastes a list, with a duplicate and one too short; the line check shows it before sending.
  await sam.page.getByRole('button', { name: 'Add questions' }).click();
  await sam.page.getByRole('radio', { name: 'Paste a list' }).check();
  await sam.page.getByLabel(/One question per line/).fill('1. Who sings loudest in the car\n- Who would survive a zombie film\nWho sings loudest in the car?\nWho?');
  await expect(sam.page.getByText('Repeated above')).toBeVisible();
  await sam.page.screenshot({ path: `${shots}/8-paste-list.png` });
  await sam.page.getByRole('button', { name: 'Add 2 questions' }).click();
  await expect(sam.page.getByRole('status').filter({ hasText: /2 questions/ })).toBeAttached();
  await expect(sam.page.getByText('Waiting for the host')).toHaveCount(2);
  await sam.page.keyboard.press('Escape');

  // Noor sends one with her name on it, and sees the preview first.
  await noor.page.getByRole('button', { name: 'Add questions' }).click();
  await noor.page.getByLabel('Anonymous: don’t show my name').uncheck();
  await noor.page.getByLabel(/Start with “Who…”/).fill('who has the best laugh');
  await expect(noor.page.locator('.preview')).toContainText('Who has the best laugh?');
  await expect(noor.page.locator('.preview')).toContainText('From Noor');
  await noor.page.screenshot({ path: `${shots}/9-preview.png` });
  await noor.page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(noor.page.getByText('Waiting for the host')).toBeVisible();
  // Guests don't see each other's questions.
  await expect(noor.page.getByText('Who sings loudest in the car?')).toHaveCount(0);
  await noor.page.keyboard.press('Escape');

  // The host sees the count arrive live, reviews, edits one and approves all.
  await expect(host.page.getByText('3 waiting for you')).toBeVisible();
  await host.page.getByRole('button', { name: 'Review questions' }).click();
  await expect(host.page.getByText('Anonymous', { exact: true })).toHaveCount(2);
  await expect(host.page.locator('.q-meta', { hasText: 'Noor' })).toBeVisible();
  await host.page.screenshot({ path: `${shots}/10-review.png` });
  await host.page.getByRole('button', { name: 'Edit “Who would survive a zombie film?”' }).click();
  await host.page.getByRole('textbox', { name: 'Edit question' }).fill('Who would survive a zombie apocalypse?');
  await host.page.keyboard.press('Enter');
  await expect(host.page.locator('.q-text', { hasText: 'zombie apocalypse' })).toBeVisible();
  await host.page.getByRole('button', { name: 'Approve all' }).click();
  await expect(host.page.getByRole('dialog').getByText('3 in the game')).toBeVisible();
  await host.page.keyboard.press('Escape');
  await expect(sam.page.getByText('3 in the game')).toBeVisible();

  // Play: every question is one of the group's, shown with its credit.
  await host.page.getByRole('button', { name: 'Start game' }).click();
  const seen: string[] = [];
  for (let round = 1; round <= 3; round++) {
    await Promise.all(players.map(waitForQuestion));
    const question = (await host.page.locator('h1').first().innerText()).trim();
    seen.push(question);
    await expect(host.page.locator('.credit')).toHaveText(question.includes('laugh') ? 'From Noor' : 'From the group');
    if (round === 1) await host.page.screenshot({ path: `${shots}/11-own-question.png` });
    for (const p of players) await p.page.getByRole('button', { name: 'Submit ranking' }).click();
    await expect(host.page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible({ timeout: 15_000 });
    await host.page.getByRole('button', { name: round === 3 ? 'See final scores' : 'Next question' }).click();
  }
  expect(seen.map((q) => q.toLowerCase()).sort()).toEqual(
    ['who has the best laugh?', 'who sings loudest in the car?', 'who would survive a zombie apocalypse?'],
  );
  for (const p of players) await p.context.close();
});

test('avatars: pick from the grid, taken looks are marked, changes show live and survive a refresh', async ({ browser }) => {
  const host = await phone(browser, 'Karin');
  // Pick the fox on the home screen.
  await host.page.getByRole('button', { name: 'Change look' }).click();
  await host.page.getByRole('radio', { name: 'Animals' }).check();
  await host.page.getByRole('radio', { name: 'Fox' }).check();
  await expect(host.page.locator('.look-head')).toContainText('Fox');
  await host.page.screenshot({ path: `${shots}/12-avatar-picker.png` });
  await host.page.getByRole('button', { name: 'Done' }).click();
  const code = await createRoom(host);

  // A guest who also wants the fox gets another look and is told so.
  const sam = await phone(browser, 'Sam');
  await sam.page.getByRole('button', { name: 'Change look' }).click();
  await sam.page.getByRole('radio', { name: 'Animals' }).check();
  await sam.page.getByRole('radio', { name: 'Fox' }).check();
  await sam.page.getByRole('button', { name: 'Done' }).click();
  await joinRoom(sam, code);
  await expect(sam.page.getByText(/Fox was taken, so you’re/)).toBeVisible();

  // In the lobby, the fox is marked as Karin's and can't be chosen.
  await sam.page.getByRole('button', { name: 'Change your look' }).click();
  await sam.page.getByRole('radio', { name: 'Animals' }).check();
  const fox = sam.page.getByRole('radio', { name: 'Fox' });
  await expect(fox).toBeDisabled();
  await expect(sam.page.locator('.pick.taken')).toContainText('Karin');
  await sam.page.getByRole('radio', { name: 'Fantasy' }).check();
  await sam.page.getByRole('radio', { name: 'Dragon' }).check();
  await sam.page.getByRole('button', { name: 'Done' }).click();

  // The host sees the change without reloading, and it survives a refresh.
  const dragon = (p: Player) => p.page.locator('li', { hasText: 'Sam' }).locator('svg[data-avatar="c-dragon"]');
  await expect(dragon(host)).toBeVisible();
  await sam.page.reload();
  await expect(dragon(sam)).toBeVisible();
  await expect(dragon(host)).toBeVisible();
  for (const p of [host, sam]) await p.context.close();
});
