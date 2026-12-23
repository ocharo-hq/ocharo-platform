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
    // A whole-app test can pass the default 5 s on a busy machine.
    testTimeout: 20_000,
    restoreMocks: true,
    clearMocks: true,
    // Local SDK builds must share the app's Vue and router instances.
    server: { deps: { inline: [/@wod-sdk-beta\/fe(?:[-/]|$)/] } },
  },
});
