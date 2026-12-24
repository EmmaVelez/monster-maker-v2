import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '@mm/game-core';
import { createApp, type App } from './app';

interface RawResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

function rawRequest(port: number, path: string, method = 'GET'): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond: () => boolean, label: string, timeout = 4000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await sleep(5);
  }
}

describe('HTTP: static client + health check', () => {
  let tempRoot = '';
  let app: App;
  let port = 0;

  beforeAll(async () => {
    tempRoot = mkdtempSync(join(tmpdir(), 'mm-v2-static-'));
    const dist = join(tempRoot, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    mkdirSync(join(dist, 'fonts'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><html><body><div id="root">Monster Maker</div><script type="module" src="/assets/index-abc123.js"></script></body></html>');
    writeFileSync(join(dist, 'assets', 'index-abc123.js'), 'console.log("monster maker");');
    writeFileSync(join(dist, 'assets', 'card-xyz.webp'), Buffer.from('RIFFxxxxWEBP'));
    writeFileSync(join(dist, 'fonts', 'Test.ttf'), 'font-bytes');
    writeFileSync(join(dist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(tempRoot, 'secret.txt'), 'TOP SECRET');

    app = createApp({ staticDir: dist, hubOptions: { botDelayMs: 5, seed: () => 12345 } });
    await new Promise<void>((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve));
    port = (app.httpServer.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await app.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('serves /healthz for Render health checks', async () => {
    const res = await rawRequest(port, '/healthz');
    expect(res.status).toBe(200);
    expect(res.body.toString()).toBe('ok');
    expect(res.headers['cache-control']).toBe('no-store');
    const head = await rawRequest(port, '/healthz', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body.length).toBe(0);
  });

  it('serves index.html at / with the right MIME type and no-cache policy', async () => {
    const res = await rawRequest(port, '/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body.toString()).toContain('Monster Maker');
  });

  it('serves hashed assets with immutable caching and correct MIME types (js, webp, svg, ttf)', async () => {
    const js = await rawRequest(port, '/assets/index-abc123.js');
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(js.headers['cache-control']).toContain('immutable');
    expect(js.body.toString()).toContain('monster maker');

    const webp = await rawRequest(port, '/assets/card-xyz.webp');
    expect(webp.status).toBe(200);
    expect(webp.headers['content-type']).toBe('image/webp');

    const svg = await rawRequest(port, '/favicon.svg');
    expect(svg.status).toBe(200);
    expect(svg.headers['content-type']).toBe('image/svg+xml');

    const ttf = await rawRequest(port, '/fonts/Test.ttf');
    expect(ttf.status).toBe(200);
    expect(ttf.headers['content-type']).toBe('font/ttf');
  });

  it('supports HEAD and rejects unsupported methods', async () => {
    const head = await rawRequest(port, '/assets/index-abc123.js', 'HEAD');
    expect(head.status).toBe(200);
    expect(Number(head.headers['content-length'])).toBeGreaterThan(20);
    expect(head.body.length).toBe(0);
    const post = await rawRequest(port, '/', 'POST');
    expect(post.status).toBe(405);
    expect(post.headers.allow).toBe('GET, HEAD');
  });

  it('falls back to index.html for extensionless SPA routes and 404s missing assets', async () => {
    const route = await rawRequest(port, '/room/ABCD');
    expect(route.status).toBe(200);
    expect(route.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(route.body.toString()).toContain('Monster Maker');

    const missingJs = await rawRequest(port, '/assets/nope-000.js');
    expect(missingJs.status).toBe(404);
    const missingPng = await rawRequest(port, '/nope.png');
    expect(missingPng.status).toBe(404);
  });

  it('never serves files outside the static root (encoded traversal)', async () => {
    for (const path of ['/..%2fsecret.txt', '/assets/..%2f..%2fsecret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt']) {
      const res = await rawRequest(port, path);
      expect([403, 404], `${path} → ${res.status}`).toContain(res.status);
      expect(res.body.toString()).not.toContain('TOP SECRET');
    }
    const malformed = await rawRequest(port, '/%E0%A4%A');
    expect(malformed.status).toBe(400);
  });

  it('returns 503 for app routes when no client build is configured, while /healthz still works', async () => {
    const bare = createApp({});
    await new Promise<void>((resolve) => bare.httpServer.listen(0, '127.0.0.1', resolve));
    const barePort = (bare.httpServer.address() as AddressInfo).port;
    try {
      expect((await rawRequest(barePort, '/healthz')).status).toBe(200);
      const root = await rawRequest(barePort, '/');
      expect(root.status).toBe(503);
      expect(root.body.toString()).toMatch(/client build not found/);
    } finally {
      await bare.close();
    }
  });

  it('plays a WebSocket round trip on the same port: welcome → create → bot → start → action → bot reply', async () => {
    const messages: ServerMessage[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.on('message', (data) => messages.push(JSON.parse(data.toString()) as ServerMessage));
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });
    const send = (msg: ClientMessage) => ws.send(JSON.stringify(msg));
    const last = <T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i]!;
        if (m.type === type) return m as Extract<ServerMessage, { type: T }>;
      }
      return undefined;
    };

    send({ type: 'hello', sessionId: 'ws-test-session-1', name: 'Tester' });
    await waitFor(() => last('welcome') !== undefined, 'welcome');
    expect(last('welcome')!.presence.online).toBe(1);

    send({ type: 'createRoom' });
    await waitFor(() => last('room') !== undefined, 'room');
    const code = last('room')!.view.code;
    expect(code).toMatch(/^[A-Z0-9]{4}$/);

    send({ type: 'addBot' });
    await waitFor(() => last('room')!.view.seats.length === 2, 'bot added');
    expect(last('room')!.view.seats[1]!.isBot).toBe(true);

    send({ type: 'startGame' });
    await waitFor(() => last('state') !== undefined, 'game state');
    const first = last('state')!.view;
    expect(first.started).toBe(true);
    expect(first.players).toHaveLength(2);
    expect(first.players[0]!.hand).toHaveLength(5);
    expect(first.players[1]!.hand).toEqual([]);
    expect(last('presence')?.presence.games).toBe(1);

    send({ type: 'action', action: { type: 'discard', cardUids: [] } });
    // The bot then takes its turn and the game moves on.
    await waitFor(() => {
      const s = last('state')?.view;
      return s !== undefined && s.turn >= 3;
    }, 'bot to act');
    expect(last('state')!.view.phase).toBe('playing');

    // Errors come back as error messages and the socket stays usable.
    ws.send('{not json');
    await waitFor(() => last('error')?.message === 'Invalid JSON message.', 'error reply');
    send({ type: 'joinRoom', code: 'XXXX' });
    await waitFor(() => (last('error')?.message ?? '').includes('Room not found'), 'join error');

    ws.close();
    await waitFor(() => app.hub.presence().online === 0, 'socket close to be processed');
    expect(app.hub.rooms.has(code)).toBe(true); // in-game room kept for reconnects
    expect(app.hub.presence().games).toBe(0); // nobody connected → not counted in the lobby's "games in progress"
  });

  it('reports zero online connections once sockets have closed', () => {
    expect(app.hub.presence().online).toBe(0);
  });
});
