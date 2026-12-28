// A throwaway server for end-to-end tests: fresh database, built client.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';

const dir = mkdtempSync(join(tmpdir(), 'ryf-e2e-'));
const app = startApp({ dbPath: join(dir, 'game.sqlite'), port: Number(process.argv[2] ?? 3100), staticDir: 'dist', timing: { intro: 1500 } });
console.log('e2e server on', await app.ready);
