import type { Page } from '@playwright/test';
import { getDesign, runToken } from './support/catalogueApi';
import { expect, test } from './support/fixtures';
import { garmentName, groupImage, seedGarments } from './support/products';
import { seedCatalogue } from './support/seed';
import { choose, designerStatus, openDesigner, prepareAndPublish, saveCatalogue, webPreview } from './support/ui';
import { readWebModel, type WebSection } from './support/webModel';

const pageList = (page: Page) => page.locator('.page-panel ol.pages > li');

async function selectWebPage(page: Page, title: string) {
  await pageList(page).filter({ hasText: title }).locator('.page-name').click();
  await expect(webPreview(page).locator('section.web-page h2')).toHaveText(title);
}

test.describe('web designer', () => {
  test('orders pages, sets theme, copy, image group and prices; preview matches the released reader', async ({
    page,
    request,
    visitor,
    t,
  }) => {
    const token = runToken(),
      slug = `web-${token}`;
    const products = await seedGarments(request, token);
    const { a, b, c } = products as Record<'a' | 'b' | 'c', (typeof products)[string]>;
    const { document } = await seedCatalogue(request, {
      title: `Web catalogue ${token}`,
      slug,
      locale: 'en',
      outputs: { web: true, pdf: false },
      description: 'Autumn pieces for the web check.',
    });
    await openDesigner(page, document.id, 'web', t('Web designer'));
    await expect(designerStatus(page)).toContainText(`${t('Saved')} · ${t('Revision')} 1`);

    // Three pages; titles commit on change, as an operator leaving the field would.
    const addPage = async (title: string, productNames: string[]) => {
      await page.getByRole('button', { name: `+ ${t('Add page')}` }).click();
      const field = page.getByRole('textbox', { name: t('Page title') });
      await field.fill(title);
      await field.press('Tab');
      for (const name of productNames) await page.getByRole('checkbox', { name, exact: true }).check();
      await expect(pageList(page).filter({ hasText: title })).toContainText(
        t('{count} products', { count: productNames.length }),
      );
    };
    await addPage('Opening looks', [garmentName(0, token), garmentName(1, token)]);
    await addPage('The grid', [garmentName(2, token), garmentName(0, token)]);
    await page
      .getByRole('group', { name: t('Page template') })
      .getByRole('button', { name: t('Product grid') })
      .click();
    await addPage('Draft page', [garmentName(1, token)]);
    await page.getByRole('checkbox', { name: t('Active page') }).uncheck();
    await expect(webPreview(page).getByText(t('Inactive page'))).toBeVisible();

    await pageList(page)
      .filter({ hasText: 'The grid' })
      .getByRole('button', { name: t('Move page up') })
      .click();
    await expect(pageList(page).locator('.page-name')).toHaveText([
      /^1 · The grid/,
      /^2 · Opening looks/,
      /^3 · Draft page/,
    ]);

    await selectWebPage(page, 'Opening looks');
    await page
      .locator('.product-order li')
      .filter({ hasText: b.document.id })
      .getByRole('button', { name: t('Move product up') })
      .click();
    await expect(page.locator('.product-order li > span')).toContainText([b.document.id, a.document.id]);

    // Theme, with undo and redo of that one change.
    await choose(page, t('Web theme'), t('Grid'));
    await expect(webPreview(page)).toHaveClass(/theme-grid/);
    await page.getByRole('button', { name: t('Undo'), exact: true }).click();
    await expect(webPreview(page)).toHaveClass(/theme-editorial/);
    await page.getByRole('button', { name: t('Redo'), exact: true }).click();
    await expect(webPreview(page)).toHaveClass(/theme-grid/);

    await page.getByText(t('Catalogue copy and price display')).click();
    const copy = {
      header: 'Ocharo atelier',
      collection: 'Autumn 2026',
      coverNote: 'Twelve pieces, cut by hand.',
      footer: 'Made in Tashkent',
    };
    for (const [label, value] of [
      ['Header', copy.header],
      ['Collection title', copy.collection],
      ['Cover note', copy.coverNote],
      ['Footer', copy.footer],
    ] as const) {
      const field = page.getByRole('textbox', { name: t(label), exact: true });
      await field.fill(value);
      await field.press('Tab');
    }
    await choose(page, t('Image group for all products'), t('Detail images'));
    await page.getByRole('checkbox', { name: t('Show wholesale price') }).uncheck();
    await expect(page.getByRole('checkbox', { name: t('Show wholesale price') })).not.toBeChecked();

    await expect(designerStatus(page)).toContainText(t('Unsaved changes'));
    await saveCatalogue(page, t, 2);

    const saved = (await getDesign(request, document.id)).snapshot;
    expect(saved.catalogue?.web.theme).toBe('grid');
    expect(
      saved.catalogue?.web.pages.map(({ title, layout, isActive, productIds }) => ({
        title,
        layout,
        isActive,
        productIds,
      })),
    ).toEqual([
      { title: 'The grid', layout: 'grid', isActive: true, productIds: [c.document.id, a.document.id] },
      { title: 'Opening looks', layout: 'spread', isActive: true, productIds: [b.document.id, a.document.id] },
      { title: 'Draft page', layout: 'spread', isActive: false, productIds: [b.document.id] },
    ]);
    expect(saved.catalogueSettings?.copyByLocale.en).toMatchObject(copy);
    expect(saved.catalogueSettings?.mediaGroup).toBe('detail');
    expect(saved.catalogueSettings?.priceDisplay).toEqual({
      show: true,
      showCurrency: true,
      showQuantity: true,
      showRetail: true,
      showWholesale: false,
    });

    // The draft preview of each active page.
    const previewSections: WebSection[] = [];
    for (const title of ['The grid', 'Opening looks']) {
      await selectWebPage(page, title);
      await expect(webPreview(page).locator('.photographs img').first()).toBeVisible();
      previewSections.push(...(await readWebModel(webPreview(page))).sections);
    }
    const previewModel = await readWebModel(webPreview(page));
    expect(previewSections[1]!.products.map((product) => product.name)).toEqual([
      garmentName(1, token),
      garmentName(0, token),
    ]);
    expect(previewSections[1]!.products[0]!.images).toEqual([groupImage(b, 'detail')]);
    expect(previewSections[1]!.products[0]!.prices).toEqual([`510,000 UZS · 1–9 ${'pieces'}`]);
    await page.locator('.preview-panel').scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('web-designer-desktop.png') });

    for (const width of ['768', '390']) {
      await choose(page, t('Preview size'), `${t(width === '768' ? 'Tablet' : 'Mobile')} · ${width}`);
      const box = await webPreview(page).boundingBox();
      expect(Math.round(box?.width ?? 0), `preview width at ${width}`).toBeLessThanOrEqual(Number(width));
      expect(
        await webPreview(page).evaluate((node) => node.scrollWidth - node.clientWidth),
        'preview overflow',
      ).toBeLessThanOrEqual(1);
    }
    await webPreview(page).screenshot({ path: test.info().outputPath('web-preview-390.png') });

    // Release the saved revision and read it as a buyer would.
    const address = await prepareAndPublish(page, t);
    expect(address).toBe(`/c/${slug}?locale=en`);
    await visitor.goto(address);
    const reader = visitor.locator('article.web-reader');
    await expect(reader.locator('.photographs img').first()).toBeVisible();
    const released = await readWebModel(reader);

    expect(released).toMatchObject({ coverNote: copy.coverNote, footer: copy.footer });
    expect(released.kicker).toBe(`${copy.header} · ${copy.collection}`);
    expect(released, 'the released edition is the preview, page after page').toEqual({
      ...previewModel,
      sections: previewSections,
    });
    await visitor.screenshot({ path: test.info().outputPath('web-reader-desktop.png'), fullPage: true });
  });
});
