import { useSyncExternalStore } from 'react';
import { ERRORS, type ActionInput, type ActionResult, type ErrorCode, type RoomView, type ServerMessage } from '../../shared/protocol.ts';

const SESSION_KEY = 'ryf.session';
/** Safe to send again after a dropped connection: the server treats a repeat as a no-op. */
const RETRYABLE = new Set(['submit', 'ready', 'settings', 'pick', 'resume', 'avatar', 'approveQuestion', 'approveAll']);

export type Status = 'connecting' | 'online' | 'offline';
export class ActionError extends Error {
  readonly code: ErrorCode | 'OFFLINE';
  constructor(code: ErrorCode | 'OFFLINE') {
    super(code === 'OFFLINE' ? 'You’re offline. Check your connection.' : ERRORS[code]);
    this.code = code;
  }
}

interface Pending {
  action: ActionInput;
  resolve: (r: { token?: string; result?: ActionResult }) => void;
  reject: (e: ActionError) => void;
  timer: ReturnType<typeof setTimeout>;
  sent: boolean;
}

export interface Snapshot {
  status: Status;
  room: RoomView | null;
  /** Set when the room went away: shown once on the home screen. */
  notice: string | null;
  /** True until the first resume attempt has finished, so the home screen doesn't flash. */
  restoring: boolean;
}

/**
 * One socket to the game server. Reconnects on its own, resumes the player's seat with the stored
 * token and keeps an estimate of the server clock, because phones disagree about the time.
 */
class Connection {
  private socket: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<() => void>();
  private retryDelay = 500;
  private offset = 0;
  private bestRtt = Infinity;
  private pinger: ReturnType<typeof setInterval> | undefined;
  snapshot: Snapshot = { status: 'connecting', room: null, notice: null, restoring: !!localStorage.getItem(SESSION_KEY) };
  /** Applied around state updates so the UI can animate them. */
  onState: (apply: () => void, from: RoomView | null, to: RoomView) => void = (apply) => apply();

  constructor() {
    this.open();
    addEventListener('online', () => this.socket?.readyState !== WebSocket.OPEN && this.reconnectNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.socket?.readyState !== WebSocket.OPEN) this.reconnectNow();
    });
  }

  /** Server time in ms, corrected for this device's clock. */
  now = () => Date.now() + this.offset;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  private open() {
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onopen = () => {
      this.retryDelay = 500;
      this.bestRtt = Infinity;
      this.ping();
      clearInterval(this.pinger);
      this.pinger = setInterval(() => this.ping(), 5000);
      const token = localStorage.getItem(SESSION_KEY);
      if (token) {
        this.call({ type: 'resume', token })
          .catch((e: ActionError) => {
            if (e.code !== 'OFFLINE') this.forget(this.snapshot.room ? ERRORS.SESSION_GONE : null);
          })
          .finally(() => this.set({ restoring: false }));
      }
      for (const [id, p] of this.pending) if (!p.sent) this.transmit(id, p);
      this.set({ status: 'online' });
    };
    socket.onmessage = (event) => this.receive(JSON.parse(event.data) as ServerMessage);
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      clearInterval(this.pinger);
      this.socket = null;
      for (const [id, p] of this.pending) {
        if (p.sent && !RETRYABLE.has(p.action.type)) this.settle(id, new ActionError('OFFLINE'));
        else p.sent = false;
      }
      // 4000: another tab took over this seat. Don't fight it.
      if (event.code === 4000) {
        this.set({ status: 'offline', room: null, notice: 'This game is open in another tab.' });
        return;
      }
      this.set({ status: this.snapshot.status === 'online' ? 'offline' : this.snapshot.status, restoring: false });
      setTimeout(() => this.socket || this.open(), this.retryDelay);
      this.retryDelay = Math.min(5000, this.retryDelay * 2);
    };
  }

  private reconnectNow() {
    if (this.socket?.readyState === WebSocket.CONNECTING) return;
    this.socket?.close();
    this.socket = null;
    this.retryDelay = 500;
    this.open();
  }

  private ping() {
    this.socket?.send(JSON.stringify({ ping: Date.now() }));
  }

  private receive(message: ServerMessage) {
    switch (message.type) {
      case 'pong': {
        const rtt = Date.now() - message.ping;
        // The fastest round trip gives the most accurate estimate.
        if (rtt <= this.bestRtt) {
          this.bestRtt = rtt;
          this.offset = message.now + rtt / 2 - Date.now();
        }
        return;
      }
      case 'reply':
        if (message.ok) {
          if (message.token) localStorage.setItem(SESSION_KEY, message.token);
          this.settle(message.id, { token: message.token, result: message.result });
        } else this.settle(message.id, new ActionError(message.error));
        return;
      case 'state': {
        const from = this.snapshot.room;
        this.onState(() => this.set({ room: message.room, notice: null }), from, message.room);
        return;
      }
      case 'closed':
        this.forget(message.reason === 'removed' ? 'The host removed you from the room.' : null);
        return;
    }
  }

  private settle(id: number, result: { token?: string; result?: ActionResult } | ActionError) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    clearTimeout(p.timer);
    if (result instanceof ActionError) p.reject(result);
    else p.resolve(result);
  }

  private transmit(id: number, p: Pending) {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ id, action: p.action }));
    p.sent = true;
  }

  call(action: ActionInput): Promise<{ token?: string; result?: ActionResult }> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const p: Pending = {
        action, resolve, reject, sent: false,
        // Long enough to ride out a short drop and reconnect.
        timer: setTimeout(() => this.settle(id, new ActionError('OFFLINE')), 12_000),
      };
      this.pending.set(id, p);
      this.transmit(id, p);
    });
  }

  /** Leave the room on this device. */
  forget(notice: string | null) {
    localStorage.removeItem(SESSION_KEY);
    this.set({ room: null, notice });
  }

  dismissNotice() {
    this.set({ notice: null });
  }
}

export const connection = new Connection();
export const useConnection = () => useSyncExternalStore(connection.subscribe, () => connection.snapshot);
export const act = (action: ActionInput) => connection.call(action);
