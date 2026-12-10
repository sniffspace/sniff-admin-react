import { fileURLToPath, URL } from 'node:url';
import { createLogger, loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { apiProxy } from './vite.api-proxy';

/* Short, readable CSS-module class names */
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

  const proxyTarget =
    env.VITE_DEV_API_PROXY || 'http://localhost:3004';
  // CHANGE-3402: while node-admin starts, a clear 503 and one short line, not a stack trace per request.
  const logger = createLogger();

  const basePath = env.VITE_BASE_PATH || '/';

  return {
    // Application base path
    base: basePath,

    plugins: [react()],

    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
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
      port: Number(env.VITE_DEV_PORT) || 5173,
      strictPort: false,

      proxy: {
        '/api': apiProxy(proxyTarget, logger),

        '/health': apiProxy(proxyTarget, logger),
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
      include: [
        'tests/**/*.test.{ts,tsx}',
        'src/**/*.test.{ts,tsx}',
      ],
      css: false,
      maxWorkers: 4,
      testTimeout: 30000,
    },
  };
});