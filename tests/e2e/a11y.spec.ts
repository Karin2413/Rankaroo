import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createRoom, joinRoom, phone, waitForQuestion, type Player } from './helpers.ts';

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
  await axe(host.page, 'avatar editor');
  await host.page.getByRole('button', { name: 'Done' }).click();

  const code = await createRoom(host);
  for (const p of players.slice(1)) await joinRoom(p, code);
  await axe(host.page, 'lobby (host)');
  await axe(guest.page, 'lobby (guest)');
  await noSideScroll(host.page, 'lobby');
  await host.page.getByRole('button', { name: 'Change settings' }).click();
  await axe(host.page, 'settings');
  await host.page.getByRole('button', { name: 'Close' }).click();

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
  const first = host.page.locator('.rank-name').first();
  const name = (await first.innerText()).replace(/^\d+\.\s*/, '');
  const button = host.page.getByRole('button', { name: `Move ${name} down` });
  for (let i = 0; i < 12 && !(await button.evaluate((b) => b === document.activeElement)); i++) await host.page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await host.page.keyboard.press('Enter');
  await expect(host.page.getByRole('status').filter({ hasText: `${name} moved to 2 of 2` })).toBeAttached();
  await host.page.getByRole('button', { name: 'Submit ranking' }).focus();
  await host.page.keyboard.press('Enter');
  await expect(host.page.getByText('Your ranking')).toBeVisible();
  for (const p of players) await p.context.close();
});
