import { fileURLToPath, URL } from 'node:url';

import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || 'dev') },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    // A page test mounts a whole page, which passes the default 5 s on a busy machine.
    testTimeout: 20_000,
    clearMocks: true,
    restoreMocks: true,
  },
});
