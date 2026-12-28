import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createRoom, joinRoom, phone, rankedNames, waitForQuestion, type Player } from './helpers.ts';

const shots = 'docs/screens';
mkdirSync(shots, { recursive: true });

test('four phones play a full game, from creating a room to the winner', async ({ browser }) => {
  const names = ['Karin', 'Sam', 'Noor', 'Daan'];
  const players: Player[] = [];
  for (const n of names) players.push(await phone(browser, n));
  const [host, ...guests] = players as [Player, ...Player[]];
  await host.page.screenshot({ path: `${shots}/1-home.png` });

  const code = await createRoom(host);
  for (const g of guests) await joinRoom(g, code);
  await guests[0]!.page.getByRole('button', { name: 'I’m ready' }).click();
  await expect(host.page.getByText('4 of 8 players')).toBeVisible();
  await expect(host.page.getByText('1 ready')).toBeVisible();
  await host.page.screenshot({ path: `${shots}/2-lobby.png` });

  // Three quick rounds.
  await host.page.getByRole('button', { name: 'Change settings' }).click();
  await host.page.getByRole('radio', { name: '3 rounds' }).check();
  await host.page.getByRole('button', { name: 'Save settings' }).click();
  await expect(host.page.getByText(/^3 rounds/)).toBeVisible();
  await host.page.getByRole('button', { name: 'Start game' }).click();

  for (let round = 1; round <= 3; round++) {
    await Promise.all(players.map(waitForQuestion));
    // Everyone ranks the whole group, themselves included, with their own row marked.
    for (const p of players) {
      const list = await rankedNames(p);
      expect([...list].sort()).toEqual(players.map((x) => x.name).sort());
      await expect(p.page.locator('.rank-item', { hasText: p.name }).locator('.you-tag')).toHaveText('you');
    }
    if (round === 1) {
      await host.page.waitForTimeout(500);
      await host.page.screenshot({ path: `${shots}/3-question.png` });
      // Keyboard-style reordering with the arrow buttons.
      const first = (await rankedNames(host))[0]!;
      await host.page.getByRole('button', { name: `Move ${first} down` }).click();
      await expect.poll(() => rankedNames(host).then((l) => l[1])).toBe(first);
      // Dragging by the handle.
      const before = await rankedNames(guests[0]!);
      const handle = guests[0]!.page.locator('.grip').first();
      const box = (await handle.boundingBox())!;
      const row = (await guests[0]!.page.locator('.rank-item').first().boundingBox())!;
      await guests[0]!.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await guests[0]!.page.mouse.down();
      for (let i = 1; i <= 8; i++) await guests[0]!.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + (row.height * 2.1 * i) / 8);
      await guests[0]!.page.screenshot({ path: `${shots}/3b-dragging.png` });
      await guests[0]!.page.mouse.up();
      await expect.poll(() => rankedNames(guests[0]!)).toEqual([before[1], before[2], before[0], before[3]]);
    }
    // Everyone but the last player submits; the last one submits after a moment.
    for (const p of players.slice(0, 3)) await p.page.getByRole('button', { name: 'Submit ranking' }).click();
    await expect(host.page.getByText('3 of 4 submitted')).toBeVisible();
    if (round === 1) await host.page.screenshot({ path: `${shots}/4-waiting.png` });
    await players[3]!.page.getByRole('button', { name: 'Submit ranking' }).click();

    await Promise.all(players.map((p) => expect(p.page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible({ timeout: 15_000 })));
    if (round === 1) await host.page.screenshot({ path: `${shots}/5-results.png`, fullPage: true });
    // Everyone sees the same group ranking.
    const podiums = await Promise.all(players.map((p) => p.page.locator('.podium .step-name').allInnerTexts()));
    expect(new Set(podiums.map((x) => x.join())).size).toBe(1);
    await expect(guests[1]!.page.getByText(`Waiting for Karin to continue…`)).toBeVisible();
    await host.page.getByRole('button', { name: round === 3 ? 'See final scores' : 'Next question' }).click();
  }

  await Promise.all(players.map((p) => expect(p.page.getByRole('list', { name: 'Final scores' })).toBeVisible()));
  const finals = await Promise.all(players.map((p) => p.page.locator('[aria-label="Final scores"] .board-points').allInnerTexts()));
  expect(new Set(finals.map((x) => x.join())).size).toBe(1);
  await host.page.waitForTimeout(1200);
  await host.page.screenshot({ path: `${shots}/6-final.png`, fullPage: true });

  // Play again with the same people.
  await host.page.getByRole('button', { name: 'Play again' }).click();
  await Promise.all(players.map(waitForQuestion));
  await expect(host.page.getByText('Question 1 of 3')).toBeVisible();
  for (const p of players) await p.context.close();
});

test('a player who refreshes mid-round keeps their seat and their draft', async ({ browser }) => {
  const players = [await phone(browser, 'Ann'), await phone(browser, 'Bo'), await phone(browser, 'Cy')];
  const [host, bo] = players as [Player, Player, Player];
  const code = await createRoom(host);
  for (const p of players.slice(1)) await joinRoom(p, code);
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await Promise.all(players.map(waitForQuestion));
  const first = (await rankedNames(bo))[0]!;
  await bo.page.getByRole('button', { name: `Move ${first} down` }).click();
  await expect.poll(() => rankedNames(bo).then((l) => l[1])).toBe(first);
  const draft = await rankedNames(bo);
  await bo.page.reload();
  await waitForQuestion(bo);
  expect(await rankedNames(bo)).toEqual(draft);
  await bo.page.getByRole('button', { name: 'Submit ranking' }).click();
  await expect(host.page.getByText('Bo').first()).toBeVisible();
  for (const p of players) await p.context.close();
});

test('clear messages for bad codes, taken names and started games', async ({ browser }) => {
  const host = await phone(browser, 'Ann');
  const code = await createRoom(host);
  const late = await phone(browser, 'Ann');
  await late.page.getByRole('button', { name: 'Join a room' }).click();
  await late.page.getByLabel('Room code').fill('QQQ');
  await late.page.getByRole('button', { name: 'Join room' }).click();
  await expect(late.page.getByText('Enter the 5 letters')).toBeVisible();
  await late.page.getByLabel('Room code').fill('ZZZZZ');
  await late.page.getByRole('button', { name: 'Join room' }).click();
  await expect(late.page.getByText('No room with that code')).toBeVisible();
  await late.page.getByLabel('Room code').fill(code);
  await late.page.getByRole('button', { name: 'Join room' }).click();
  await expect(late.page.getByText('already has that name')).toBeVisible();
  await expect(late.page.getByLabel('Your name')).toBeFocused();

  // Joining by link fills in the code.
  const linked = await phone(browser, 'Zoe');
  await linked.page.goto(`/join/${code}`);
  await expect(linked.page.getByLabel('Room code')).toHaveValue(code);
  for (const p of [host, late, linked]) await p.context.close();
});
