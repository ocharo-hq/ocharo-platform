import type { Browser, Page } from '@playwright/test';
import { editProductCopy, releases, runToken, seedProduct } from './support/catalogueApi';
import { expect, horizontalOverflow, test } from './support/fixtures';
import { inspectPdf } from './support/pdf';
import { groupedImages } from './support/products';
import { seedCatalogue } from './support/seed';
import { signedInAs } from './support/Session';
import { confirm, expectDrawn, openDesigner, openPublication, prepareRelease } from './support/ui';

/** Works as an editor on a page of their own. */
async function asEditor(browser: Browser, work: (desk: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ extraHTTPHeaders: signedInAs('editor') });
  await work(await context.newPage());
  await context.close();
}

// A visitor who comes before the first edition is answered 404.
test.use({ allowedConsole: [/status of (404|409)/] });

test('an owner reviews and publishes the very files an editor prepared', async ({
  page,
  request,
  browser,
  visitor,
  t,
}) => {
  const token = runToken(),
    slug = `prepared-${token}`,
    name = `Prepared vest ${token}`;
  const shown = await seedProduct(request, {
    variant: `${token}s`,
    locales: { en: { name } },
    images: groupedImages([170, 140, 120]),
  });
  const draft = await seedProduct(request, {
    variant: `${token}d`,
    locales: { en: { name: `Unconfirmed vest ${token}`, status: 'draft' }, uz: { name: 'Nimcha' } },
  });
  const { document } = await seedCatalogue(request, {
    title: `Prepared ${token}`,
    slug,
    locale: 'en',
    outputs: { web: true, pdf: true },
    web: [{ title: 'Looks', productIds: [shown.document.id, draft.document.id] }],
    pdf: [{ productId: shown.document.id }],
  });
  await asEditor(browser, async (desk) => {
    await openDesigner(desk, document.id, 'web', t('Web designer'));
    await prepareRelease(desk, t);
    const row = desk.locator('.publication-waiting li').first();
    await row.getByRole('button', { name: /^Review/ }).click();
    const review = desk.locator('.edition-review');
    await expect(review).toContainText(t('Your account cannot publish catalogues.'));
    await expect(review.getByRole('button', { name: t('Publish this edition') })).toHaveCount(0);
  });
  const [prepared] = await releases(request, document.id);

  // The owner opens the catalogue later, and finds the edition with who prepared it.
  await openDesigner(page, document.id, 'web', t('Web designer'));
  await expect(page.locator('.publication-publishable')).toContainText(
    t('Waiting to be published: {count}', { count: 1 }),
  );
  const publication = await openPublication(page, t);
  const row = publication.locator('.publication-waiting li').first();
  await expect(row).toContainText(/Prepared .+ by .*editor/i);
  await row.getByRole('button', { name: /^Review/ }).click();
  const review = page.locator('.edition-review');
  await expect(review.getByRole('heading', { level: 3, name })).toBeVisible();
  await expect(review.locator('.publication-excluded')).toContainText(
    `${draft.document.id}): the English text is not confirmed`,
  );
  const pages = review.locator('ol li');
  await expect(pages).toHaveCount(2);
  for (const picture of await pages.locator('img').all()) await expectDrawn(picture);
  const file = await page.request.get(
    (await review.getByRole('link', { name: t('Open the whole PDF') }).getAttribute('href'))!,
  );
  expect((await inspectPdf(await file.body())).pageCount).toBe(2);
  expect((await visitor.request.get(file.url())).status(), 'its files stay private until then').toBe(401);
  for (const colorScheme of ['light', 'dark'] as const)
    for (const [width, height] of [
      [390, 844],
      [820, 1180],
      [1440, 900],
    ] as const) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height });
      await review.getByRole('region').evaluate((region) => region.scrollTo(0, 0));
      expect(await horizontalOverflow(page), `review overflow at ${width}px`).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: test.info().outputPath(`review-${width}-${colorScheme}.png`),
        animations: 'disabled',
      });
    }

  await review.getByRole('button', { name: t('Publish this edition') }).click();
  await confirm(page, t('Publish catalogue'));
  await expect(page.getByRole('status').filter({ hasText: t('Catalogue published.') })).toBeVisible();
  // The row that opened the review is gone, and the keyboard goes on from the card that held it.
  await expect(publication.locator('summary').first()).toBeFocused();
  const [published] = await releases(request, document.id);
  expect(published).toMatchObject({ id: prepared!.id, isCurrent: true });
  await expect(publication.locator('.publication-languages')).toContainText(/Published · .+ by .*owner/i);
  await page.locator('.publication').screenshot({ path: test.info().outputPath('publication.png') });
  await visitor.goto(`/c/${slug}?locale=en`);
  await expect(visitor.locator('article.web-reader').getByRole('heading', { level: 3 })).toHaveText([name]);
});

test('an edition prepared before a product was saved says so, and is not published', async ({
  page,
  request,
  browser,
  t,
}) => {
  const token = runToken(),
    name = `Changed vest ${token}`;
  const { document: product } = await seedProduct(request, { variant: `${token}c`, locales: { en: { name } } });
  const { document } = await seedCatalogue(request, {
    title: `Outdated ${token}`,
    slug: `outdated-${token}`,
    locale: 'en',
    outputs: { web: true, pdf: false },
    web: [{ title: 'Looks', productIds: [product.id] }],
  });
  await asEditor(browser, async (desk) => {
    await openDesigner(desk, document.id, 'web', t('Web designer'));
    await prepareRelease(desk, t);
  });
  await editProductCopy(request, product.id, 'en', { fabric: 'Washed linen' });

  await openDesigner(page, document.id, 'web', t('Web designer'));
  const publication = await openPublication(page, t);
  const row = publication.locator('.publication-waiting li').first();
  await expect(row).toContainText(t('Outdated.'));
  await expect(publication.getByRole('button', { name: t('Publish catalogue') })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await row.getByRole('button', { name: /^Review/ }).click();
  const review = page.locator('.edition-review');
  await expect(review).toContainText(t('This edition is outdated and cannot be published.'));
  await expect(review).toContainText(
    `${t('Saved since: {products}', { products: '' }).trim()} ${name} (${product.id})`,
  );
  await expect(review.getByRole('button', { name: t('Publish this edition') })).toHaveCount(0);
});
