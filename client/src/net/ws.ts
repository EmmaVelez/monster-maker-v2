import type { ClientMessage, ServerMessage } from '@mm/game-core';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

/**
 * Server URL resolution:
 *  - `?server=ws://host:port` wins (testing / pointing at another host)
 *  - `VITE_WS_URL` env override next
 *  - production (Render single service): same origin as the page, wss on https
 *  - dev: the game server on ws://localhost:8080 (Vite serves the client on :5173)
 */
export function defaultServerUrl(): string {
  const fromQuery = new URLSearchParams(window.location.search).get('server');
  if (fromQuery !== null && fromQuery !== '') return fromQuery;
  const fromEnv = import.meta.env.VITE_WS_URL as string | undefined;
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  if (import.meta.env.PROD) {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${window.location.host}`;
  }
  return 'ws://localhost:8080';
}

export interface SocketOptions {
  url: string;
  /** Called on every (re)connect; returns the hello message to send. */
  getHello: () => ClientMessage;
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: ConnectionStatus) => void;
}

/**
 * Auto-reconnecting WebSocket wrapper. Every open (first connect or reconnect)
 * sends a fresh `hello`, which also asks the server to rejoin the stored room.
 */
export class GameSocket {
  private ws: WebSocket | null = null;
  private attempts = 0;
  private reconnectTimer: number | null = null;
  private stopped = false;
  private readonly opts: SocketOptions;

  constructor(opts: SocketOptions) {
    this.opts = opts;
  }

  connect(): void {
    this.stopped = false;
    this.open();
  }

  private open(): void {
    if (this.ws !== null) return;
    this.opts.onStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.opts.url);
    } catch {
      this.opts.onStatus('disconnected');
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempts = 0;
      this.opts.onStatus('connected');
      try {
        ws.send(JSON.stringify(this.opts.getHello()));
      } catch {
        /* the close handler will retry */
      }
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage;
        if (msg && typeof msg.type === 'string') this.opts.onMessage(msg);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.opts.onStatus('disconnected');
      if (!this.stopped) this.scheduleReconnect();
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== null) return;
    this.attempts += 1;
    const delay = Math.min(6000, 700 * this.attempts);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopped) this.open();
    }, delay);
  }

  /** Sends a message; returns false when the socket is not open (caller shows an error). */
  send(msg: ClientMessage): boolean {
    if (this.ws !== null && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  /** Force an immediate reconnect (e.g. the tab became visible again after sleeping). */
  nudge(): void {
    if (this.stopped || this.ws !== null) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.open();
  }

  close(): void {
    this.stopped = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    if (ws !== null) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
  }
}
