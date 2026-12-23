import { expect, type Locator, type Page } from '@playwright/test';

type Translate = (source: string, variables?: Record<string, string | number>) => string;

/** Picks an option in the SDK select picker that `CatalogueSelect` renders. */
export async function choose(scope: Page | Locator, label: string, option: string): Promise<void> {
  const page = 'page' in scope ? scope.page() : scope;
  await scope.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(scope.getByRole('combobox', { name: label, exact: true })).toContainText(option);
}

/** Answers the confirmation the app asks before it acts. */
export async function confirm(page: Page, label: string): Promise<void> {
  await page.getByRole('alertdialog').getByRole('button', { name: label, exact: true }).click();
}

/** A gallery card, found by its exact catalogue title. */
export function galleryCard(page: Page, title: string): Locator {
  return page
    .locator('.catalogue-grid article')
    .filter({ has: page.getByRole('heading', { level: 2, name: title, exact: true }) });
}

/** Waits for a designer to finish loading its saved catalogue and product library. */
export async function openDesigner(page: Page, id: string, mode: 'web' | 'pdf', heading: string): Promise<void> {
  await page.goto(`/catalogues/${id}/${mode}`);
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeAttached();
  await expect(designerStatus(page)).toContainText(/Revision \d/);
}

/** The designer's saved-state line, such as "Saved · Revision 3". */
export const designerStatus = (page: Page) => page.locator('.designer-bar .status');

/** The draft as readers will see it, inside the web designer. */
export const webPreview = (page: Page) => page.locator('.web-catalogue');

/** Brings a lazily loaded image into view and waits until its file is drawn. */
export async function expectDrawn(image: Locator): Promise<void> {
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
}

/** Saves the draft and waits for its new revision. */
export async function saveCatalogue(page: Page, t: Translate, revision: number): Promise<void> {
  await page.getByRole('button', { name: t('Save catalogue'), exact: true }).click();
  await expect(designerStatus(page)).toContainText(`${t('Saved')} · ${t('Revision')} ${revision}`);
}

/** The designer's release commands and saved history, opened when they are folded. */
export async function openPublication(page: Page, t: Translate): Promise<Locator> {
  const card = page.locator('.publication');
  if (!(await card.locator('details').evaluate((details: HTMLDetailsElement) => details.open)))
    await card.getByText(t('Publication and saved history')).click();
  // Opening reads the history, and the designer ignores a command given while it reads.
  await expect(card.locator('ol li').first()).toBeVisible();
  return card;
}

/** Prepares the saved revision as a release, accepting an export-check warning. */
export async function prepareRelease(page: Page, t: Translate, timeout = 180_000): Promise<void> {
  const publication = await openPublication(page, t);
  await publication.getByRole('button', { name: t('Prepare release') }).click();
  const prepared = page.getByRole('status').filter({ hasText: t('Prepared for review. Publish when ready.') });
  const warning = page.getByRole('alertdialog').getByRole('button', { name: t('Continue export') });
  await expect(prepared.or(warning)).toBeVisible({ timeout });
  if (await warning.isVisible()) await warning.click();
  await expect(prepared).toBeVisible({ timeout });
}

/** Publishes the release this page prepared and answers its public address. */
export async function publishRelease(page: Page, t: Translate): Promise<string> {
  const publication = await openPublication(page, t);
  await publication.getByRole('button', { name: t('Publish catalogue') }).click();
  await confirm(page, t('Publish catalogue'));
  await expect(page.getByRole('status').filter({ hasText: t('Catalogue published.') })).toBeVisible();
  const address = await publication.getByRole('link', { name: t('Open public catalogue') }).getAttribute('href');
  return address!;
}

/** Prepares the saved revision and publishes it; answers its public address. */
export async function prepareAndPublish(page: Page, t: Translate): Promise<string> {
  await prepareRelease(page, t);
  return publishRelease(page, t);
}
