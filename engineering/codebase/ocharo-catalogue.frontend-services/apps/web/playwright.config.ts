import { createServer, type AddressInfo } from 'node:net';
import { defineConfig } from '@playwright/test';
import { operatorHeaders } from './e2e/support/Session';

/** Finds a port nothing listens on. */
async function freePort(): Promise<string> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, 'localhost', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return String(port);
}

// Every worker loads this file again; the first load's choice reaches them through the environment.
const port = (process.env.CATALOGUE_E2E_PORT ??= await freePort());
const origin = `https://localhost:${port}`;

/** Browser suite for the operator's pages and the public reader, on a Catalogue host of its own (`e2e/e2e.md`). */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/e2e',
  timeout: 300_000,
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env.CI,
  fullyParallel: false,
  retries: 0,
  workers: Number(process.env.CATALOGUE_E2E_WORKERS ?? 2),
  // The report's own scripts stay out of this folder, which `pnpm lint` reads whole.
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../../playwright-report' }]],
  use: {
    baseURL: origin,
    // The host serves the .NET development certificate, which a clean runner does not trust.
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: operatorHeaders,
    acceptDownloads: true,
    browserName: 'chromium',
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    actionTimeout: 45_000,
    navigationTimeout: 90_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command: 'node e2e/support/start-api.mjs',
    url: `${origin}/health`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 600_000,
    env: { CATALOGUE_E2E_PORT: port },
    stdout: 'pipe',
    // The script removes its database container and files on SIGTERM; the default SIGKILL would leave them.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 60_000 },
  },
});
