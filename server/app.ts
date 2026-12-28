import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '../shared/protocol.ts';
import { clientMessage } from '../shared/schema.ts';
import { Db } from './db.ts';
import { Engine, GameError, type Timing } from './game.ts';

export interface AppOptions {
  dbPath: string;
  port?: number;
  host?: string;
  /** Built client files. Leave out to serve only the API. */
  staticDir?: string;
  timing?: Partial<Timing>;
  /** Extra origins allowed to open a socket, besides the server's own (for the Vite dev server). */
  allowedOrigins?: string[];
  /** Behind a proxy such as Render, Fly or Railway, the client IP comes from X-Forwarded-For. */
  trustProxy?: boolean;
  log?: (message: string) => void;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
};
const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Allows `rate` events per second with bursts up to `burst`. */
class Bucket {
  private tokens: number;
  private last = Date.now();
  private readonly rate: number;
  private readonly burst: number;
  constructor(rate: number, burst: number) {
    this.rate = rate;
    this.burst = burst;
    this.tokens = burst;
  }
  take(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.rate);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}

interface Client {
  socket: WebSocket;
  playerId: string | null;
  roomId: string | null;
  alive: boolean;
  bucket: Bucket;
  ip: string;
}

export function startApp(options: AppOptions) {
  const log = options.log ?? (() => {});
  const db = new Db(options.dbPath);
  const engine = new Engine(db, { timing: options.timing });
  const clients = new Set<Client>();
  const timers = new Map<string, NodeJS.Timeout>();
  /** Joining by code is limited per IP, so room codes can't be guessed by brute force. */
  const joinLimits = new Map<string, Bucket>();
  const root = options.staticDir ? resolve(options.staticDir) : null;
  let closing = false;

  const send = (client: Client, message: ServerMessage) => {
    if (client.socket.readyState === client.socket.OPEN) client.socket.send(JSON.stringify(message));
  };

  const broadcast = (roomId: string) => {
    for (const client of clients) {
      if (client.roomId !== roomId || !client.playerId) continue;
      const room = engine.view(client.playerId);
      if (room) send(client, { type: 'state', now: Date.now(), room });
    }
  };

  const schedule = (roomId: string) => {
    clearTimeout(timers.get(roomId));
    timers.delete(roomId);
    const wake = engine.nextWake(roomId);
    if (wake === null) return;
    // Timers can fire a little early; tick is idempotent and reschedules itself.
    timers.set(roomId, setTimeout(() => {
      timers.delete(roomId);
      try {
        if (engine.tick(roomId)) broadcast(roomId);
      } catch (e) {
        log(`tick failed for ${roomId}: ${e}`);
      }
      schedule(roomId);
    }, Math.max(0, wake - Date.now()) + 5));
  };

  const changed = (roomId: string) => {
    // Something may already be due (everyone submitted, say), so tick right away.
    engine.tick(roomId);
    broadcast(roomId);
    schedule(roomId);
  };

  const attach = (client: Client, playerId: string, roomId: string) => {
    // One live connection per player: a refresh or second tab takes over from the old one.
    for (const other of clients) {
      if (other !== client && other.playerId === playerId) {
        other.playerId = null;
        other.roomId = null;
        other.socket.close(4000, 'replaced');
      }
    }
    client.playerId = playerId;
    client.roomId = roomId;
    engine.setConnected(playerId, true);
  };

  const detach = (client: Client) => {
    const { playerId, roomId } = client;
    client.playerId = null;
    client.roomId = null;
    if (playerId && roomId) {
      engine.setConnected(playerId, false);
      changed(roomId);
    }
  };

  function handle(client: Client, raw: string) {
    let parsed;
    try {
      parsed = clientMessage.safeParse(JSON.parse(raw));
    } catch {
      parsed = null;
    }
    if (!parsed?.success) {
      const id = (() => { try { return Number(JSON.parse(raw).id) || 0; } catch { return 0; } })();
      return send(client, { type: 'reply', id, ok: false, error: 'BAD_REQUEST' });
    }
    const message = parsed.data;
    if ('ping' in message) return send(client, { type: 'pong', ping: message.ping, now: Date.now() });
    const { id, action } = message;
    try {
      if (action.type === 'create' || action.type === 'join') {
        let limit = joinLimits.get(client.ip);
        if (!limit) joinLimits.set(client.ip, (limit = new Bucket(0.5, 20)));
        if (!limit.take()) return send(client, { type: 'reply', id, ok: false, error: 'RATE_LIMITED' });
        if (client.playerId) detach(client);
        const joined = action.type === 'create' ? engine.create(action.name, action.avatar) : engine.join(action.code, action.name, action.avatar);
        attach(client, joined.playerId, joined.roomId);
        send(client, { type: 'reply', id, ok: true, token: joined.token, ...(joined.avatar ? { result: { avatar: joined.avatar } } : {}) });
        return changed(joined.roomId);
      }
      if (action.type === 'resume') {
        const resumed = engine.resume(action.token);
        if (client.playerId && client.playerId !== resumed.playerId) detach(client);
        attach(client, resumed.playerId, resumed.roomId);
        send(client, { type: 'reply', id, ok: true });
        return changed(resumed.roomId);
      }
      if (!client.playerId || !client.roomId) return send(client, { type: 'reply', id, ok: false, error: 'NOT_IN_ROOM' });
      const roomId = client.roomId;
      const { removed, result } = engine.act(client.playerId, action);
      send(client, { type: 'reply', id, ok: true, ...(result ? { result } : {}) });
      if (removed) {
        for (const other of clients) {
          if (other.playerId !== removed) continue;
          send(other, { type: 'closed', reason: removed === client.playerId ? 'left' : 'removed' });
          other.playerId = null;
          other.roomId = null;
        }
      }
      changed(roomId);
    } catch (e) {
      if (e instanceof GameError) return send(client, { type: 'reply', id, ok: false, error: e.code });
      log(`action ${action.type} failed: ${e instanceof Error ? e.stack : e}`);
      send(client, { type: 'reply', id, ok: false, error: 'BAD_REQUEST' });
    }
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS }).end('ok');
      return;
    }
    if (!root || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(root ? 405 : 404, SECURITY_HEADERS).end();
      return;
    }
    let path: string;
    try {
      path = normalize(join(root, decodeURIComponent(url.pathname)));
    } catch {
      res.writeHead(400, SECURITY_HEADERS).end();
      return;
    }
    if (path !== root && !path.startsWith(root + sep)) {
      res.writeHead(403, SECURITY_HEADERS).end();
      return;
    }
    // Client-side routes such as /join/KPTVR get the app shell.
    if (!existsSync(path) || statSync(path).isDirectory()) {
      if (extname(url.pathname)) {
        res.writeHead(404, SECURITY_HEADERS).end();
        return;
      }
      path = join(root, 'index.html');
    }
    const hashed = path.includes(`${sep}assets${sep}`);
    res.writeHead(200, {
      'Content-Type': MIME[extname(path)] ?? 'application/octet-stream',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...SECURITY_HEADERS,
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(path).pipe(res);
  }

  const http = createServer(serveStatic);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024, perMessageDeflate: false });

  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const origin = req.headers.origin;
    const own = req.headers.host ? [`http://${req.headers.host}`, `https://${req.headers.host}`] : [];
    // Browsers always send Origin; refusing others stops other websites from using a visitor's session.
    if (url.pathname !== '/ws' || !origin || ![...own, ...(options.allowedOrigins ?? [])].includes(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const forwarded = options.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0]!.trim() : '';
      const client: Client = { socket: ws, playerId: null, roomId: null, alive: true, bucket: new Bucket(15, 40), ip: forwarded || req.socket.remoteAddress || '?' };
      clients.add(client);
      ws.on('pong', () => (client.alive = true));
      ws.on('message', (data, isBinary) => {
        if (isBinary) return ws.close(1003, 'text only');
        if (!client.bucket.take()) return send(client, { type: 'reply', id: 0, ok: false, error: 'RATE_LIMITED' });
        handle(client, data.toString());
      });
      ws.on('close', () => {
        clients.delete(client);
        // During shutdown the database may already be closed; players stay marked as away anyway.
        if (!closing) detach(client);
      });
      ws.on('error', () => ws.terminate());
    });
  });

  // Phones that lose signal often don't close their socket; a missed heartbeat catches them.
  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      client.socket.ping();
    }
  }, 10_000);

  const maintenance = setInterval(() => {
    for (const roomId of engine.purge()) clearTimeout(timers.get(roomId));
    for (const [ip, bucket] of joinLimits) if (bucket.take() && bucket.take()) joinLimits.delete(ip);
  }, 10 * 60_000);

  for (const roomId of engine.recover()) schedule(roomId);

  const ready = new Promise<number>((done) => {
    http.listen(options.port ?? 0, options.host ?? '0.0.0.0', () => {
      const address = http.address();
      done(typeof address === 'object' && address ? address.port : 0);
    });
  });

  return {
    ready,
    engine,
    db,
    async close() {
      closing = true;
      clearInterval(heartbeat);
      clearInterval(maintenance);
      for (const t of timers.values()) clearTimeout(t);
      for (const c of clients) c.socket.terminate();
      wss.close();
      await new Promise<void>((done) => http.close(() => done()));
      db.close();
    },
  };
}
