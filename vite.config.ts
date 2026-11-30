import { fileURLToPath, URL } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/* Short, readable CSS-module class names: `PageHead__heading__a1b2` rather than
   Vite's default `_heading_z5axi_27` (whose trailing number is a LINE number, so
   it renames itself when a line is inserted above). Component, author's class,
   short hash for scoping. */
function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).slice(0, 4);
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = env.VITE_DEV_API_PROXY || 'http://localhost:3004';

  return {
    plugins: [react()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    css: {
      modules: {
        generateScopedName(name, filename) {
          const file = filename.split(/[\\/]/).pop() ?? '';
          const component = file.replace(/\.module\.css$/, '');
          return `${component}__${name}__${hash(filename + name)}`;
        },
      },
    },
    server: {
      /* From .env (VITE_DEV_PORT, default 5173). If that port is busy - another
         copy already running - Vite takes the next free one and prints it;
         /api goes through the proxy below, so the API works on any port. */
      port: Number(env.VITE_DEV_PORT) || 5173,
      strictPort: false,
      /* The browser talks to /api on the dev origin; Vite forwards it to the
         local sniff-admin-node, so no CORS set-up is needed to develop. */
      proxy: {
        '/api': { target: proxyTarget, changeOrigin: true },
        '/health': { target: proxyTarget, changeOrigin: true },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      target: 'es2022',
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
      css: false,
      /* Screen tests type into real inputs; cap workers to avoid Windows CPU contention. */
      maxWorkers: 4,
      testTimeout: 30000,
    },
  };
});
