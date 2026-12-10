import vue from '@vitejs/plugin-vue';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.API_PROXY_TARGET || 'http://localhost:3000';
  const proxy = {
    '/api': { target, changeOrigin: true },
    '/health': { target, changeOrigin: true },
  };

  return {
    plugins: [vue()],
    // MapLibre por sí solo supera el límite de aviso por defecto.
    build: { chunkSizeWarningLimit: 1500 },
    server: { proxy },
    preview: { proxy },
    test: { environment: 'node', include: ['tests/**/*.test.ts'] },
  };
});
