import { expect, type Locator, type Page } from '@playwright/test';
import type { PublicCatalogue } from '../../src/domain/catalogue/CatalogueModels';

/** How often a publish starts again because another test saved a product meanwhile. */
const MaximumAttempts = 15;

/** Defines one write of the releases page. */
export interface ReleaseSend {
  /** Where its note and its button are. */
  readonly form: Locator;
  readonly note: string;
  readonly submit: string;
  /** The route that answers it. */
  readonly path: RegExp;
}

/** Sends a release with its note, says yes to what it removes, and answers what each question named. */
export async function sendRelease(page: Page, { form, note, submit, path }: ReleaseSend): Promise<string[][]> {
  const answer = () =>
    page.waitForResponse(
      (response) => response.request().method() === 'POST' && path.test(new URL(response.url()).pathname),
    );
  const questions: string[][] = [];
  for (let attempt = 0; attempt < MaximumAttempts; attempt++) {
    await form.getByRole('textbox').fill(note);
    const button = form.getByRole('button', { name: submit, exact: true });
    await expect(button).toBeEnabled();
    let sent = answer();
    await button.click();
    let response = await sent;
    if (response.status() === 409 && (await response.json()).reason === 'publication_would_remove') {
      const dialog = page.getByRole('alertdialog');
      questions.push(await dialog.getByRole('listitem').allTextContents());
      sent = answer();
      await dialog.getByRole('button', { name: 'Publish and remove', exact: true }).click();
      response = await sent;
    }
    if (response.ok()) return questions;
    expect(await response.json()).toMatchObject({ reason: 'changes_outdated' });
  }
  throw new Error(`No release was published in ${MaximumAttempts} attempts; other tests kept saving products.`);
}

/** Opens the releases page with every waiting change named; other tests' products can fold the lists. */
export async function openWaiting(page: Page): Promise<Locator> {
  await page.goto('/releases');
  const waiting = page.getByRole('region', { name: 'Not public yet' });
  await expect(waiting.locator('.release-changes').first()).toBeVisible();
  const folded = waiting.getByRole('button', { name: /^Show all/ });
  while (await folded.count()) await folded.first().click();
  return waiting;
}

/** Publishes what the open releases page shows, and waits until the history names it. */
export async function publishProducts(page: Page, note: string): Promise<string[][]> {
  const questions = await sendRelease(page, {
    form: page.getByRole('region', { name: 'Not public yet' }),
    note,
    submit: 'Publish products',
    path: /\/api\/catalogue\/releases$/,
  });
  await expect(page.locator('.release-history > li').first()).toContainText(note);
  return questions;
}

/** Reads the public feed as Marketing and the Blog do: without a session. */
export async function readFeed(visitor: Page, locale = 'en'): Promise<PublicCatalogue> {
  const response = await visitor.request.get(`/api/public/catalogue?locale=${locale}`);
  expect(response.status(), 'the public feed answers').toBe(200);
  return (await response.json()) as PublicCatalogue;
}
