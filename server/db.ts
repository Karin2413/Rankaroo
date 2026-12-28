import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { CATEGORIES, LEVELS } from '../shared/protocol.ts';
import { QUESTIONS } from './questions.ts';

const SCHEMA = /* sql */ `
CREATE TABLE IF NOT EXISTS categories (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS rooms (
  id             TEXT PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  phase          TEXT NOT NULL CHECK (phase IN ('LOBBY','PICKING','QUESTION','ROUND_RESULTS','FINAL_RESULTS')),
  host_id        TEXT REFERENCES players(id) DEFERRABLE INITIALLY DEFERRED,
  session_id     TEXT REFERENCES game_sessions(id) DEFERRABLE INITIALLY DEFERRED,
  created_at     INTEGER NOT NULL,
  last_active_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS rooms_last_active ON rooms(last_active_at);

CREATE TABLE IF NOT EXISTS room_settings (
  room_id        TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  rounds         INTEGER NOT NULL CHECK (rounds BETWEEN 1 AND 20),
  seconds        INTEGER NOT NULL CHECK (seconds BETWEEN 1 AND 300),
  max_players    INTEGER NOT NULL CHECK (max_players BETWEEN 3 AND 12),
  level          TEXT NOT NULL CHECK (level IN ('family','friends','adults')),
  reveal_answers INTEGER NOT NULL CHECK (reveal_answers IN (0,1)),
  pick_questions INTEGER NOT NULL CHECK (pick_questions IN (0,1))
) STRICT;
CREATE TABLE IF NOT EXISTS room_categories (
  room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id),
  PRIMARY KEY (room_id, category_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS players (
  id              TEXT PRIMARY KEY,
  room_id         TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  seat            INTEGER NOT NULL,
  name            TEXT NOT NULL,
  name_key        TEXT NOT NULL,
  avatar          TEXT NOT NULL,
  token_hash      TEXT NOT NULL UNIQUE,
  ready           INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0,1)),
  connected       INTEGER NOT NULL DEFAULT 0 CHECK (connected IN (0,1)),
  disconnected_at INTEGER,
  joined_at       INTEGER NOT NULL,
  left_at         INTEGER,
  UNIQUE (room_id, seat)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS players_name ON players(room_id, name_key) WHERE left_at IS NULL;

CREATE TABLE IF NOT EXISTS questions (
  id          TEXT PRIMARY KEY,
  category_id TEXT REFERENCES categories(id),
  level       TEXT NOT NULL CHECK (level IN ('family','friends','adults')),
  text        TEXT NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  room_id     TEXT REFERENCES rooms(id) ON DELETE CASCADE,
  CHECK ((category_id IS NULL) <> (room_id IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS questions_room ON questions(room_id);
CREATE INDEX IF NOT EXISTS questions_category ON questions(category_id, level);

CREATE TABLE IF NOT EXISTS game_sessions (
  id         TEXT PRIMARY KEY,
  room_id    TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  number     INTEGER NOT NULL,
  rounds     INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  UNIQUE (room_id, number)
) STRICT;

CREATE TABLE IF NOT EXISTS rounds (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  number      INTEGER NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('picking','open','scored','skipped')),
  question_id TEXT REFERENCES questions(id),
  picker_id   TEXT REFERENCES players(id),
  starts_at   INTEGER NOT NULL,
  deadline    INTEGER NOT NULL,
  ended_at    INTEGER
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS rounds_number ON rounds(session_id, number) WHERE status <> 'skipped';
CREATE TABLE IF NOT EXISTS round_candidates (
  round_id    TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id),
  PRIMARY KEY (round_id, question_id)
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS round_players (
  round_id  TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id),
  PRIMARY KEY (round_id, player_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS submissions (
  round_id     TEXT NOT NULL,
  player_id    TEXT NOT NULL,
  submitted_at INTEGER NOT NULL,
  PRIMARY KEY (round_id, player_id),
  FOREIGN KEY (round_id, player_id) REFERENCES round_players(round_id, player_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS submission_items (
  round_id  TEXT NOT NULL,
  player_id TEXT NOT NULL,
  position  INTEGER NOT NULL CHECK (position >= 1),
  target_id TEXT NOT NULL,
  PRIMARY KEY (round_id, player_id, position),
  UNIQUE (round_id, player_id, target_id),
  FOREIGN KEY (round_id, player_id) REFERENCES submissions(round_id, player_id) ON DELETE CASCADE,
  FOREIGN KEY (round_id, target_id) REFERENCES round_players(round_id, player_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS round_results (
  round_id      TEXT NOT NULL,
  player_id     TEXT NOT NULL,
  share         REAL,
  average_place REAL,
  place         INTEGER,
  PRIMARY KEY (round_id, player_id),
  FOREIGN KEY (round_id, player_id) REFERENCES round_players(round_id, player_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
-- One row per player per round: the primary key makes double scoring impossible.
CREATE TABLE IF NOT EXISTS round_scores (
  round_id  TEXT NOT NULL,
  player_id TEXT NOT NULL,
  points    INTEGER NOT NULL CHECK (points BETWEEN 0 AND 100 * 12 AND points % 100 = 0),
  accuracy  REAL,
  PRIMARY KEY (round_id, player_id),
  FOREIGN KEY (round_id, player_id) REFERENCES round_players(round_id, player_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
`;

export type Row = Record<string, any>;

export class Db {
  private readonly raw: DatabaseSync;
  private readonly cache = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  private depth = 0;

  constructor(path: string) {
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    this.migrate();
    this.raw.exec(SCHEMA);
    this.seed();
  }

  private stmt(sql: string) {
    let s = this.cache.get(sql);
    if (!s) this.cache.set(sql, (s = this.raw.prepare(sql)));
    return s;
  }
  all<T = Row>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.stmt(sql).all(...args) as T[];
  }
  get<T = Row>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.stmt(sql).get(...args) as T | undefined;
  }
  run(sql: string, ...args: SQLInputValue[]): number {
    return Number(this.stmt(sql).run(...args).changes);
  }

  /** All-or-nothing. Nested calls join the outer transaction. */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.raw.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const result = fn();
      this.raw.exec('COMMIT');
      return result;
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth--;
    }
  }

  /**
   * Schema version 2: players rank themselves too, and score 100 per person in the right spot.
   * Version 1 forbade self-rankings and capped scores at 1,000, so those two tables are rebuilt.
   * Scores and lists only describe recent games, so dropping them loses nothing worth keeping.
   */
  private migrate() {
    const { user_version: version } = this.raw.prepare('PRAGMA user_version').get() as { user_version: number };
    const existing = this.raw.prepare("SELECT 1 FROM sqlite_master WHERE name = 'rooms'").get();
    if (existing && version < 2) {
      this.raw.exec('DROP TABLE IF EXISTS submission_items; DELETE FROM submissions; DROP TABLE IF EXISTS round_scores;');
    }
    this.raw.exec('PRAGMA user_version = 2');
  }

  close() {
    this.raw.close();
  }

  /** The question bank lives in code; this syncs it, retiring questions that were removed. */
  private seed() {
    this.tx(() => {
      for (const c of CATEGORIES) {
        this.run('INSERT INTO categories VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name', c.id, c.name);
      }
      this.run('UPDATE questions SET active = 0 WHERE room_id IS NULL');
      for (const category of CATEGORIES) {
        for (const level of LEVELS) {
          for (const text of QUESTIONS[category.id][level]) {
            this.run(
              `INSERT INTO questions (id, category_id, level, text) VALUES (?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET category_id = excluded.category_id, level = excluded.level, active = 1`,
              questionId(text), category.id, level, text,
            );
          }
        }
      }
    });
  }
}

/** Readable, stable id derived from the text. */
export const questionId = (text: string) =>
  'q-' + text.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) + '-' +
  [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36);
