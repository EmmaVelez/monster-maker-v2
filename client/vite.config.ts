import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Dev: Vite serves the client on :5173 and proxies nothing — the client opens
// a WebSocket to ws://localhost:8080 (the game server) unless VITE_WS_URL or
// ?server=ws://… overrides it. Production (Render): one origin serves both.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
