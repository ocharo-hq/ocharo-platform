import { writeFile } from 'node:fs/promises';
import { test as base, expect, type APIRequestContext, type Download, type Page } from '@playwright/test';
import { translateUi } from '../../src/domain/shared/UiMessages';
import { antiforgeryToken, operatorHeaders } from './Session';

export interface Diagnostics {
  console: { type: string; text: string; url: string }[];
  pageErrors: string[];
  failedRequests: { url: string; failure: string }[];
  errorResponses: { url: string; status: number; method: string }[];
  timings: { label: string; ms: number }[];
}

interface CatalogueFixtures {
  /** Console messages that a test expects, such as a deliberately rejected request. */
  allowedConsole: RegExp[];
  diagnostics: Diagnostics;
  /** The operator's API client: `page` is signed in as the same person. */
  request: APIRequestContext;
  /** A page of someone who is not signed in, with cookies and storage of its own. */
  visitor: Page;
  /** The interface phrase as shown: the interface is English only until the SDKs' translation layer improves. */
  t: (source: string, variables?: Record<string, string | number>) => string;
}

/** Records what a page logs, throws and fails to load. */
function watch(page: Page, diagnostics: Diagnostics): void {
  page.on('console', (message) => {
    if (!['error', 'warning'].includes(message.type())) return;
    diagnostics.console.push({ type: message.type(), text: message.text(), url: page.url() });
  });
  page.on('pageerror', (error) => diagnostics.pageErrors.push(`${error.name}: ${error.message}`));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? 'failed';
    // Navigations away from a page abort its pending image and module requests; those are not app failures.
    if (failure !== 'net::ERR_ABORTED')
      diagnostics.failedRequests.push({ url: new URL(request.url()).pathname, failure });
  });
  page.on('response', (response) => {
    if (response.status() >= 400)
      diagnostics.errorResponses.push({
        url: new URL(response.url()).pathname,
        status: response.status(),
        method: response.request().method(),
      });
  });
}

export const test = base.extend<CatalogueFixtures>({
  allowedConsole: [[], { option: true }],
  // Playwright reads a fixture's dependencies from its destructured argument, which is empty here.
  // eslint-disable-next-line no-empty-pattern
  t: async ({}, use) => use((source, variables) => translateUi(source, 'en', variables)),
  request: async ({ playwright }, use) => {
    const session = await playwright.request.newContext();
    const extraHTTPHeaders = { ...operatorHeaders, 'X-Csrf-Token': await antiforgeryToken(session) };
    await session.dispose();
    const request = await playwright.request.newContext({ extraHTTPHeaders });
    await use(request);
    await request.dispose();
  },
  visitor: async ({ browser, diagnostics }, use) => {
    const context = await browser.newContext({ extraHTTPHeaders: {} });
    const page = await context.newPage();
    watch(page, diagnostics);
    await use(page);
    await context.close();
  },
  diagnostics: [
    async ({ context, allowedConsole }, use, testInfo) => {
      const diagnostics: Diagnostics = {
        console: [],
        pageErrors: [],
        failedRequests: [],
        errorResponses: [],
        timings: [],
      };
      context.pages().forEach((page) => watch(page, diagnostics));
      context.on('page', (page) => watch(page, diagnostics));
      await use(diagnostics);
      const body = JSON.stringify({ ...diagnostics, annotations: testInfo.annotations }, null, 2);
      await writeFile(testInfo.outputPath('diagnostics.json'), body);
      await testInfo.attach('diagnostics', { body, contentType: 'application/json' });
      const unexpected = diagnostics.console.filter(
        (entry) => entry.type === 'error' && !allowedConsole.some((pattern) => pattern.test(entry.text)),
      );
      expect.soft(diagnostics.pageErrors, 'uncaught page errors').toEqual([]);
      expect.soft(unexpected, 'unexpected console errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Measures one user-visible operation and records it with the test's diagnostics. */
export async function timed<T>(diagnostics: Diagnostics, label: string, action: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    return await action();
  } finally {
    const ms = Math.round(performance.now() - started);
    diagnostics.timings.push({ label, ms });
    test.info().annotations.push({ type: 'timing', description: `${label}: ${(ms / 1000).toFixed(1)} s` });
  }
}

/** Clicks an export button and waits for its file, accepting a preflight warning when one is raised. */
export async function download(page: Page, click: () => Promise<void>, continueLabel: string, timeout = 180_000) {
  const pending = page.waitForEvent('download', { timeout });
  await click();
  // The page check can take seconds on image-heavy pages, so wait for whichever comes first: the file or its warning.
  const warning = page.getByRole('alertdialog').getByRole('button', { name: continueLabel, exact: true });
  const first = await Promise.race([
    pending.then(() => 'file' as const).catch(() => 'file' as const),
    warning
      .waitFor({ state: 'visible', timeout })
      .then(() => 'warning' as const)
      .catch(() => 'file' as const),
  ]);
  if (first === 'warning') await warning.click();
  const file: Download = await pending;
  return Object.assign(file, { warned: first === 'warning' });
}

/** True when the document is wider than the viewport, the usual sign of a layout break on a phone. */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}
