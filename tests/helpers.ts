import { Db } from '../server/db.ts';
import { Engine } from '../server/game.ts';
import type { ActionInput } from '../shared/protocol.ts';
import { clientMessage } from '../shared/schema.ts';

/** A game on an in-memory database with a clock the test controls. */
export function setup() {
  const clock = { t: 1_000_000 };
  let seed = 1;
  const db = new Db(':memory:');
  const engine = new Engine(db, {
    now: () => clock.t,
    random: (max) => ((seed = (seed * 48271) % 2147483647) % max),
  });
  /** Run an action through the same validation the server uses. */
  const act = (playerId: string, input: ActionInput) => {
    const parsed = clientMessage.parse({ id: 1, action: input });
    if (!('action' in parsed)) throw new Error('not an action');
    const a = parsed.action;
    if (a.type === 'create' || a.type === 'join' || a.type === 'resume') throw new Error('use engine directly');
    return engine.act(playerId, a);
  };
  const advance = (ms: number) => {
    clock.t += ms;
    for (const r of db.all('SELECT id FROM rooms')) engine.tick(r.id);
  };
  function room(size: number, names = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kai', 'Lu']) {
    const host = engine.create(names[0]!, '0-0-0-0');
    const code = engine.view(host.playerId)!.code;
    const players = [host, ...names.slice(1, size).map((n) => engine.join(code, n, '1-1-1-1'))];
    for (const p of players) engine.setConnected(p.playerId, true);
    return { code, players, ids: players.map((p) => p.playerId), host };
  }
  return { db, engine, clock, act, advance, room };
}
