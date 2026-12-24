import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { Hub, type HubOptions, type HubSocket } from './rooms';

export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

export interface AppOptions {
  /** Directory holding the built client (client/dist). Omitted → HTTP serves 503 for app routes. */
  staticDir?: string;
  hubOptions?: HubOptions;
}

export interface App {
  httpServer: Server;
  wss: WebSocketServer;
  hub: Hub;
  close(): Promise<void>;
}

async function handleHttp(req: IncomingMessage, res: ServerResponse, staticDir: string | undefined): Promise<void> {
  const pathname = (req.url ?? '/').split('?')[0] ?? '/';

  if (pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : 'ok');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD' });
    res.end('method not allowed');
    return;
  }

  if (staticDir === undefined) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('client build not found — run `npm run build` or set STATIC_DIR');
    return;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad request');
    return;
  }
  if (decoded.includes('\0')) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad request');
    return;
  }

  const root = resolve(staticDir);
  const hasExt = extname(decoded) !== '';
  const relative = decoded.replace(/^\/+/, '');
  let file = resolve(root, hasExt ? relative : 'index.html');

  // Path-traversal guard: the resolved file must stay inside the static root.
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }

  let isFile = false;
  try {
    isFile = (await stat(file)).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) {
    if (!hasExt) {
      // SPA fallback for extensionless routes.
      file = join(root, 'index.html');
      try {
        isFile = (await stat(file)).isFile();
      } catch {
        isFile = false;
      }
    }
    if (!isFile) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
  }

  try {
    const body = await readFile(file);
    const ext = extname(file).toLowerCase();
    const headers: Record<string, string> = {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'content-length': String(body.length),
      'x-content-type-options': 'nosniff',
    };
    if (ext === '.html') headers['cache-control'] = 'no-cache';
    else if (relative.startsWith('assets/')) headers['cache-control'] = 'public, max-age=31536000, immutable';
    else headers['cache-control'] = 'public, max-age=3600';
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('internal error');
  }
}

/**
 * Builds the single-origin game service: static SPA + WebSocket game hub on
 * one HTTP server (what Render runs in production, and what the smoke test
 * drives). `httpServer.listen(port)` is left to the caller.
 */
export function createApp(opts: AppOptions = {}): App {
  const staticDir = opts.staticDir !== undefined && opts.staticDir !== '' ? resolve(opts.staticDir) : undefined;
  const hub = new Hub(opts.hubOptions);

  const httpServer = createServer((req, res) => {
    void handleHttp(req, res, staticDir);
  });

  // 32 KiB is far more than any legal message (actions & chat are tiny).
  const wss = new WebSocketServer({ server: httpServer, maxPayload: 32 * 1024 });

  type AliveSocket = WebSocket & { isAlive?: boolean };
  wss.on('connection', (ws: AliveSocket) => {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('message', (data) => {
      hub.handleMessage(ws as unknown as HubSocket, data.toString());
    });
    ws.on('close', () => {
      hub.handleClose(ws as unknown as HubSocket);
    });
    ws.on('error', () => {
      /* the close event that follows performs cleanup */
    });
  });

  // Heartbeat: terminate half-open sockets (Render's proxy / sleeping laptops).
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const ws = client as AliveSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 30_000);
  heartbeat.unref?.();

  const close = (): Promise<void> =>
    new Promise((resolveClose) => {
      clearInterval(heartbeat);
      hub.shutdown();
      for (const client of wss.clients) client.terminate();
      wss.close(() => {
        httpServer.close(() => resolveClose());
      });
      httpServer.closeAllConnections?.();
      // Safety net: never leave close() hanging on an exotic socket state.
      const t = setTimeout(resolveClose, 1500);
      t.unref?.();
    });

  return { httpServer, wss, hub, close };
}
