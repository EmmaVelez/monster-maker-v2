import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';

/**
 * Runnable server entry (`npm run start --workspace server`).
 *
 * One HTTP server serves the built client (static files + SPA fallback) AND
 * hosts the game WebSocket on the same origin/port — exactly what Render's
 * single Web Service needs. In local dev the Vite server (:5173) proxies
 * nothing; the client connects to ws://localhost:8080 directly.
 */
const PORT = Number(process.env.PORT ?? 8080);

// Resolve relative to this file, not process.cwd(): `npm run start --workspace
// server` runs with cwd = server/. Relative STATIC_DIR values are repo-relative;
// absolute values (Render) are used as-is.
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const explicitStatic = process.env.STATIC_DIR;
const STATIC_DIR = explicitStatic ? path.resolve(PROJECT_ROOT, explicitStatic) : path.resolve(PROJECT_ROOT, 'client/dist');

const app = createApp({ staticDir: STATIC_DIR });

app.httpServer.listen(PORT, () => {
  const address = app.httpServer.address();
  const boundPort = typeof address === 'object' && address !== null ? address.port : PORT;
  console.log(`[monster-maker-v2] listening on :${boundPort} (static: ${STATIC_DIR})`);
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[monster-maker-v2] ${signal} received — closing…`);
  void app.close().then(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
