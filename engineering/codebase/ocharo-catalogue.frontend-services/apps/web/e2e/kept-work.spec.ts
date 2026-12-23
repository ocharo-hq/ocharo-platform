import type { Page } from '@playwright/test';
import { getDesign, getProduct, runToken, saveDesign, seedProduct } from './support/catalogueApi';
import { expect, horizontalOverflow, test } from './support/fixtures';
import { seedCatalogue } from './support/seed';
import { designerStatus, openDesigner } from './support/ui';

/** Reloads a page that holds unsaved work, as a crash or a closed tab would end it. */
async function endVisit(page: Page): Promise<void> {
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
}

/** Takes the page's picture at a phone's and a desktop's width; neither may be wider than its screen. */
async function picture(page: Page, name: string): Promise<void> {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await horizontalOverflow(page), `${name} overflow at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`${name}-${width}.png`), animations: 'disabled' });
  }
}

test('a price kept past a visit is never saved over a colleague’s later one without the choice', async ({
  page,
  request,
  t,
}) => {
  const token = runToken();
  const { document } = await seedProduct(request, {
    variant: `${token}k`,
    locales: { en: { name: `Kept vest ${token}` } },
    prices: [150_000, 100_000],
  });
  const stored = async () =>
    (await getProduct(request, document.id)).document.pricing!.tiers.map((tier) => tier.unitPrice);
  const cell = page.getByRole('spinbutton', { name: t('Retail price for {product}', { product: document.id }) });

  await page.goto('/pricing');
  await cell.fill('200000');
  await endVisit(page);
  const raised = await request.post('/api/catalogue/products/bulk/pricing', {
    data: { productIds: [document.id], mode: 'add', value: 25_000, roundTo: 1, tier: 'retail' },
  });
  expect(raised.ok()).toBe(true);
  await page.reload();
  const offer = page.getByRole('alert').filter({ hasText: t('This tab kept prices that were not saved.') });
  await expect(offer).toContainText('yours 200 000 UZS, now 175 000 UZS');
  await picture(page, 'kept-price-offer');

  await offer.getByRole('button', { name: t('Restore changes') }).click();
  const choice = page.locator('tbody').getByRole('alert');
  await expect(choice).toContainText('Theirs: 175 000 UZS');
  await choice.scrollIntoViewIfNeeded();
  await picture(page, 'kept-price-choice');
  expect(await stored()).toEqual([175_000, 100_000]);
  await choice.getByRole('button', { name: t('Keep mine') }).click();
  await expect(choice).toHaveCount(0);
  // The cell takes typing again, and the focus, once its price is stored.
  await expect(cell).toBeFocused();
  await expect(cell).toHaveValue('200000');
  expect(await stored()).toEqual([200_000, 100_000]);
});

test('a design kept past a visit opens with the choice when the catalogue was saved since', async ({
  page,
  request,
  t,
}) => {
  const token = runToken();
  const product = await seedProduct(request, { variant: `${token}d`, locales: { en: { name: `Kept look ${token}` } } });
  const { document } = await seedCatalogue(request, {
    title: `Kept ${token}`,
    slug: `kept-${token}`,
    locale: 'en',
    outputs: { web: true, pdf: false },
    web: [{ title: 'Before', productIds: [product.document.id] }],
  });
  const title = page.getByRole('textbox', { name: t('Page title') });
  await openDesigner(page, document.id, 'web', t('Web designer'));
  await title.fill('Typed before the end');
  await title.press('Tab');
  await expect(designerStatus(page)).toContainText(t('Unsaved changes'));
  await endVisit(page);
  const theirs = await getDesign(request, document.id);
  theirs.snapshot.catalogue!.web.pages[0]!.title = 'Saved by a colleague';
  await saveDesign(request, theirs);

  // The choice left open outlives another end of the visit.
  const conflict = page.getByRole('alert').filter({
    hasText: t('This catalogue was saved elsewhere after revision {revision}. Your changes are still here.', {
      revision: 1,
    }),
  });
  for (const visit of ['first', 'second']) {
    await page.goto(`/catalogues/${document.id}/web`);
    await expect(title, `${visit} visit`).toHaveValue('Saved by a colleague');
    await page.getByRole('button', { name: t('Restore recovery copy') }).click();
    await expect(title, `${visit} visit`).toHaveValue('Typed before the end');
    await expect(conflict, `${visit} visit`).toBeVisible();
    if (visit === 'first') await endVisit(page);
  }
  await picture(page, 'kept-design-choice');
  await expect(page.getByRole('button', { name: t('Save catalogue'), exact: true })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await conflict.getByRole('button', { name: t('Keep mine on the latest') }).click();
  await expect(designerStatus(page)).toContainText(`${t('Saved')} · ${t('Revision')} 3`);
  expect((await getDesign(request, document.id)).snapshot.catalogue?.web.pages[0]?.title).toBe('Typed before the end');
});
