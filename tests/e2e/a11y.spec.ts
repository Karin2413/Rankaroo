import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createRoom, joinRoom, phone, rankedNames, waitForQuestion, type Player } from './helpers.ts';

async function axe(page: Page, label: string) {
  // Let entrance animations finish so contrast is measured on the final colours.
  await page.waitForTimeout(700);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${label}: ${v.id} – ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

async function noSideScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
}

test('every screen passes axe and fits a 320px phone', async ({ browser }) => {
  const small = { viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' as const };
  const players: Player[] = [];
  for (const n of ['Alexandria', 'Bo', 'Maximiliano']) players.push(await phone(browser, n, small));
  const [host, guest] = players as [Player, Player, Player];
  await axe(host.page, 'home');
  await noSideScroll(host.page, 'home');

  await host.page.getByRole('button', { name: 'How to play' }).click();
  await axe(host.page, 'how to play');
  await host.page.keyboard.press('Escape');
  await expect(host.page.getByRole('button', { name: 'How to play' })).toBeFocused();
  await host.page.getByRole('button', { name: 'Change look' }).click();
  await axe(host.page, 'avatar picker');
  await noSideScroll(host.page, 'avatar picker');
  await host.page.getByRole('radio', { name: 'Build your own' }).check();
  await axe(host.page, 'avatar builder');
  await host.page.getByRole('button', { name: 'Done' }).click();
  await host.page.getByRole('button', { name: 'Your question collections' }).click();
  await host.page.getByRole('button', { name: 'New collection' }).click();
  await host.page.getByLabel(/Start with “Who…”/).fill('Who is the best cook?');
  await host.page.getByRole('button', { name: 'Add', exact: true }).click();
  await axe(host.page, 'collection editor');
  await noSideScroll(host.page, 'collection editor');
  await host.page.keyboard.press('Escape');

  const code = await createRoom(host);
  for (const p of players.slice(1)) await joinRoom(p, code);
  await axe(host.page, 'lobby (host)');
  await axe(guest.page, 'lobby (guest)');
  await noSideScroll(host.page, 'lobby');
  await host.page.getByRole('button', { name: 'Change settings' }).click();
  await axe(host.page, 'settings');
  await host.page.getByLabel('Everyone can add questions. You approve each one first.').check();
  await host.page.getByRole('button', { name: 'Save settings' }).click();
  await guest.page.getByRole('button', { name: 'Add questions' }).click();
  await guest.page.getByLabel(/Start with “Who…”/).fill('Who is most likely to sleep through an alarm?');
  await guest.page.getByRole('button', { name: 'Add', exact: true }).click();
  await axe(guest.page, 'questions (guest)');
  await noSideScroll(guest.page, 'questions (guest)');
  await guest.page.keyboard.press('Escape');
  await host.page.getByRole('button', { name: 'Review questions' }).click();
  await axe(host.page, 'questions review (host)');
  await host.page.screenshot({ path: 'docs/screens/13-review-320.png', fullPage: true });
  await host.page.keyboard.press('Escape');
  await host.page.getByRole('button', { name: 'Change your look' }).click();
  await axe(host.page, 'avatar picker in lobby');
  await host.page.getByRole('button', { name: 'Done' }).click();

  await host.page.getByRole('button', { name: 'Start game' }).click();
  await Promise.all(players.map(waitForQuestion));
  await axe(host.page, 'question');
  await noSideScroll(host.page, 'question');
  await host.page.getByRole('button', { name: 'Submit ranking' }).click();
  await axe(host.page, 'waiting');
  for (const p of players.slice(1)) await p.page.getByRole('button', { name: 'Submit ranking' }).click();
  await expect(host.page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
  await axe(host.page, 'results');
  await noSideScroll(host.page, 'results');
  await host.page.screenshot({ path: 'docs/screens/7-results-320.png', fullPage: true });
  for (const p of players) await p.context.close();
});

test('the whole game can be played with a keyboard alone', async ({ browser }) => {
  const players = [await phone(browser, 'Ann', { hasTouch: false, isMobile: false }), await phone(browser, 'Bo'), await phone(browser, 'Cy')];
  const [host] = players as [Player, Player, Player];
  const code = await createRoom(host);
  for (const p of players.slice(1)) await joinRoom(p, code);
  await host.page.getByRole('button', { name: 'Start game' }).focus();
  await host.page.keyboard.press('Enter');
  await waitForQuestion(host);
  // Tab to the first "move down" button and press it.
  const name = (await rankedNames(host))[0]!;
  const button = host.page.getByRole('button', { name: `Move ${name} down` });
  for (let i = 0; i < 12 && !(await button.evaluate((b) => b === document.activeElement)); i++) await host.page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await host.page.keyboard.press('Enter');
  await expect(host.page.getByRole('status').filter({ hasText: `${name} moved to 2 of 3` })).toBeAttached();
  await host.page.getByRole('button', { name: 'Submit ranking' }).focus();
  await host.page.keyboard.press('Enter');
  await expect(host.page.getByText('Your ranking')).toBeVisible();
  for (const p of players) await p.context.close();
});
