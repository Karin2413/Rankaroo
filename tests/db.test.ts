import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { Db } from '../server/db.ts';

describe('database upgrade', () => {
  it('lets players rank themselves and score past 1,000 in a database made by the first version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rankaroo-'));
    const file = join(dir, 'game.db');
    try {
      // A full database, then the two tables put back the way the first version made them.
      new Db(file).close();
      const old = new DatabaseSync(file);
      old.exec(`
        DROP TABLE submission_items; DROP TABLE round_scores;
        CREATE TABLE submission_items (round_id TEXT NOT NULL, player_id TEXT NOT NULL, position INTEGER NOT NULL, target_id TEXT NOT NULL CHECK (target_id <> player_id)) STRICT;
        CREATE TABLE round_scores (round_id TEXT NOT NULL, player_id TEXT NOT NULL, points INTEGER NOT NULL CHECK (points BETWEEN 0 AND 1000), accuracy REAL) STRICT;
        PRAGMA user_version = 0;`);
      old.close();

      const db = new Db(file);
      const sql = (name: string) => db.get('SELECT sql FROM sqlite_master WHERE name = ?', name)!.sql as string;
      expect(sql('submission_items')).not.toContain('target_id <> player_id');
      expect(sql('round_scores')).toContain('100 * 12');
      expect(db.get('PRAGMA user_version')!.user_version).toBe(3);
      db.close();

      // Opening it again changes nothing.
      const again = new Db(file);
      expect(again.get('PRAGMA user_version')!.user_version).toBe(3);
      again.close();
    } finally {
      // Windows can hold the file a moment after closing; a leftover temp folder is harmless.
      try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
    }
  });

  it('adds review, author and question-mix columns to a version 2 database and keeps its questions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rankaroo-'));
    const file = join(dir, 'game.db');
    try {
      new Db(file).close();
      const old = new DatabaseSync(file);
      old.exec(`
        PRAGMA foreign_keys = OFF;
        DROP TABLE questions; DROP TABLE room_settings;
        CREATE TABLE questions (id TEXT PRIMARY KEY, category_id TEXT, level TEXT NOT NULL, text TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, room_id TEXT) STRICT;
        CREATE TABLE room_settings (room_id TEXT PRIMARY KEY, rounds INTEGER NOT NULL, seconds INTEGER NOT NULL, max_players INTEGER NOT NULL, level TEXT NOT NULL, reveal_answers INTEGER NOT NULL, pick_questions INTEGER NOT NULL) STRICT;
        INSERT INTO rooms (id, code, phase, created_at, last_active_at) VALUES ('r1', 'BCDFG', 'LOBBY', 1, 1);
        INSERT INTO room_settings VALUES ('r1', 5, 60, 8, 'family', 0, 0);
        INSERT INTO questions (id, level, text, room_id) VALUES ('own1', 'family', 'Who Sings Loudest?', 'r1');
        PRAGMA user_version = 2;`);
      old.close();

      const db = new Db(file);
      expect(db.get("SELECT status, anonymous, qkey FROM questions WHERE id = 'own1'")).toEqual({ status: 'approved', anonymous: 1, qkey: 'whosingsloudest' });
      expect(db.get("SELECT question_mode, own_share, player_questions FROM room_settings WHERE room_id = 'r1'")).toEqual({ question_mode: 'mix', own_share: 50, player_questions: 0 });
      expect(db.get('PRAGMA user_version')!.user_version).toBe(3);
      db.close();
    } finally {
      try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
    }
  });
});
