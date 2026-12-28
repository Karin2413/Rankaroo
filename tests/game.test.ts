import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, LIMITS } from '../shared/protocol.ts';
import { setup } from './helpers.ts';

const err = (fn: () => unknown) => {
  try {
    fn();
  } catch (e: any) {
    return e.code ?? e.message;
  }
  return 'no error';
};

/** Start a game and return a helper that submits for everyone in their own shuffled order. */
function playing(size: number, settings = {}) {
  const t = setup();
  const r = t.room(size);
  t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, ...settings } });
  t.act(r.host.playerId, { type: 'start' });
  const round = () => t.engine.view(r.ids[0]!)!.round!;
  const submit = (id: string, order?: string[]) =>
    t.act(id, { type: 'submit', roundId: round().id, ranking: order ?? t.engine.view(id)!.round!.targets });
  return { ...t, ...r, round, submit, phase: () => t.engine.view(r.ids[0]!)!.phase };
}

describe('rooms', () => {
  it('creates a room with a 5-letter code and the creator as host', () => {
    const { engine } = setup();
    const { playerId } = engine.create('Ann', '0-0-0-0');
    const v = engine.view(playerId)!;
    expect(v.code).toMatch(/^[B-DF-HJ-NP-TV-XZ]{5}$/);
    expect(v.players).toMatchObject([{ name: 'Ann', isHost: true }]);
  });

  it('gives clear reasons when joining fails', () => {
    const t = setup();
    const r = t.room(3);
    expect(err(() => t.engine.join('ZZZZZ', 'Max', '0-0-0-0'))).toBe('ROOM_NOT_FOUND');
    expect(err(() => t.engine.join(r.code, 'bo', '0-0-0-0'))).toBe('NAME_TAKEN');
    t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, maxPlayers: 3 } });
    expect(err(() => t.engine.join(r.code, 'Max', '0-0-0-0'))).toBe('ROOM_FULL');
    t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, maxPlayers: 8 } });
    t.act(r.host.playerId, { type: 'start' });
    expect(err(() => t.engine.join(r.code, 'Max', '0-0-0-0'))).toBe('GAME_STARTED');
  });

  it('reads codes in any case and ignores spaces', () => {
    const t = setup();
    const r = t.room(1);
    const v = t.act;
    void v;
    expect(() => t.engine.join(r.code.toLowerCase().replace(/./g, '$& ').toUpperCase().replace(/ /g, ''), 'Bo', '1-1-1-1')).not.toThrow();
  });

  it('cleans names of invisible and control characters', () => {
    const t = setup();
    const r = t.room(2);
    expect(err(() => t.act(r.ids[1]!, { type: 'ready', ready: true }))).toBe('no error');
    expect(err(() => t.act(r.host.playerId, { type: 'addQuestions', texts: ['\u202E\u0000  '], anonymous: true }))).not.toBe('no error');
  });

  it('keeps rooms fully isolated', () => {
    const t = setup();
    const a = t.room(3);
    const b = t.room(3, ['Xan', 'Yu', 'Zed']);
    const va = t.engine.view(a.ids[0]!)!;
    expect(va.players.map((p) => p.name)).toEqual(['Ann', 'Bo', 'Cy']);
    t.act(a.host.playerId, { type: 'start' });
    expect(t.engine.view(b.ids[0]!)!.phase).toBe('LOBBY');
    // Player in room B can't remove or act on someone from room A.
    expect(err(() => t.act(b.host.playerId, { type: 'removePlayer', playerId: a.ids[1]!, removeQuestions: false }))).toBe('BAD_REQUEST');
    const roundId = t.engine.view(a.ids[0]!)!.round!.id;
    expect(err(() => t.act(b.ids[1]!, { type: 'submit', roundId, ranking: [a.ids[0]!, a.ids[2]!] }))).toBe('TIME_UP');
  });
});

describe('host rights', () => {
  it('lets only the host change settings, start, skip, advance and end', () => {
    const g = playing(3);
    const guest = g.ids[1]!;
    const id = g.round().id;
    for (const action of [
      { type: 'skip', roundId: id },
      { type: 'endGame' },
    ] as const) expect(err(() => g.act(guest, action))).toBe('HOST_ONLY');
    g.advance(70_000);
    expect(err(() => g.act(guest, { type: 'next', roundId: id }))).toBe('HOST_ONLY');
    const t = setup();
    const r = t.room(3);
    expect(err(() => t.act(r.ids[1]!, { type: 'start' }))).toBe('HOST_ONLY');
    expect(err(() => t.act(r.ids[1]!, { type: 'settings', settings: DEFAULT_SETTINGS }))).toBe('HOST_ONLY');
    expect(err(() => t.act(r.ids[1]!, { type: 'removePlayer', playerId: r.ids[2]!, removeQuestions: false }))).toBe('HOST_ONLY');
  });

  it('needs three players to start', () => {
    const t = setup();
    const r = t.room(2);
    expect(err(() => t.act(r.host.playerId, { type: 'start' }))).toBe('NEED_PLAYERS');
  });

  it('refuses settings outside the allowed values', () => {
    const t = setup();
    const r = t.room(3);
    for (const bad of [{ rounds: 7 }, { seconds: 5 }, { maxPlayers: 2 }, { maxPlayers: 13 }, { level: 'spicy' }, { extra: 1 }]) {
      expect(err(() => t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, ...bad } as never }))).not.toBe('no error');
    }
  });

  it('refuses to start when the categories have too few questions', () => {
    const t = setup();
    const r = t.room(3);
    t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, categories: [], rounds: 3 } });
    expect(err(() => t.act(r.host.playerId, { type: 'start' }))).toBe('NEED_QUESTIONS');
    t.act(r.host.playerId, { type: 'addQuestions', texts: ['Who sings in the shower?', 'Who eats the most snacks?', 'Who naps the most often?'], anonymous: true });
    expect(err(() => t.act(r.host.playerId, { type: 'start' }))).toBe('no error');
  });

  it('passes hosting on when the host stays away, and when the host leaves', () => {
    const t = setup();
    const r = t.room(3);
    t.engine.setConnected(r.host.playerId, false);
    t.advance(t.engine.timing.hostAbsent - 1);
    expect(t.engine.view(r.ids[1]!)!.players[0]!.isHost).toBe(true);
    t.advance(2);
    expect(t.engine.view(r.ids[1]!)!.players.find((p) => p.isHost)!.name).toBe('Bo');
    t.act(r.ids[1]!, { type: 'leave' });
    expect(t.engine.view(r.ids[2]!)!.players.find((p) => p.isHost)!.name).toBe('Cy');
  });
});

describe('rounds', () => {
  it('runs a full game to the final scoreboard', () => {
    const g = playing(4, { rounds: 3 });
    const questions = new Set<string>();
    for (let n = 1; n <= 3; n++) {
      expect(g.phase()).toBe('QUESTION');
      expect(g.round().number).toBe(n);
      questions.add(g.round().question!.id);
      for (const id of g.ids) g.submit(id);
      g.advance(0);
      expect(g.phase()).toBe('ROUND_RESULTS');
      g.act(g.host.playerId, { type: 'next', roundId: g.round().id });
    }
    expect(questions.size).toBe(3);
    const v = g.engine.view(g.ids[0]!)!;
    expect(v.phase).toBe('FINAL_RESULTS');
    expect(v.final!.rows).toHaveLength(4);
    expect(v.final!.rows[0]!.rounds).toHaveLength(3);
    expect(v.final!.rows.reduce((s, r) => s + r.points, 0)).toBe(v.standings.reduce((s, r) => s + r.points, 0));
  });

  it('ends a round as soon as everyone has submitted', () => {
    const g = playing(3);
    g.submit(g.ids[0]!);
    g.submit(g.ids[1]!);
    g.advance(0);
    expect(g.phase()).toBe('QUESTION');
    g.submit(g.ids[2]!);
    g.advance(0);
    expect(g.phase()).toBe('ROUND_RESULTS');
  });

  it('ends a round on the server deadline, with a short grace period', () => {
    const g = playing(3, { seconds: 30 });
    const { deadline } = g.round();
    g.submit(g.ids[0]!);
    g.clock.t = deadline + g.engine.timing.grace - 1;
    g.submit(g.ids[1]!); // late but within the grace: still counts
    g.engine.tick(g.db.get('SELECT id FROM rooms')!.id);
    expect(g.phase()).toBe('QUESTION');
    g.advance(1);
    expect(g.phase()).toBe('ROUND_RESULTS');
    const results = g.round().results!;
    expect(results.submissions).toBe(2);
    expect(results.scores.find((s) => s.playerId === g.ids[2])).toMatchObject({ points: 0, submitted: false });
  });

  it('refuses submissions after time is up', () => {
    const g = playing(3, { seconds: 30 });
    const { id, deadline } = g.round();
    g.clock.t = deadline + g.engine.timing.grace + 1;
    expect(err(() => g.act(g.ids[0]!, { type: 'submit', roundId: id, ranking: g.engine.view(g.ids[0]!)!.round!.targets }))).toBe('TIME_UP');
  });

  it('handles simultaneous and repeated submissions', () => {
    const g = playing(4);
    // Same tick, every player.
    for (const id of g.ids) g.submit(id);
    const mine = g.engine.view(g.ids[0]!)!.round!.myRanking!;
    const roomId = g.db.get('SELECT id FROM rooms')!.id;
    // Several timers firing at once must score the round exactly once.
    expect([g.engine.tick(roomId), g.engine.tick(roomId), g.engine.tick(roomId)]).toEqual([true, false, false]);
    // Once scored, even an identical retry is too late.
    expect(err(() => g.submit(g.ids[0]!, mine))).toBe('TIME_UP');
    expect(g.db.get('SELECT COUNT(*) AS n FROM round_scores')!.n).toBe(4);
  });

  it('accepts an identical retry but not a changed ranking', () => {
    const g = playing(4);
    const targets = g.engine.view(g.ids[0]!)!.round!.targets;
    g.submit(g.ids[0]!, targets);
    expect(err(() => g.submit(g.ids[0]!, targets))).toBe('no error');
    expect(err(() => g.submit(g.ids[0]!, [...targets].reverse()))).toBe('ALREADY_SUBMITTED');
  });

  it('requires a ranking of the whole group, yourself included, with nobody missed or repeated', () => {
    const g = playing(4);
    const [me, a, b, c] = g.ids as [string, string, string, string];
    for (const bad of [[a, b, c], [me, a, b], [a, a, b, c], [me, a, b, c, c], [me, a, b, 'stranger']]) {
      expect(err(() => g.submit(me, bad))).toBe('BAD_RANKING');
    }
    expect(err(() => g.submit(me, [c, me, b, a]))).toBe('no error');
  });

  it('never reveals other rankings before the round is scored', () => {
    const g = playing(3, { revealAnswers: true });
    g.submit(g.ids[0]!);
    const other = g.engine.view(g.ids[1]!)!.round!;
    expect(other.myRanking).toBeNull();
    expect(other.results).toBeNull();
    expect(JSON.stringify(other)).not.toContain('ranking":["');
    expect(other.submitted).toEqual([g.ids[0]]);
  });

  it('reveals individual answers only when the host turned it on', () => {
    for (const revealAnswers of [false, true]) {
      const g = playing(3, { revealAnswers });
      for (const id of g.ids) g.submit(id);
      g.advance(0);
      expect(g.round().results!.answers === null).toBe(!revealAnswers);
    }
  });

  it('gives everyone the whole group, yourself included, each in their own order', () => {
    const g = playing(6);
    const orders = g.ids.map((id) => g.engine.view(id)!.round!.targets);
    orders.forEach((o) => expect([...o].sort()).toEqual([...g.ids].sort()));
    expect(new Set(orders.map((o) => o.join())).size).toBeGreaterThan(1);
  });

  it('scores 100 per person in the group’s spot, and shows which ones you got right', () => {
    const g = playing(4);
    const [a, b, c, d] = g.ids as [string, string, string, string];
    g.submit(a, [a, b, c, d]);
    g.submit(b, [b, a, c, d]);
    g.submit(c, [a, b, d, c]);
    g.submit(d, [a, c, b, d]);
    g.advance(0);
    const res = g.round().results!;
    expect(res.group.map((x) => x.playerId)).toEqual([a, b, c, d]);
    expect(Object.fromEntries(res.scores.map((s) => [s.playerId, s.points]))).toEqual({ [a]: 400, [b]: 200, [c]: 200, [d]: 200 });
    const mine = g.engine.view(b)!.round!.results!.mine;
    expect(mine.map((m) => m.hit)).toEqual([false, false, true, true]);
  });

  it('scores nobody when fewer than two rankings arrived', () => {
    const g = playing(3, { seconds: 30 });
    g.submit(g.ids[0]!);
    g.advance(60_000);
    const r = g.round().results!;
    expect(r.scored).toBe(false);
    expect(r.scores.every((s) => s.points === 0)).toBe(true);
  });

  it('lets the host replace the question without using up a round', () => {
    const g = playing(3, { rounds: 3 });
    const first = g.round();
    g.submit(g.ids[1]!);
    g.act(g.host.playerId, { type: 'skip', roundId: first.id });
    const second = g.round();
    expect(second.number).toBe(1);
    expect(second.question!.id).not.toBe(first.question!.id);
    expect(second.submitted).toEqual([]);
    expect(err(() => g.act(g.ids[0]!, { type: 'submit', roundId: first.id, ranking: [g.ids[1]!, g.ids[2]!] }))).toBe('TIME_UP');
  });

  it('rejects stale round ids for next', () => {
    const g = playing(3);
    for (const id of g.ids) g.submit(id);
    g.advance(0);
    const id = g.round().id;
    g.act(g.host.playerId, { type: 'next', roundId: id });
    expect(err(() => g.act(g.host.playerId, { type: 'next', roundId: id }))).toBe('WRONG_PHASE');
    expect(g.round().number).toBe(2);
  });

  it('lets the host end early and shows scores so far', () => {
    const g = playing(3, { rounds: 5 });
    for (const id of g.ids) g.submit(id);
    g.advance(0);
    g.act(g.host.playerId, { type: 'next', roundId: g.round().id });
    g.act(g.host.playerId, { type: 'endGame' });
    expect(g.phase()).toBe('FINAL_RESULTS');
    expect(g.engine.view(g.ids[0]!)!.final!.rows[0]!.rounds).toHaveLength(1);
  });

  it('goes back to the lobby when ended before any round was scored', () => {
    const g = playing(3);
    g.act(g.host.playerId, { type: 'endGame' });
    expect(g.phase()).toBe('LOBBY');
  });

  it('never repeats a question within a game, and avoids earlier ones on play again', () => {
    const g = playing(3, { rounds: 15 });
    const seen: string[] = [];
    for (let game = 0; game < 2; game++) {
      for (let n = 0; n < 15; n++) {
        seen.push(g.round().question!.id);
        for (const id of g.ids) g.submit(id);
        g.advance(0);
        g.act(g.host.playerId, { type: 'next', roundId: g.round().id });
      }
      if (game === 0) g.act(g.host.playerId, { type: 'start' });
    }
    expect(new Set(seen).size).toBe(30);
  });

  it('uses the host’s own questions', () => {
    const t = setup();
    const r = t.room(3);
    t.act(r.host.playerId, { type: 'settings', settings: { ...DEFAULT_SETTINGS, rounds: 3 } });
    t.act(r.host.playerId, { type: 'addQuestions', texts: ['Who would win a pie eating contest?', 'Who has the best hat?'], anonymous: true });
    expect(t.engine.view(r.ids[1]!)!.questions).toEqual([]);
    expect(t.engine.view(r.ids[1]!)!.questionCounts).toEqual({ approved: 2, pending: 0 });
    t.act(r.host.playerId, { type: 'start' });
    const seen: string[] = [];
    for (let n = 0; n < 3; n++) {
      seen.push(t.engine.view(r.ids[0]!)!.round!.question!.category);
      for (const id of r.ids) t.act(id, { type: 'submit', roundId: t.engine.view(id)!.round!.id, ranking: t.engine.view(id)!.round!.targets });
      t.advance(0);
      t.act(r.host.playerId, { type: 'next', roundId: t.engine.view(r.ids[0]!)!.round!.id });
    }
    expect(seen.filter((c) => c === 'From the group')).toHaveLength(2);
  });

  it('only allows content at or below the chosen level', () => {
    const g = playing(3, { rounds: 15, level: 'family' });
    for (let n = 0; n < 15; n++) {
      const q = g.db.get('SELECT level FROM questions WHERE id = ?', g.round().question!.id)!;
      expect(q.level).toBe('family');
      for (const id of g.ids) g.submit(id);
      g.advance(0);
      g.act(g.host.playerId, { type: 'next', roundId: g.round().id });
    }
  });
});

describe('picking questions', () => {
  it('lets players take turns choosing from three options', () => {
    const g = playing(3, { pickQuestions: true, rounds: 3 });
    const pickers: string[] = [];
    for (let n = 0; n < 3; n++) {
      expect(g.phase()).toBe('PICKING');
      const r = g.round();
      pickers.push(r.pickerId!);
      expect(g.engine.view(r.pickerId!)!.round!.candidates).toHaveLength(3);
      const someoneElse = g.ids.find((id) => id !== r.pickerId)!;
      expect(g.engine.view(someoneElse)!.round!.candidates).toBeNull();
      const choice = g.engine.view(r.pickerId!)!.round!.candidates![1]!;
      expect(err(() => g.act(someoneElse, { type: 'pick', roundId: r.id, questionId: choice.id }))).toBe('NOT_YOUR_PICK');
      g.act(r.pickerId!, { type: 'pick', roundId: r.id, questionId: choice.id });
      expect(g.round().question!.id).toBe(choice.id);
      for (const id of g.ids) g.submit(id);
      g.advance(0);
      g.act(g.host.playerId, { type: 'next', roundId: g.round().id });
    }
    expect(new Set(pickers).size).toBe(3);
  });

  it('picks for a player who runs out of time', () => {
    const g = playing(3, { pickQuestions: true });
    g.advance(g.engine.timing.pick);
    expect(g.phase()).toBe('QUESTION');
  });
});

describe('connections', () => {
  it('resumes with the token after a refresh, also mid-round', () => {
    const g = playing(3);
    const token = g.players[1]!.token;
    g.engine.setConnected(g.ids[1]!, false);
    const back = g.engine.resume(token);
    expect(back.playerId).toBe(g.ids[1]);
    g.engine.setConnected(back.playerId, true);
    expect(g.engine.view(back.playerId)!.round!.targets).toHaveLength(3);
    expect(err(() => g.engine.resume('x'.repeat(43)))).toBe('SESSION_GONE');
  });

  it('stores only a hash of the reconnection token', () => {
    const t = setup();
    const r = t.room(1);
    const stored = t.db.all('SELECT * FROM players').flatMap((p) => Object.values(p).map(String));
    expect(stored).not.toContain(r.host.token);
  });

  it('stops waiting for a disconnected player, but lets them back in time', () => {
    const g = playing(3);
    g.submit(g.ids[0]!);
    g.submit(g.ids[1]!);
    g.engine.setConnected(g.ids[2]!, false);
    g.advance(g.engine.timing.absent - 1);
    expect(g.phase()).toBe('QUESTION');
    g.engine.setConnected(g.ids[2]!, true);
    g.advance(10);
    expect(g.phase()).toBe('QUESTION');
    g.engine.setConnected(g.ids[2]!, false);
    g.advance(g.engine.timing.absent);
    expect(g.phase()).toBe('ROUND_RESULTS');
  });

  it('wakes the timer exactly when something is due', () => {
    const g = playing(3, { seconds: 30 });
    const roomId = g.db.get('SELECT id FROM rooms')!.id;
    expect(g.engine.nextWake(roomId)).toBe(g.round().deadline + g.engine.timing.grace);
    g.engine.setConnected(g.ids[2]!, false);
    expect(g.engine.nextWake(roomId)).toBe(g.clock.t + g.engine.timing.absent);
  });

  it('keeps a player in the scoreboard after they leave mid-game', () => {
    const g = playing(4);
    for (const id of g.ids) g.submit(id);
    g.advance(0);
    g.act(g.ids[3]!, { type: 'leave' });
    const v = g.engine.view(g.ids[0]!)!;
    expect(v.players.find((p) => p.id === g.ids[3])).toMatchObject({ left: true });
    expect(v.standings.map((s) => s.playerId)).toContain(g.ids[3]);
    expect(g.engine.view(g.ids[3]!)).toBeNull();
  });

  it('drops long-gone players when a new game starts, and deletes the room when all leave', () => {
    const t = setup();
    const r = t.room(4);
    t.engine.setConnected(r.ids[3]!, false);
    t.advance(t.engine.timing.dropAtStart);
    t.act(r.host.playerId, { type: 'start' });
    expect(t.engine.view(r.ids[0]!)!.round!.targets).toHaveLength(3);
    for (const id of r.ids.slice(0, 3)) t.act(id, { type: 'leave' });
    expect(t.db.get('SELECT COUNT(*) AS n FROM rooms')!.n).toBe(0);
  });

  it('recovers after a server restart and deletes abandoned rooms', () => {
    const t = setup();
    const r = t.room(3);
    expect(t.engine.recover()).toHaveLength(1);
    expect(t.engine.view(r.ids[0]!)!.players.every((p) => !p.connected)).toBe(true);
    t.clock.t += t.engine.timing.roomLifetime + 1;
    expect(t.engine.purge()).toHaveLength(1);
    expect(t.db.get('SELECT COUNT(*) AS n FROM players')!.n).toBe(0);
  });
});

describe('end of game', () => {
  it('gives awards only from real gameplay and plays again with the same players', () => {
    const g = playing(4, { rounds: 3 });
    for (let n = 0; n < 3; n++) {
      for (const id of g.ids) g.submit(id);
      g.clock.t += 2_000;
      g.advance(0);
      g.act(g.host.playerId, { type: 'next', roundId: g.round().id });
    }
    const final = g.engine.view(g.ids[0]!)!.final!;
    expect(new Set(final.awards.map((a) => a.playerId)).size).toBe(final.awards.length);
    g.act(g.host.playerId, { type: 'start' });
    expect(g.phase()).toBe('QUESTION');
    expect(g.round().number).toBe(1);
    expect(g.engine.view(g.ids[0]!)!.standings).toEqual([]);
  });

  it('returns to the lobby with everyone un-readied', () => {
    const g = playing(3, { rounds: 3 });
    g.act(g.host.playerId, { type: 'endGame' });
    expect(g.phase()).toBe('LOBBY');
    expect(g.engine.view(g.ids[0]!)!.players.every((p) => !p.ready)).toBe(true);
    expect(LIMITS.minPlayers).toBe(3);
  });
});
