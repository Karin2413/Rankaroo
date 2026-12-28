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
      expect(db.get('PRAGMA user_version')!.user_version).toBe(2);
      db.close();

      // Opening it again changes nothing.
      const again = new Db(file);
      expect(again.get('PRAGMA user_version')!.user_version).toBe(2);
      again.close();
    } finally {
      // Windows can hold the file a moment after closing; a leftover temp folder is harmless.
      try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
    }
  });
});
