import { mkdirSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { startApp } from './app.ts';

const env = process.env;
const dataDir = env.DATA_DIR ?? 'data';
mkdirSync(dataDir, { recursive: true });

const app = startApp({
  dbPath: join(dataDir, 'game.sqlite'),
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '0.0.0.0',
  // An empty STATIC_DIR (the dev script) serves nothing: Vite serves the pages then.
  staticDir: env.STATIC_DIR === '' ? undefined : (env.STATIC_DIR ?? 'dist'),
  trustProxy: env.TRUST_PROXY === '1',
  allowedOrigins: env.ALLOWED_ORIGINS?.split(',').filter(Boolean),
  log: (m) => console.error(new Date().toISOString(), m),
});

const port = await app.ready;
// Every network this computer is on, home wifi first: VPNs and virtual adapters also have addresses,
// and a phone can only reach the one it shares.
const vpn = /vpn|wireguard|tailscale|zerotier|virtual|vethernet|wsl|docker|hyper-v|vmware|virtualbox|surfshark|nord|proton|tun|tap/i;
const networks = Object.entries(networkInterfaces())
  .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => ({ name, address: i.address })))
  .sort((a, b) => Number(vpn.test(a.name)) - Number(vpn.test(b.name)) || Number(!a.address.startsWith('192.168.')) - Number(!b.address.startsWith('192.168.')));
const lines = networks.map((n, i) => `  ${i === 0 ? 'On phones on the same wifi' : '  or, on other networks'}: http://${n.address}:${port}   (${n.name}${vpn.test(n.name) ? ', probably a VPN' : ''})`);
console.log([`Rank your friends is running.`, `  On this computer: http://localhost:${port}`, ...lines].join('\n'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
