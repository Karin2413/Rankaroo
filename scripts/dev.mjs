// Runs the game server and the Vite dev server together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const run = (cmd, args, env = {}) =>
  spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } });

const server = run('node', ['--watch', 'server/index.ts'], { PORT: '3000', ALLOWED_ORIGINS: 'http://localhost:5173', STATIC_DIR: '' });
const vite = run('npx', ['vite']);
const stop = () => { server.kill(); vite.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
