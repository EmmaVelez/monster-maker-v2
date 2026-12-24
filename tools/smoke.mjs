/**
 * Production smoke test — single-port static client + WebSocket game hub.
 *
 * Spawns the REAL server entry (`npm run start --workspace server`) against the
 * built client (client/dist) on a free port and verifies everything the Render
 * blueprint depends on:
 *   - /healthz probe
 *   - the SPA shell at / with its hashed JS + CSS assets (correct MIME types, immutable cache)
 *   - a hashed card-art WebP from the bundle
 *   - SPA fallback for extensionless routes and 404 for missing assets
 *   - path-traversal protection
 *   - a live WebSocket game: hello → createRoom → addBot → startGame → state → action → bot reply
 *
 * Usage (after `npm install && npm run build`):
 *   npm run smoke
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'client', 'dist');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) {
    pass += 1;
    console.log(`  ok   ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function rawGet(port, urlPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('request timeout')));
    req.end();
  });
}

function killTree(child) {
  if (child === undefined || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
  }
}

async function main() {
  console.log('Build output:');
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('  client/dist/index.html is missing — run `npm run build` first.');
    process.exit(1);
  }
  const indexHtml = readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const jsMatch = /src="(\/assets\/[^"]+\.js)"/.exec(indexHtml);
  const cssMatch = /href="(\/assets\/[^"]+\.css)"/.exec(indexHtml);
  const assetFiles = readdirSync(path.join(DIST, 'assets'));
  const webpMatch = assetFiles.find((f) => f.endsWith('.webp'));
  const backMatch = assetFiles.find((f) => /^BACK-ADVENTURE.*\.webp$/.test(f));
  const fontExists = existsSync(path.join(DIST, 'fonts', 'VictoriaTypewriter.ttf'));
  check('index.html references a hashed JS bundle', jsMatch !== null, jsMatch?.[1]);
  check('index.html references a hashed CSS bundle', cssMatch !== null, cssMatch?.[1]);
  check('bundle contains card-art WebP assets', webpMatch !== undefined, webpMatch);
  check('adventure card back art is bundled', backMatch !== undefined, backMatch);
  check('typewriter font is served from /fonts', fontExists);
  if (jsMatch === null || cssMatch === null || webpMatch === undefined) process.exit(1);

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  console.log(`\nStarting server on :${port} …`);
  // A single command string with shell: true works for npm/npm.cmd on every platform
  // (and avoids Node's DEP0190 warning about passing an args array alongside shell).
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(`${npm} run start --workspace server`, {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STATIC_DIR: DIST },
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => (serverLog += d.toString()));
  child.stderr.on('data', (d) => (serverLog += d.toString()));

  try {
    let healthy = false;
    for (let i = 0; i < 80; i++) {
      try {
        const res = await rawGet(port, '/healthz');
        if (res.status === 200) {
          healthy = true;
          break;
        }
      } catch {
        /* not up yet */
      }
      await sleep(250);
    }
    if (!healthy) {
      console.error('Server did not become healthy. Log:\n' + serverLog);
      process.exit(1);
    }

    console.log('\nHTTP:');
    const health = await rawGet(port, '/healthz');
    check('/healthz returns 200 "ok"', health.status === 200 && health.body.toString() === 'ok');

    const index = await rawGet(port, '/');
    check('/ serves the SPA shell', index.status === 200 && index.body.toString().includes('Monster Maker v2'));
    check('index.html is text/html and no-cache', String(index.headers['content-type']).startsWith('text/html') && String(index.headers['cache-control']).includes('no-cache'));

    const js = await rawGet(port, jsMatch[1]);
    check('hashed JS asset served as JavaScript, immutable', js.status === 200 && String(js.headers['content-type']).startsWith('text/javascript') && String(js.headers['cache-control']).includes('immutable'), jsMatch[1]);

    const css = await rawGet(port, cssMatch[1]);
    check('hashed CSS asset served as CSS, immutable', css.status === 200 && String(css.headers['content-type']).startsWith('text/css') && String(css.headers['cache-control']).includes('immutable'), cssMatch[1]);

    const webpUrl = `/assets/${encodeURIComponent(webpMatch)}`;
    const webp = await rawGet(port, webpUrl);
    check('card art served as image/webp with a body', webp.status === 200 && webp.headers['content-type'] === 'image/webp' && webp.body.length > 1000, `${webp.body.length} bytes`);

    const font = await rawGet(port, '/fonts/VictoriaTypewriter.ttf');
    check('font served as font/ttf', font.status === 200 && font.headers['content-type'] === 'font/ttf');

    const spa = await rawGet(port, '/some/deep/route');
    check('extensionless route falls back to index.html', spa.status === 200 && spa.body.toString().includes('Monster Maker v2'));

    const missing = await rawGet(port, '/assets/does-not-exist-12345.js');
    check('missing asset returns 404', missing.status === 404);

    const traversal = await rawGet(port, '/..%2f..%2fpackage.json');
    check('encoded path traversal is refused', (traversal.status === 403 || traversal.status === 404) && !traversal.body.toString().includes('"workspaces"'));

    console.log('\nWebSocket game flow:');
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const messages = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    const send = (msg) => ws.send(JSON.stringify(msg));
    const last = (type) => {
      for (let i = messages.length - 1; i >= 0; i--) if (messages[i].type === type) return messages[i];
      return undefined;
    };
    const waitFor = async (cond, label, timeout = 6000) => {
      const start = Date.now();
      while (!cond()) {
        if (Date.now() - start > timeout) throw new Error(`timeout waiting for ${label}`);
        await sleep(20);
      }
    };

    send({ type: 'hello', sessionId: 'smoke-session-0001', name: 'Smoke Tester' });
    await waitFor(() => last('welcome') !== undefined, 'welcome');
    check('hello → welcome with presence', last('welcome').presence.online === 1);

    send({ type: 'createRoom' });
    await waitFor(() => last('room') !== undefined, 'room');
    const code = last('room').view.code;
    check('createRoom returns a 4-character room code', /^[A-Z0-9]{4}$/.test(code), code);

    send({ type: 'addBot' });
    await waitFor(() => last('room').view.seats.length === 2, 'bot seat');
    check('addBot seats a bot', last('room').view.seats[1].isBot === true);

    send({ type: 'startGame' });
    await waitFor(() => last('state') !== undefined, 'game state');
    const view = last('state').view;
    check('startGame sends a private state view (5-card hand, bot hand hidden)', view.started === true && view.players[0].hand.length === 5 && view.players[1].hand.length === 0);

    send({ type: 'action', action: { type: 'discard', cardUids: [] } });
    await waitFor(() => last('state').view.turn >= 3, 'bot reply', 8000);
    check('action accepted and the bot replies automatically', last('state').view.turn >= 3, `turn ${last('state').view.turn}`);

    send({ type: 'chat', text: 'smoke test' });
    await waitFor(() => (last('state').view.chat ?? []).some((c) => c.text === 'smoke test'), 'chat echo');
    check('chat is broadcast back to the table', true);

    ws.close();
    await sleep(100);
  } finally {
    killTree(child);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
