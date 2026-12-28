import { request } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startApp } from '../server/app.ts';
import type { RoomView, ServerMessage } from '../shared/protocol.ts';

let app: ReturnType<typeof startApp>;
let port = 0;
let dir = '';

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'ryf-'));
  mkdirSync(join(dir, 'www', 'assets'), { recursive: true });
  writeFileSync(join(dir, 'www', 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(dir, 'secret.txt'), 'secret');
  app = startApp({ dbPath: join(dir, 'db.sqlite'), staticDir: join(dir, 'www'), timing: { intro: 0, absent: 300, hostAbsent: 600 } });
  port = await app.ready;
});
afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

/** A test player talking to the real server over a real socket. */
async function connect(origin = `http://localhost:${port}`) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`, { headers: { origin } });
  await new Promise((ok, bad) => { ws.once('open', ok); ws.once('error', bad); });
  const inbox: ServerMessage[] = [];
  const waiters: (() => void)[] = [];
  ws.on('message', (d) => { inbox.push(JSON.parse(d.toString())); waiters.splice(0).forEach((w) => w()); });
  let n = 0;
  const waitFor = async <T extends ServerMessage>(test: (m: ServerMessage) => m is T, ms = 3000): Promise<T> => {
    const end = Date.now() + ms;
    for (;;) {
      const i = inbox.findIndex(test);
      if (i >= 0) return inbox.splice(i, 1)[0] as T;
      if (Date.now() > end) throw new Error(`timed out; inbox: ${JSON.stringify(inbox.map((m) => m.type))}`);
      await new Promise<void>((r) => { waiters.push(r); setTimeout(r, 50); });
    }
  };
  const call = async (action: object) => {
    const id = ++n;
    ws.send(JSON.stringify({ id, action }));
    return waitFor((m): m is Extract<ServerMessage, { type: 'reply' }> => m.type === 'reply' && m.id === id);
  };
  /** The latest state that satisfies `test`. */
  const state = async (test: (r: RoomView) => boolean = () => true) =>
    (await waitFor((m): m is Extract<ServerMessage, { type: 'state' }> => m.type === 'state' && test(m.room))).room;
  return { ws, call, state, inbox, waitFor, close: () => ws.close() };
}

async function lobby(size: number) {
  const host = await connect();
  const created = await host.call({ type: 'create', name: 'Host', avatar: '0-0-0-0' });
  const { code } = await host.state();
  const guests = [];
  for (let i = 1; i < size; i++) {
    const g = await connect();
    const r = await g.call({ type: 'join', code, name: `P${i}`, avatar: '1-2-3-2' });
    expect(r.ok).toBe(true);
    guests.push({ ...g, token: (r as { token: string }).token });
  }
  await host.state((r) => r.players.length === size);
  return { host, guests, all: [host, ...guests], code, hostToken: (created as { token: string }).token };
}

describe('server', () => {
  it('plays a round end to end with simultaneous submissions', async () => {
    const { host, all } = await lobby(4);
    await host.call({ type: 'start' });
    const rounds = await Promise.all(all.map((p) => p.state((r) => r.phase === 'QUESTION')));
    // All four at once, as close together as the network allows.
    const replies = await Promise.all(all.map((p, i) => p.call({ type: 'submit', roundId: rounds[i]!.round!.id, ranking: rounds[i]!.round!.targets })));
    expect(replies.every((r) => r.ok)).toBe(true);
    const results = await Promise.all(all.map((p) => p.state((r) => r.phase === 'ROUND_RESULTS')));
    expect(new Set(results.map((r) => JSON.stringify(r.round!.results!.group))).size).toBe(1);
    expect(results[0]!.round!.results!.scores).toHaveLength(4);
    all.forEach((p) => p.close());
  });

  it('broadcasts lobby changes to everyone', async () => {
    const { host, guests, all } = await lobby(3);
    await guests[0]!.call({ type: 'ready', ready: true });
    const seen = await host.state((r) => r.players.find((p) => p.name === 'P1')?.ready === true);
    expect(seen.players.filter((p) => p.ready)).toHaveLength(1);
    guests[1]!.close();
    await host.state((r) => r.players.find((p) => p.name === 'P2')?.connected === false);
    all.forEach((p) => p.close());
  });

  it('reconnects a player who refreshed in the middle of a round', async () => {
    const { host, guests, all } = await lobby(3);
    await host.call({ type: 'start' });
    await host.state((r) => r.phase === 'QUESTION');
    guests[0]!.close();
    await host.state((r) => r.players.find((p) => p.name === 'P1')?.connected === false);
    const back = await connect();
    expect((await back.call({ type: 'resume', token: guests[0]!.token })).ok).toBe(true);
    const view = await back.state((r) => r.phase === 'QUESTION');
    expect(view.round!.targets).toHaveLength(3);
    await host.state((r) => r.players.find((p) => p.name === 'P1')?.connected === true);
    [...all, back].forEach((p) => p.close());
  });

  it('lets a second tab take over the connection', async () => {
    const { guests, all } = await lobby(3);
    const tab = await connect();
    await tab.call({ type: 'resume', token: guests[0]!.token });
    await new Promise<void>((r) => guests[0]!.ws.once('close', () => r()));
    expect(guests[0]!.ws.readyState).toBe(WebSocket.CLOSED);
    [...all, tab].forEach((p) => p.close());
  });

  it('finishes the round when a disconnected player stays away', async () => {
    const { host, guests, all } = await lobby(3);
    await host.call({ type: 'start' });
    const views = await Promise.all([host, guests[0]!].map((p) => p.state((r) => r.phase === 'QUESTION')));
    await host.call({ type: 'submit', roundId: views[0]!.round!.id, ranking: views[0]!.round!.targets });
    await guests[0]!.call({ type: 'submit', roundId: views[1]!.round!.id, ranking: views[1]!.round!.targets });
    guests[1]!.close();
    const done = await host.state((r) => r.phase === 'ROUND_RESULTS');
    expect(done.round!.results!.submissions).toBe(2);
    all.forEach((p) => p.close());
  });

  it('tells a removed player and stops sending them the room', async () => {
    const { host, guests, all } = await lobby(3);
    const view = await host.state();
    await host.call({ type: 'removePlayer', playerId: view.players.find((p) => p.name === 'P1')!.id, removeQuestions: true });
    const closed = await guests[0]!.waitFor((m): m is Extract<ServerMessage, { type: 'closed' }> => m.type === 'closed');
    expect(closed.reason).toBe('removed');
    expect((await guests[0]!.call({ type: 'ready', ready: true })).ok).toBe(false);
    expect((await connect().then((c) => c.call({ type: 'resume', token: guests[0]!.token }))).ok).toBe(false);
    all.forEach((p) => p.close());
  });

  it('answers clock pings with server time', async () => {
    const p = await connect();
    p.ws.send(JSON.stringify({ ping: 123 }));
    const pong = await p.waitFor((m): m is Extract<ServerMessage, { type: 'pong' }> => m.type === 'pong');
    expect(pong.ping).toBe(123);
    expect(Math.abs(pong.now - Date.now())).toBeLessThan(1000);
    p.close();
  });

  it('rejects malformed and forged messages', async () => {
    const p = await connect();
    for (const bad of ['not json', '{"id":5}', '{"id":6,"action":{"type":"create","name":"","avatar":"0-0-0-0"}}', '{"id":7,"action":{"type":"start","extra":1}}']) {
      p.ws.send(bad);
    }
    const replies = await Promise.all([0, 5, 6, 7].map((id) => p.waitFor((m): m is Extract<ServerMessage, { type: 'reply' }> => m.type === 'reply' && m.id === id)));
    expect(replies.every((r) => !r.ok)).toBe(true);
    expect((await p.call({ type: 'start' }) as { error: string }).error).toBe('NOT_IN_ROOM');
    p.close();
  });

  it('refuses sockets from other websites', async () => {
    await expect(connect('https://evil.example')).rejects.toThrow(/403/);
  });

  it('limits guessing room codes', async () => {
    const p = await connect();
    const replies = [];
    for (let i = 0; i < 25; i++) replies.push(await p.call({ type: 'join', code: 'ZZZZZ', name: 'X', avatar: '0-0-0-0' }));
    expect(replies.some((r) => !r.ok && r.error === 'RATE_LIMITED')).toBe(true);
    p.close();
  });

  it('serves the app but nothing outside it', async () => {
    const get = (path: string) => fetch(`http://localhost:${port}${path}`);
    const page = await get('/join/ABCDE');
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
    // Sent raw: fetch would tidy the path before it reached the server.
    const raw = (path: string) => new Promise<number>((done) => request({ port, path }, (res) => { res.resume(); done(res.statusCode!); }).end());
    expect(await raw('/..%2fsecret.txt')).toBe(403);
    expect(await raw('/assets/..%2f..%2fsecret.txt')).toBe(403);
    expect((await get('/missing.js')).status).toBe(404);
    expect(await (await get('/healthz')).text()).toBe('ok');
  });
});
