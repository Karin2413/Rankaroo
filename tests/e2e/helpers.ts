import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export interface Player { page: Page; context: BrowserContext; name: string }

/** A separate phone: its own browser context, so its own storage and identity. */
export async function phone(browser: Browser, name: string, options: Parameters<Browser['newContext']>[0] = {}): Promise<Player> {
  const context = await browser.newContext({ ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`[${name}] page error:`, e.message));
  await page.goto('/');
  await page.getByLabel('Your name').fill(name);
  return { page, context, name };
}

export async function createRoom(host: Player) {
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await expect(host.page.getByRole('heading', { name: 'Room code' })).toBeVisible();
  const code = (await host.page.locator('.code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z]{5}$/);
  return code;
}

export async function joinRoom(p: Player, code: string) {
  await p.page.getByRole('button', { name: 'Join a room' }).click();
  await p.page.getByLabel('Room code').fill(code.toLowerCase());
  await p.page.getByRole('button', { name: 'Join room' }).click();
  await expect(p.page.getByRole('heading', { name: 'Room code' })).toBeVisible();
}

export async function waitForQuestion(p: Player) {
  await expect(p.page.getByRole('button', { name: 'Submit ranking' })).toBeVisible({ timeout: 15_000 });
}

/** Names in the ranking list, top first, without the place number or the "you" tag. */
export async function rankedNames(p: Player) {
  return p.page.locator('.rank-list .rank-name').evaluateAll((rows) =>
    rows.map((row) => {
      const copy = row.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.sr-only, .you-tag').forEach((n) => n.remove());
      return copy.textContent!.trim();
    }),
  );
}
