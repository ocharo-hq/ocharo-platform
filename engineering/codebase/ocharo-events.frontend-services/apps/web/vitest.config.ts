import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    dedupe: ['vue', 'vue-router', '@tanstack/vue-query', 'temporal-polyfill'],
  },
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || 'dev') },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
    clearMocks: true,
    // Local SDK builds must share the app's Vue and router instances.
    server: { deps: { inline: [/@wow-two-beta\/fe(?:[-/]|$)/] } },
  },
});
