import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  CATEGORIES, DEFAULT_SETTINGS, LEVELS, LIMITS,
  type ErrorCode, type FinalView, type Phase, type QuestionView, type ResultsView,
  type RoomView, type RoundView, type Settings,
} from '../shared/protocol.ts';
import { consensus, MIN_SUBMISSIONS, predict, standings, type Rankings } from '../shared/scoring.ts';
import type { Action } from '../shared/schema.ts';
import type { Db, Row } from './db.ts';

export class GameError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}
const fail = (code: ErrorCode): never => {
  throw new GameError(code);
};

export const TIMING = {
  /** The question shows alone this long before the countdown starts. */
  intro: 3_000,
  /** Submissions still count this long after zero, to absorb network delay. */
  grace: 800,
  pick: 25_000,
  /** A round stops waiting for a player this long after they disconnect. */
  absent: 12_000,
  /** Another player becomes host this long after the host disconnects. */
  hostAbsent: 20_000,
  /** A new game starts without players who have been gone this long. */
  dropAtStart: 180_000,
  roomLifetime: 6 * 3_600_000,
};
export type Timing = typeof TIMING;

/** Every allowed phase change. Anything else is a bug or a stale request. */
const TRANSITIONS: Record<Phase, readonly Phase[]> = {
  LOBBY: ['PICKING', 'QUESTION'],
  PICKING: ['QUESTION', 'FINAL_RESULTS', 'LOBBY'],
  QUESTION: ['QUESTION', 'ROUND_RESULTS', 'FINAL_RESULTS', 'LOBBY'],
  ROUND_RESULTS: ['PICKING', 'QUESTION', 'FINAL_RESULTS'],
  FINAL_RESULTS: ['PICKING', 'QUESTION', 'LOBBY'],
};

const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const nameKey = (name: string) => name.normalize('NFKC').toLowerCase();
const CATEGORY_NAME = new Map<string, string>(CATEGORIES.map((c) => [c.id, c.name]));

export interface EngineOptions {
  now?: () => number;
  /** Integer in [0, max). */
  random?: (max: number) => number;
  timing?: Partial<Timing>;
}

type PlayerAction = Exclude<Action, { type: 'create' | 'join' | 'resume' }>;

/**
 * The authoritative game. All state lives in the database; this class holds none, so a server
 * restart loses nothing. Node runs it on one thread and every change is one transaction, which is
 * what makes simultaneous submissions and double clicks safe.
 */
export class Engine {
  readonly timing: Timing;
  private readonly db: Db;
  private readonly now: () => number;
  private readonly random: (max: number) => number;

  constructor(db: Db, options: EngineOptions = {}) {
    this.db = db;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? ((max) => randomInt(max));
    this.timing = { ...TIMING, ...options.timing };
  }

  // ---- joining ----

  create(name: string, avatar: string) {
    return this.db.tx(() => {
      const roomId = randomUUID();
      const now = this.now();
      let code = '';
      do {
        code = Array.from({ length: 5 }, () => CODE_LETTERS[this.random(CODE_LETTERS.length)]).join('');
      } while (this.db.get('SELECT 1 FROM rooms WHERE code = ?', code));
      this.db.run("INSERT INTO rooms (id, code, phase, created_at, last_active_at) VALUES (?, ?, 'LOBBY', ?, ?)", roomId, code, now, now);
      this.saveSettings(roomId, DEFAULT_SETTINGS);
      const player = this.addPlayer(roomId, name, avatar);
      this.db.run('UPDATE rooms SET host_id = ? WHERE id = ?', player.playerId, roomId);
      return player;
    });
  }

  join(code: string, name: string, avatar: string) {
    return this.db.tx(() => {
      const room = this.db.get('SELECT * FROM rooms WHERE code = ?', code) ?? fail('ROOM_NOT_FOUND');
      if (room.phase !== 'LOBBY') fail('GAME_STARTED');
      const present = this.present(room.id);
      if (present.length >= this.settings(room.id).maxPlayers) fail('ROOM_FULL');
      if (present.some((p) => p.name_key === nameKey(name))) fail('NAME_TAKEN');
      this.touch(room.id);
      return this.addPlayer(room.id, name, avatar);
    });
  }

  resume(token: string) {
    const player =
      this.db.get('SELECT id, room_id FROM players WHERE token_hash = ? AND left_at IS NULL', hashToken(token)) ??
      fail('SESSION_GONE');
    return { playerId: player.id as string, roomId: player.room_id as string };
  }

  private addPlayer(roomId: string, name: string, avatar: string) {
    const playerId = randomUUID();
    const token = randomBytes(32).toString('base64url');
    const seat = this.db.get('SELECT COALESCE(MAX(seat), -1) + 1 AS seat FROM players WHERE room_id = ?', roomId)!.seat;
    this.db.run(
      'INSERT INTO players (id, room_id, seat, name, name_key, avatar, token_hash, disconnected_at, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      playerId, roomId, seat, name, nameKey(name), avatar, hashToken(token), this.now(), this.now(),
    );
    return { playerId, roomId, token };
  }

  setConnected(playerId: string, connected: boolean) {
    const player = this.db.get('SELECT room_id FROM players WHERE id = ? AND left_at IS NULL', playerId);
    if (!player) return;
    this.db.run('UPDATE players SET connected = ?, disconnected_at = ? WHERE id = ?', connected ? 1 : 0, connected ? null : this.now(), playerId);
    this.touch(player.room_id);
  }

  // ---- player actions ----

  act(playerId: string, action: PlayerAction): { removed?: string } {
    return this.db.tx(() => {
      const me = this.db.get('SELECT * FROM players WHERE id = ? AND left_at IS NULL', playerId) ?? fail('NOT_IN_ROOM');
      const room = this.room(me.room_id);
      const hostOnly = () => void (room.host_id === playerId || fail('HOST_ONLY'));
      const during = (...phases: Phase[]) => void (phases.includes(room.phase) || fail('WRONG_PHASE'));
      const currentRound = (id: string) => {
        const round = this.currentRound(room);
        return round && round.id === id ? round : fail('WRONG_PHASE');
      };
      this.touch(room.id);

      switch (action.type) {
        case 'ready':
          during('LOBBY');
          this.db.run('UPDATE players SET ready = ? WHERE id = ?', action.ready ? 1 : 0, playerId);
          return {};
        case 'settings':
          hostOnly();
          during('LOBBY');
          if (action.settings.maxPlayers < this.present(room.id).length) fail('TOO_FEW_SEATS');
          this.saveSettings(room.id, action.settings);
          return {};
        case 'addQuestion': {
          hostOnly();
          during('LOBBY');
          const { count } = this.db.get('SELECT COUNT(*) AS count FROM questions WHERE room_id = ? AND active = 1', room.id)!;
          if (count >= LIMITS.customQuestions) fail('TOO_MANY_QUESTIONS');
          this.db.run("INSERT INTO questions (id, level, text, room_id) VALUES (?, 'family', ?, ?)", randomUUID(), action.text, room.id);
          return {};
        }
        case 'removeQuestion':
          hostOnly();
          during('LOBBY');
          // Kept but retired: earlier games may refer to it.
          this.db.run('UPDATE questions SET active = 0 WHERE id = ? AND room_id = ?', action.questionId, room.id);
          return {};
        case 'removePlayer':
          hostOnly();
          during('LOBBY');
          if (action.playerId === playerId) fail('BAD_REQUEST');
          if (!this.present(room.id).some((p) => p.id === action.playerId)) fail('BAD_REQUEST');
          this.depart(room, action.playerId);
          return { removed: action.playerId };
        case 'leave':
          this.depart(room, playerId);
          return { removed: playerId };
        case 'start':
          hostOnly();
          during('LOBBY', 'FINAL_RESULTS');
          this.startGame(room);
          return {};
        case 'pick': {
          during('PICKING');
          const round = currentRound(action.roundId);
          if (round.picker_id !== playerId) fail('NOT_YOUR_PICK');
          if (!this.db.get('SELECT 1 FROM round_candidates WHERE round_id = ? AND question_id = ?', round.id, action.questionId)) fail('BAD_REQUEST');
          this.openRound(room, round.id, action.questionId);
          return {};
        }
        case 'skip': {
          hostOnly();
          during('QUESTION');
          const round = currentRound(action.roundId);
          const question = this.choose(room, 1, 1)[0] ?? fail('NEED_QUESTIONS');
          this.db.run("UPDATE rounds SET status = 'skipped', ended_at = ? WHERE id = ?", this.now(), round.id);
          this.openRound(room, this.insertRound(room, round.number), question);
          return {};
        }
        case 'submit': {
          const round = this.currentRound(room);
          if (room.phase !== 'QUESTION' || round?.id !== action.roundId) fail('TIME_UP');
          this.submit(round!, playerId, action.ranking);
          return {};
        }
        case 'next': {
          hostOnly();
          during('ROUND_RESULTS');
          const round = currentRound(action.roundId);
          const { rounds } = this.db.get('SELECT rounds FROM game_sessions WHERE id = ?', room.session_id)!;
          if (round.number >= rounds || this.present(room.id).length < LIMITS.minPlayers) this.endSession(room, 'FINAL_RESULTS');
          else this.startRound(room, round.number + 1);
          return {};
        }
        case 'endGame':
          hostOnly();
          during('PICKING', 'QUESTION', 'ROUND_RESULTS');
          this.abort(room);
          return {};
        case 'lobby':
          hostOnly();
          during('FINAL_RESULTS');
          this.toLobby(room);
          return {};
      }
    });
  }

  private submit(round: Row, playerId: string, ranking: string[]) {
    const now = this.now();
    if (now > round.deadline + this.timing.grace) fail('TIME_UP');
    // Everyone ranks the whole group, themselves included.
    const targets = this.participants(round.id);
    if (!targets.includes(playerId)) fail('BAD_REQUEST'); // not part of this round
    if (ranking.length !== targets.length || new Set(ranking).size !== ranking.length || !ranking.every((id) => targets.includes(id))) fail('BAD_RANKING');

    const earlier = this.rankings(round.id).get(playerId);
    if (earlier) {
      // The same ranking again is a retry after a lost reply, so it is fine.
      if (earlier.join() === ranking.join()) return;
      fail('ALREADY_SUBMITTED');
    }
    this.db.run('INSERT INTO submissions VALUES (?, ?, ?)', round.id, playerId, now);
    ranking.forEach((target, i) => this.db.run('INSERT INTO submission_items VALUES (?, ?, ?, ?)', round.id, playerId, i + 1, target));
  }

  // ---- time ----

  /** Apply everything that is due now. Safe to call at any time, any number of times. */
  tick(roomId: string): boolean {
    return this.db.tx(() => {
      let room = this.db.get('SELECT * FROM rooms WHERE id = ?', roomId);
      if (!room) return false;
      const now = this.now();
      let changed = false;

      const host = this.db.get('SELECT * FROM players WHERE id = ?', room.host_id);
      if (host && !host.connected && now >= host.disconnected_at + this.timing.hostAbsent) {
        const heir = this.present(roomId).find((p) => p.connected);
        if (heir) {
          this.db.run('UPDATE rooms SET host_id = ? WHERE id = ?', heir.id, roomId);
          room = this.room(roomId);
          changed = true;
        }
      }

      const round = this.currentRound(room);
      if (room.phase === 'PICKING' && round) {
        const picker = this.db.get('SELECT * FROM players WHERE id = ?', round.picker_id)!;
        if (now >= round.deadline || this.isAbsent(picker, now)) {
          const options = this.db.all('SELECT question_id FROM round_candidates WHERE round_id = ? ORDER BY question_id', round.id);
          this.openRound(room, round.id, options[this.random(options.length)]!.question_id);
          changed = true;
        }
      } else if (room.phase === 'QUESTION' && round && (now >= round.deadline + this.timing.grace || this.everyoneDone(round.id, now))) {
        this.finishRound(room, round);
        changed = true;
      }
      return changed;
    });
  }

  /** When `tick` next has something to do, or null. */
  nextWake(roomId: string): number | null {
    const room = this.db.get('SELECT * FROM rooms WHERE id = ?', roomId);
    if (!room) return null;
    const times: number[] = [];
    const present = this.present(roomId);
    const host = present.find((p) => p.id === room.host_id);
    if (host && !host.connected && present.some((p) => p.connected)) times.push(host.disconnected_at + this.timing.hostAbsent);
    const round = this.currentRound(room);
    if (round && (room.phase === 'PICKING' || room.phase === 'QUESTION')) {
      times.push(round.deadline + (room.phase === 'QUESTION' ? this.timing.grace : 0));
      for (const p of present) {
        if (!p.connected) times.push(p.disconnected_at + this.timing.absent);
      }
    }
    // Absence times already in the past were handled by the last tick.
    const future = times.filter((t) => t > this.now());
    return future.length ? Math.min(...future) : null;
  }

  private isAbsent(player: Row, now: number) {
    return player.left_at !== null || (!player.connected && now >= player.disconnected_at + this.timing.absent);
  }

  private everyoneDone(roundId: string, now: number) {
    const submitted = new Set(this.db.all('SELECT player_id FROM submissions WHERE round_id = ?', roundId).map((s) => s.player_id));
    if (submitted.size === 0) return false;
    return this.db
      .all('SELECT p.* FROM round_players rp JOIN players p ON p.id = rp.player_id WHERE rp.round_id = ?', roundId)
      .every((p) => submitted.has(p.id) || this.isAbsent(p, now));
  }

  /** Called once at boot: nobody can be connected yet. */
  recover(): string[] {
    this.db.run('UPDATE players SET connected = 0, disconnected_at = ? WHERE connected = 1', this.now());
    return this.db.all('SELECT id FROM rooms').map((r) => r.id);
  }

  /** Delete abandoned rooms with everything in them. */
  purge(): string[] {
    const cutoff = this.now() - this.timing.roomLifetime;
    const old = this.db.all(
      'SELECT id FROM rooms r WHERE last_active_at < ? AND NOT EXISTS (SELECT 1 FROM players p WHERE p.room_id = r.id AND p.connected = 1)', cutoff,
    );
    old.forEach((r) => this.db.run('DELETE FROM rooms WHERE id = ?', r.id));
    return old.map((r) => r.id);
  }

  // ---- game flow ----

  private setPhase(room: Row, to: Phase) {
    const from = this.room(room.id).phase as Phase;
    if (!TRANSITIONS[from].includes(to)) throw new Error(`Illegal transition ${from} -> ${to}`);
    this.db.run('UPDATE rooms SET phase = ? WHERE id = ?', to, room.id);
  }

  private startGame(room: Row) {
    const now = this.now();
    for (const p of this.present(room.id)) {
      if (!p.connected && now - p.disconnected_at >= this.timing.dropAtStart) {
        this.db.run('UPDATE players SET left_at = ? WHERE id = ?', now, p.id);
      }
    }
    if (this.present(room.id).length < LIMITS.minPlayers) fail('NEED_PLAYERS');
    const settings = this.settings(room.id);
    if (this.pool(room.id, settings).length < settings.rounds) fail('NEED_QUESTIONS');

    const sessionId = randomUUID();
    const { number } = this.db.get('SELECT COUNT(*) + 1 AS number FROM game_sessions WHERE room_id = ?', room.id)!;
    this.db.run('INSERT INTO game_sessions (id, room_id, number, rounds, started_at) VALUES (?, ?, ?, ?, ?)', sessionId, room.id, number, settings.rounds, now);
    this.db.run('UPDATE rooms SET session_id = ? WHERE id = ?', sessionId, room.id);
    this.startRound({ ...room, session_id: sessionId }, 1);
  }

  private startRound(room: Row, number: number) {
    const settings = this.settings(room.id);
    const roundId = this.insertRound(room, number);
    if (!settings.pickQuestions) {
      const question = this.choose(room, 1, settings.rounds - number + 1)[0] ?? fail('NEED_QUESTIONS');
      this.openRound(room, roundId, question);
      return;
    }
    // Whoever has picked least goes next, in seat order.
    const picked = new Map(
      this.db.all('SELECT picker_id, COUNT(*) AS n FROM rounds WHERE session_id = ? AND picker_id IS NOT NULL GROUP BY picker_id', room.session_id).map((r) => [r.picker_id, r.n as number]),
    );
    const present = this.present(room.id);
    const candidates = present.some((p) => p.connected) ? present.filter((p) => p.connected) : present;
    const picker = candidates.reduce((a, b) => ((picked.get(b.id) ?? 0) < (picked.get(a.id) ?? 0) ? b : a));
    this.db.run('UPDATE rounds SET picker_id = ?, deadline = ? WHERE id = ?', picker.id, this.now() + this.timing.pick, roundId);
    for (const q of this.choose(room, 3, settings.rounds - number + 1)) this.db.run('INSERT INTO round_candidates VALUES (?, ?)', roundId, q);
    this.setPhase(room, 'PICKING');
  }

  private insertRound(room: Row, number: number): string {
    const id = randomUUID();
    this.db.run("INSERT INTO rounds (id, session_id, number, status, starts_at, deadline) VALUES (?, ?, ?, 'picking', ?, ?)", id, room.session_id, number, this.now(), this.now());
    return id;
  }

  private openRound(room: Row, roundId: string, questionId: string) {
    const startsAt = this.now() + this.timing.intro;
    this.db.run(
      "UPDATE rounds SET status = 'open', question_id = ?, starts_at = ?, deadline = ? WHERE id = ?",
      questionId, startsAt, startsAt + this.settings(room.id).seconds * 1000, roundId,
    );
    for (const p of this.present(room.id)) this.db.run('INSERT INTO round_players VALUES (?, ?)', roundId, p.id);
    this.setPhase(room, 'QUESTION');
  }

  private finishRound(room: Row, round: Row) {
    // Only one caller can ever flip open -> scored, so a round is never scored twice.
    if (this.db.run("UPDATE rounds SET status = 'scored', ended_at = ? WHERE id = ? AND status = 'open'", this.now(), round.id) !== 1) return;
    const participants = this.participants(round.id);
    const rankings = this.rankings(round.id);
    for (const r of consensus(participants, rankings)) {
      this.db.run('INSERT INTO round_results VALUES (?, ?, ?, ?, ?)', round.id, r.id, r.share, r.averagePlace, r.place);
    }
    for (const id of participants) {
      const { points, accuracy } = predict(id, participants, rankings);
      this.db.run('INSERT INTO round_scores VALUES (?, ?, ?, ?)', round.id, id, points, accuracy);
    }
    this.setPhase(room, 'ROUND_RESULTS');
  }

  private endSession(room: Row, to: 'FINAL_RESULTS' | 'LOBBY') {
    this.db.run('UPDATE game_sessions SET ended_at = ? WHERE id = ?', this.now(), room.session_id);
    if (to === 'LOBBY') this.toLobby(room);
    else this.setPhase(room, to);
  }

  /** End early: show the scores if there are any. */
  private abort(room: Row) {
    this.db.run("UPDATE rounds SET status = 'skipped', ended_at = ? WHERE session_id = ? AND status IN ('open', 'picking')", this.now(), room.session_id);
    const scored = this.db.get("SELECT 1 FROM rounds WHERE session_id = ? AND status = 'scored'", room.session_id);
    this.endSession(room, scored ? 'FINAL_RESULTS' : 'LOBBY');
  }

  private toLobby(room: Row) {
    this.db.run('UPDATE players SET ready = 0 WHERE room_id = ?', room.id);
    this.db.run('UPDATE rooms SET session_id = NULL WHERE id = ?', room.id);
    this.setPhase(room, 'LOBBY');
  }

  private depart(room: Row, playerId: string) {
    this.db.run('UPDATE players SET left_at = ?, connected = 0, ready = 0 WHERE id = ?', this.now(), playerId);
    const rest = this.present(room.id);
    if (rest.length === 0) {
      this.db.run('DELETE FROM rooms WHERE id = ?', room.id);
      return;
    }
    if (room.host_id === playerId) {
      this.db.run('UPDATE rooms SET host_id = ? WHERE id = ?', (rest.find((p) => p.connected) ?? rest[0]!).id, room.id);
    }
    if (room.phase === 'PICKING' && rest.length < LIMITS.minPlayers) this.abort(room);
  }

  // ---- questions ----

  private pool(roomId: string, settings: Settings): Row[] {
    const levels = LEVELS.slice(0, LEVELS.indexOf(settings.level) + 1) as string[];
    return this.db
      .all(
        `SELECT id, level, room_id FROM questions WHERE active = 1 AND
         (room_id = ?1 OR (room_id IS NULL AND category_id IN (SELECT category_id FROM room_categories WHERE room_id = ?1)))
         ORDER BY id`, roomId,
      )
      .filter((q) => q.room_id !== null || levels.includes(q.level));
  }

  /** Never repeats within a game, and avoids earlier games in this room while it can. */
  private choose(room: Row, count: number, roundsLeft: number): string[] {
    const used = this.db.all(
      'SELECT DISTINCT r.question_id AS id, r.session_id AS session FROM rounds r JOIN game_sessions s ON s.id = r.session_id WHERE s.room_id = ? AND r.question_id IS NOT NULL', room.id,
    );
    const thisGame = new Set(used.filter((u) => u.session === room.session_id).map((u) => u.id));
    const ever = new Set(used.map((u) => u.id));
    const available = this.pool(room.id, this.settings(room.id)).filter((q) => !thisGame.has(q.id));
    const result: string[] = [];
    while (result.length < count) {
      const left = available.filter((q) => !result.includes(q.id));
      const fresh = left.filter((q) => !ever.has(q.id));
      const from = fresh.length ? fresh : left;
      if (!from.length) break;
      // The host's own questions are spread over the game so that they all come up.
      const own = from.filter((q) => q.room_id !== null);
      const bank = from.filter((q) => q.room_id === null);
      const wantOwn = own.length > 0 && !result.some((id) => own.some((o) => o.id === id)) && this.random(Math.max(1, roundsLeft)) < own.length;
      const list = wantOwn || !bank.length ? own : bank;
      result.push(list[this.random(list.length)]!.id);
    }
    return result;
  }

  // ---- reading ----

  private room(id: string): Row {
    return this.db.get('SELECT * FROM rooms WHERE id = ?', id) ?? fail('SESSION_GONE');
  }
  private touch(roomId: string) {
    this.db.run('UPDATE rooms SET last_active_at = ? WHERE id = ?', this.now(), roomId);
  }
  private present(roomId: string): Row[] {
    return this.db.all('SELECT * FROM players WHERE room_id = ? AND left_at IS NULL ORDER BY seat', roomId);
  }
  private participants(roundId: string): string[] {
    return this.db.all('SELECT p.id FROM round_players rp JOIN players p ON p.id = rp.player_id WHERE rp.round_id = ? ORDER BY p.seat', roundId).map((p) => p.id);
  }
  private rankings(roundId: string): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const r of this.db.all('SELECT player_id, target_id FROM submission_items WHERE round_id = ? ORDER BY player_id, position', roundId)) {
      map.set(r.player_id, [...(map.get(r.player_id) ?? []), r.target_id]);
    }
    return map;
  }
  private currentRound(room: Row): Row | undefined {
    if (!room.session_id) return undefined;
    return this.db.get("SELECT * FROM rounds WHERE session_id = ? AND status <> 'skipped' ORDER BY number DESC LIMIT 1", room.session_id);
  }

  private settings(roomId: string): Settings {
    const s = this.db.get('SELECT * FROM room_settings WHERE room_id = ?', roomId)!;
    const on = new Set(this.db.all('SELECT category_id FROM room_categories WHERE room_id = ?', roomId).map((c) => c.category_id));
    return {
      rounds: s.rounds, seconds: s.seconds, maxPlayers: s.max_players, level: s.level,
      categories: CATEGORIES.map((c) => c.id).filter((id) => on.has(id)),
      revealAnswers: !!s.reveal_answers, pickQuestions: !!s.pick_questions,
    };
  }
  private saveSettings(roomId: string, s: Settings) {
    this.db.run('INSERT OR REPLACE INTO room_settings VALUES (?, ?, ?, ?, ?, ?, ?)', roomId, s.rounds, s.seconds, s.maxPlayers, s.level, +s.revealAnswers, +s.pickQuestions);
    this.db.run('DELETE FROM room_categories WHERE room_id = ?', roomId);
    for (const c of s.categories) this.db.run('INSERT INTO room_categories VALUES (?, ?)', roomId, c);
  }

  /** What one player may see. Other people's rankings never appear before the round is scored. */
  view(playerId: string): RoomView | null {
    const me = this.db.get('SELECT * FROM players WHERE id = ? AND left_at IS NULL', playerId);
    if (!me) return null;
    const room = this.room(me.room_id);
    const phase = room.phase as Phase;
    const settings = this.settings(room.id);
    const isHost = room.host_id === playerId;
    const round = this.currentRound(room);
    const inGame = room.session_id
      ? new Set(this.db.all('SELECT DISTINCT rp.player_id AS id FROM round_players rp JOIN rounds r ON r.id = rp.round_id WHERE r.session_id = ?', room.session_id).map((r) => r.id))
      : new Set<string>();
    const custom = this.db.all('SELECT id, text FROM questions WHERE room_id = ? AND active = 1 ORDER BY rowid', room.id);
    const players = this.db
      .all('SELECT * FROM players WHERE room_id = ? ORDER BY seat', room.id)
      .filter((p) => p.left_at === null || inGame.has(p.id))
      .map((p) => ({
        id: p.id, name: p.name, avatar: p.avatar, isHost: p.id === room.host_id,
        ready: !!p.ready, connected: !!p.connected, left: p.left_at !== null,
      }));
    return {
      code: room.code, me: playerId, phase, settings, players,
      customQuestions: isHost ? custom.map((q) => ({ id: q.id, text: q.text })) : [],
      customCount: custom.length,
      round: round ? this.roundView(room, round, playerId, settings) : null,
      standings: room.session_id ? this.standingsView(room.session_id) : [],
      final: phase === 'FINAL_RESULTS' ? this.finalView(room.session_id) : null,
    };
  }

  private question(id: string | null): QuestionView | null {
    const q = id ? this.db.get('SELECT * FROM questions WHERE id = ?', id) : undefined;
    return q ? { id: q.id, text: q.text, category: q.category_id ? CATEGORY_NAME.get(q.category_id)! : 'Your own' } : null;
  }

  private roundView(room: Row, round: Row, playerId: string, settings: Settings): RoundView {
    const participants = this.participants(round.id);
    const rankings = this.rankings(round.id);
    const order = (id: string) => createHash('sha256').update(`${round.id}|${playerId}|${id}`).digest('hex');
    return {
      id: round.id,
      number: round.number,
      total: this.db.get('SELECT rounds FROM game_sessions WHERE id = ?', room.session_id)!.rounds,
      question: this.question(round.question_id),
      startsAt: round.starts_at,
      deadline: round.deadline,
      pickerId: round.picker_id,
      candidates:
        round.status === 'picking' && round.picker_id === playerId
          ? this.db.all('SELECT question_id FROM round_candidates WHERE round_id = ?', round.id).map((c) => this.question(c.question_id)!)
          : null,
      targets: participants.includes(playerId) ? [...participants].sort((a, b) => (order(a) < order(b) ? -1 : 1)) : [],
      myRanking: rankings.get(playerId) ?? null,
      submitted: [...rankings.keys()],
      results: round.status === 'scored' ? this.resultsView(round, playerId, participants, rankings, settings) : null,
    };
  }

  private resultsView(round: Row, playerId: string, participants: string[], rankings: Rankings, settings: Settings): ResultsView {
    const group = consensus(participants, rankings);
    const scores = this.db.all('SELECT player_id, points, accuracy FROM round_scores WHERE round_id = ?', round.id);
    return {
      scored: rankings.size >= MIN_SUBMISSIONS,
      submissions: rankings.size,
      group: group.map((g) => ({ playerId: g.id, averagePlace: g.averagePlace, place: g.place })),
      scores: standings(scores.map((s) => ({ playerId: s.player_id as string, points: s.points as number })))
        .map((s) => ({ playerId: s.playerId, points: s.points, submitted: rankings.has(s.playerId) })),
      mine: predict(playerId, participants, rankings).comparison.map(({ id, ...c }) => ({ playerId: id, ...c })),
      highlights: rankings.size >= MIN_SUBMISSIONS ? this.highlights(group, rankings, scores) : [],
      answers: settings.revealAnswers ? [...rankings].map(([id, ranking]) => ({ playerId: id, ranking: [...ranking] })) : null,
    };
  }

  private name(id: string): string {
    return this.db.get('SELECT name FROM players WHERE id = ?', id)!.name;
  }
  private names(ids: string[]): string {
    const n = ids.map((id) => this.name(id));
    return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`;
  }

  private highlights(group: ReturnType<typeof consensus>, rankings: Rankings, scores: Row[]): ResultsView['highlights'] {
    const list: ResultsView['highlights'] = [];
    const top = group.filter((g) => g.place === 1);
    if (top.length > 1) list.push({ kind: 'tie', title: 'Too close to call', text: `${this.names(top.map((t) => t.id))} share first place.` });
    else if (top[0] && top[0].share! > 1 - 1e-9) list.push({ kind: 'unanimous', title: 'Unanimous', text: `Everyone put ${this.name(top[0].id)} at the top.` });

    // First on one list and last on another. Doesn't say whose, as answers may be private.
    const divided = group.find((g) => {
      const spots = [...rankings.values()].filter((r) => r.includes(g.id) && r.length > 2).map((r) => (r[0] === g.id ? 'first' : r.at(-1) === g.id ? 'last' : ''));
      return spots.includes('first') && spots.includes('last');
    });
    if (divided) list.push({ kind: 'divided', title: 'Split decision', text: `One of you put ${this.name(divided.id)} first. Someone else put ${this.name(divided.id)} last.` });

    const perfect = scores.filter((s) => s.accuracy === 1).map((s) => s.player_id);
    if (perfect.length) list.push({ kind: 'perfect', title: 'Perfect read', text: `${this.names(perfect)} put everyone in exactly the right spot.` });
    // Guessing at random puts about one person in the right spot, whatever the group size.
    const hits = scores.filter((s) => rankings.has(s.player_id)).map((s) => Math.round((s.points as number) / 100));
    const average = hits.reduce((a, b) => a + b, 0) / hits.length;
    if (average < 1) list.push({ kind: 'surprise', title: 'Nobody saw that coming', text: `On average, you got ${average.toFixed(1)} people in the right spot.` });
    return list.slice(0, 3);
  }

  private roundScores(sessionId: string): Row[] {
    return this.db.all(
      `SELECT r.number, s.player_id, s.points, s.accuracy, r.starts_at, sub.submitted_at, res.place
       FROM round_scores s JOIN rounds r ON r.id = s.round_id
       LEFT JOIN submissions sub ON sub.round_id = s.round_id AND sub.player_id = s.player_id
       LEFT JOIN round_results res ON res.round_id = s.round_id AND res.player_id = s.player_id
       WHERE r.session_id = ? AND r.status = 'scored' ORDER BY r.number`, sessionId,
    );
  }

  private standingsView(sessionId: string): RoomView['standings'] {
    const rows = this.roundScores(sessionId);
    const last = Math.max(0, ...rows.map((r) => r.number));
    const upTo = (max: number) => {
      const totals = new Map<string, number>();
      for (const r of rows) if (r.number <= max) totals.set(r.player_id, (totals.get(r.player_id) ?? 0) + r.points);
      return standings([...totals].map(([playerId, points]) => ({ playerId, points })));
    };
    const before = new Map(upTo(last - 1).map((s) => [s.playerId, s.place]));
    return upTo(last).map((s) => ({ ...s, previousPlace: before.get(s.playerId) ?? null }));
  }

  private finalView(sessionId: string): FinalView {
    const scores = this.roundScores(sessionId);
    const numbers = [...new Set(scores.map((s) => s.number as number))];
    const of = (id: string) => scores.filter((s) => s.player_id === id);
    const rows = this.standingsView(sessionId).map((s) => ({
      playerId: s.playerId, points: s.points, place: s.place,
      rounds: numbers.map((n) => {
        const score = of(s.playerId).find((x) => x.number === n);
        return score && score.submitted_at !== null ? (score.points as number) : null;
      }),
    }));
    return { rows, awards: numbers.length < 2 ? [] : this.awards(rows, of) };
  }

  private awards(rows: FinalView['rows'], of: (id: string) => Row[]): FinalView['awards'] {
    const awards: FinalView['awards'] = [];
    const taken = new Set<string>();
    /** Highest value wins, one award per person; an exact tie means nobody clearly earned it. */
    const give = (title: string, value: (id: string) => number | null, text: (id: string, v: number) => string) => {
      const ranked = rows
        .filter((r) => !taken.has(r.playerId))
        .map((r) => ({ id: r.playerId, v: value(r.playerId) }))
        .filter((r): r is { id: string; v: number } => r.v !== null)
        .sort((a, b) => b.v - a.v);
      if (!ranked[0] || ranked[0].v === ranked[1]?.v) return;
      taken.add(ranked[0].id);
      awards.push({ title, playerId: ranked[0].id, text: text(ranked[0].id, ranked[0].v) });
    };
    const submitted = (id: string) => of(id).filter((s) => s.submitted_at !== null);
    const answeredAll = (id: string) => submitted(id).length === rows[0]!.rounds.length;

    give('Crowd favourite', (id) => of(id).filter((s) => s.place === 1).length || null, (_, v) => `Ranked first by the group ${v === 1 ? 'once' : `${v} times`}`);
    give('Mind reader', (id) => { const best = Math.max(0, ...of(id).map((s) => s.accuracy ?? 0)); return best >= 0.8 ? best : null; }, (id, v) => {
      const round = of(id).find((s) => s.accuracy === v)!;
      return `Got ${Math.round(round.points / 100)} of ${Math.round(round.points / 100 / v)} in the right spot in round ${round.number}`;
    });
    give('Quick thinker', (id) => (answeredAll(id) ? -submitted(id).reduce((t, s) => t + Math.max(0, s.submitted_at - s.starts_at), 0) / submitted(id).length : null), (_, v) => `Submitted in ${Math.max(1, Math.round(-v / 1000))} seconds on average`);
    give('Own opinion', (id) => (answeredAll(id) ? -submitted(id).reduce((t, s) => t + s.points, 0) : null), () => 'Sees this group like nobody else does');
    return awards;
  }
}
