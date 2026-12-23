import { writeFile } from 'node:fs/promises';
import { editProductCopy, getDesign, getProduct, releases, runToken, seedProduct } from './support/catalogueApi';
import { download, expect, test } from './support/fixtures';
import { syntheticPhoto, type Rgb } from './support/images';
import { inspectPdf, readDownload, renderPdf } from './support/pdf';
import { colorCoverage } from './support/pixels';
import { groupedImages } from './support/products';
import { seedCatalogue } from './support/seed';
import { signedInAs } from './support/Session';
import {
  choose,
  confirm,
  expectDrawn,
  openDesigner,
  openPublication,
  prepareRelease,
  publishRelease,
  saveCatalogue,
} from './support/ui';

test('an image uploaded in the product editor is placed in a design and printed in its PDF', async ({
  page,
  request,
  context,
  t,
}) => {
  const token = runToken(),
    name = `Placed vest ${token}`,
    placedColor: Rgb = [24, 96, 208];
  const product = await seedProduct(request, { variant: `${token}i`, locales: { en: { name } } });
  const id = product.document.id;
  const { document } = await seedCatalogue(request, {
    title: `Placed ${token}`,
    slug: `placed-${token}`,
    locale: 'en',
    outputs: { web: false, pdf: true },
  });

  await page.goto(`/products/${id}`);
  const images = page.getByRole('region', { name: t('Images') });
  await expect(images.getByRole('listitem')).toHaveCount(1);
  const chooser = page.waitForEvent('filechooser');
  await images.getByRole('button', { name: t('Add'), exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'placed.png', mimeType: 'image/png', buffer: syntheticPhoto(placedColor, 700, 700) });
  await expect(images.getByRole('listitem')).toHaveCount(2);
  const uploaded = (await getProduct(request, id)).document.media.find((media) => media.fileName === 'placed.png')!;

  // The cover takes the new image: a 70 mm square at 18, 30 on A4.
  await openDesigner(page, document.id, 'pdf', t('PDF designer'));
  await choose(page.locator('.page-rail'), t('Choose a product'), name);
  await page.getByRole('button', { name: `+ ${t('Image')}` }).click();
  const inspector = page.locator('.inspector');
  await inspector.locator('.image-picker').getByRole('button', { name: 'placed.png' }).click();
  await expect(page.locator('.canvas-sheet .design-element img').last()).toHaveAttribute(
    'src',
    new RegExp(uploaded.sha256),
  );
  await saveCatalogue(page, t, 2);
  expect((await getDesign(request, document.id)).snapshot.pages[0]?.elements.at(-1)).toMatchObject({
    type: 'image',
    productId: id,
    src: `/api/catalogue/media/${uploaded.sha256}`,
  });

  const file = await download(
    page,
    () => page.getByRole('button', { name: t('Download PDF'), exact: true }).click(),
    t('Continue export'),
  );
  const bytes = await readDownload(await file.path());
  await writeFile(test.info().outputPath('placed.pdf'), bytes);
  expect((await inspectPdf(bytes)).pageCount).toBe(1);
  const [sheet] = await renderPdf(bytes, 1.5);
  await writeFile(test.info().outputPath('placed.png'), sheet!);
  const frame = { x: 18 / 210, y: 30 / 297, width: 70 / 210, height: 70 / 297 };
  // The synthetic photo keeps its own colour outside a darker centre band.
  expect(
    await colorCoverage(context, sheet!, frame, placedColor),
    'the uploaded image fills its frame',
  ).toBeGreaterThan(0.6);
  expect(await colorCoverage(context, sheet!, { x: 0, y: 0.6, width: 1, height: 0.4 }, placedColor)).toBe(0);
});

test.describe('an edition', () => {
  // Refused reads and preparations, which Chromium also logs to the console.
  test.use({ allowedConsole: [/status of (401|404|409)/] });

  test('is not prepared from old product fields, and the designer says to refresh them', async ({
    page,
    request,
    t,
  }) => {
    const token = runToken();
    const { document: product } = await seedProduct(request, {
      variant: `${token}o`,
      locales: { en: { name: `Renamed vest ${token}` } },
    });
    const { document } = await seedCatalogue(request, {
      title: `Old fields ${token}`,
      slug: `old-fields-${token}`,
      locale: 'en',
      outputs: { web: false, pdf: true },
      pdf: [{ productId: product.id }],
    });
    await editProductCopy(request, product.id, 'en', { fabric: 'Washed linen' });
    await openDesigner(page, document.id, 'pdf', t('PDF designer'));
    const publication = await openPublication(page, t);
    await publication.getByRole('button', { name: t('Prepare release') }).click();
    const refusal = page.getByRole('alert').filter({ hasText: t('Could not complete the request') });
    await expect(refusal).toBeVisible();
    expect(await releases(request, document.id)).toEqual([]);
    await expect(refusal).toContainText('Refresh the products');
  });

  test('is confirmed, prepared, published, read by a visitor and withdrawn', async ({
    page,
    request,
    browser,
    visitor,
    t,
  }) => {
    const token = runToken(),
      slug = `edition-${token}`,
      confirmed = `Confirmed vest ${token}`,
      waiting = `Waiting corset ${token}`;
    const first = await seedProduct(request, {
      variant: `${token}e`,
      locales: { en: { name: confirmed } },
      images: groupedImages([170, 140, 120]),
    });
    const second = await seedProduct(request, {
      variant: `${token}f`,
      garment: 'korset',
      locales: { uz: { name: 'Korset' }, en: { name: waiting, status: 'draft' } },
      images: groupedImages([120, 140, 170]),
    });
    const { document } = await seedCatalogue(request, {
      title: `Edition ${token}`,
      slug,
      locale: 'en',
      outputs: { web: true, pdf: true },
      web: [{ title: 'Looks', productIds: [first.document.id, second.document.id] }],
      pdf: [{ productId: first.document.id }, { productId: second.document.id }],
    });
    const address = `/c/${slug}?locale=en`;
    const unavailable = visitor.getByText(t('This catalogue is not published in this language.'));

    // Nothing is public before the first publication.
    await visitor.goto(address);
    await expect(unavailable).toBeVisible();

    // The second product joins once its English text is confirmed in the product editor.
    await page.goto(`/products/${second.document.id}`);
    await choose(page, t('Content language'), 'English');
    const copy = page.getByRole('region', { name: t('Product text') });
    await copy.getByRole('checkbox', { name: `${t('I confirm the translation')} · English` }).check();
    await page.getByRole('button', { name: t('Save'), exact: true }).click();
    await expect(page.getByText(t('All changes saved'))).toBeVisible();

    // An editor takes the confirmed text into the design and prepares it, and cannot publish; the owner does both.
    const editor = await browser.newContext({ extraHTTPHeaders: signedInAs('editor') });
    const desk = await editor.newPage();
    await openDesigner(desk, document.id, 'web', t('Web designer'));
    await desk.getByRole('button', { name: t('Refresh product fields') }).click();
    await expect(
      desk.getByRole('status').filter({ hasText: t('Product fields refreshed. Save to keep this version.') }),
    ).toBeVisible();
    await saveCatalogue(desk, t, 2);
    await prepareRelease(desk, t);
    const refused = (await openPublication(desk, t)).getByRole('button', { name: t('Publish catalogue') });
    await expect(refused).toHaveAttribute('aria-disabled', 'true');
    await expect(refused).toHaveAccessibleDescription(t('Your account cannot publish catalogues.'));
    await editor.close();

    await openDesigner(page, document.id, 'web', t('Web designer'));
    await prepareRelease(page, t);
    expect((await releases(request, document.id)).every((release) => !release.publishedAtUtc)).toBe(true);
    await visitor.reload();
    await expect(unavailable).toBeVisible();
    expect(await publishRelease(page, t)).toBe(address);

    // The visitor reads it with no session: text, images, previews and the PDF.
    await visitor.reload();
    const reader = visitor.locator('article.web-reader');
    await expect(reader.getByRole('heading', { level: 3 })).toHaveText([confirmed, waiting]);
    for (const image of await reader.locator('.photographs img').all()) await expectDrawn(image);
    await visitor.getByRole('button', { name: t('PDF pages') }).click();
    await expect(visitor.locator('.pdf-grid figure')).toHaveCount(3);
    const pdfUrl = (await visitor.getByRole('link', { name: t('Download catalogue PDF') }).getAttribute('href'))!;
    const pdf = await visitor.request.get(pdfUrl);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await inspectPdf(await pdf.body())).pageCount).toBe(3);
    expect((await visitor.request.get('/api/catalogue/designs')).status()).toBe(401);
    expect((await visitor.request.post(`/api/catalogue/designs/${document.id}/withdraw`)).status()).toBe(401);

    // Withdrawing closes the page and its files.
    const publication = await openPublication(page, t);
    await publication.getByRole('button', { name: t('Withdraw catalogue') }).click();
    await confirm(page, t('Withdraw catalogue'));
    await expect(page.getByRole('status').filter({ hasText: t('Published catalogue withdrawn.') })).toBeVisible();
    await expect(publication.locator('.publication-status')).toContainText(t('Not public'));
    await visitor.reload();
    await expect(unavailable).toBeVisible();
    expect((await visitor.request.get(pdfUrl)).status()).toBe(404);
  });
});
