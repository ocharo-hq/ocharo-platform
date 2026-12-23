import type { Page } from '@playwright/test';
import { getDesign, runToken } from './support/catalogueApi';
import { expect, test } from './support/fixtures';
import { garmentName, seedGarments } from './support/products';
import { seedCatalogue } from './support/seed';
import { confirm, designerStatus, openDesigner, openPublication, saveCatalogue, webPreview } from './support/ui';

test.describe('designer safety', () => {
  test('duplicates and removes a web page; undo restores it', async ({ page, request, t }) => {
    const token = runToken();
    const products = await seedGarments(request, token);
    const { document } = await seedCatalogue(request, {
      title: `Pages ${token}`,
      slug: `pages-${token}`,
      locale: 'en',
      outputs: { web: true, pdf: false },
      web: [{ title: 'Looks', productIds: [products.a!.document.id] }],
    });
    await openDesigner(page, document.id, 'web', t('Web designer'));
    const pages = page.locator('.page-panel ol.pages > li .page-name');
    await page.getByRole('button', { name: t('Duplicate page') }).click();
    await expect(pages).toHaveText([/^1 · Looks/, new RegExp(`^2 · Looks · ${t('Copy')}`)]);
    await page.getByRole('button', { name: t('Remove page') }).click();
    await confirm(page, t('Remove page'));
    await expect(pages).toHaveCount(1);
    await page.getByRole('button', { name: t('Undo'), exact: true }).click();
    await expect(pages).toHaveCount(2);
  });

  test('restores a saved revision as an unsaved draft', async ({ page, request, t }) => {
    const token = runToken();
    const products = await seedGarments(request, token);
    const { document } = await seedCatalogue(request, {
      title: `History ${token}`,
      slug: `history-${token}`,
      locale: 'en',
      outputs: { web: true, pdf: false },
      web: [{ title: 'Original title', productIds: [products.a!.document.id] }],
    });
    await openDesigner(page, document.id, 'web', t('Web designer'));
    const field = page.getByRole('textbox', { name: t('Page title') });
    await field.fill('Changed title');
    await field.press('Tab');
    await saveCatalogue(page, t, 2);

    const publication = await openPublication(page, t);
    const revision1 = publication.locator('ol li').filter({ hasText: `${t('Revision')} 1 ·` });
    await revision1.getByRole('button', { name: t('Restore revision') }).click();
    await confirm(page, t('Restore revision'));
    await expect(
      page.getByRole('status').filter({ hasText: t('Historical revision loaded. Save to create a new revision.') }),
    ).toBeVisible();
    await expect(webPreview(page).locator('section.web-page h2')).toHaveText('Original title');
    await expect(designerStatus(page)).toContainText(t('Unsaved changes'));
    await saveCatalogue(page, t, 3);
    expect((await getDesign(request, document.id)).snapshot.catalogue?.web.pages[0]?.title).toBe('Original title');
  });

  test('offers the recovery copy after a reload with unsaved changes', async ({ page, request, t }) => {
    const token = runToken();
    const products = await seedGarments(request, token);
    const { document } = await seedCatalogue(request, {
      title: `Recovery ${token}`,
      slug: `recovery-${token}`,
      locale: 'en',
      outputs: { web: true, pdf: false },
      web: [{ title: 'Before', productIds: [products.a!.document.id] }],
    });
    await openDesigner(page, document.id, 'web', t('Web designer'));
    await page.getByRole('checkbox', { name: garmentName(1, token), exact: true }).check();
    await expect(designerStatus(page)).toContainText(t('Unsaved changes'));
    page.once('dialog', (dialog) => void dialog.accept());
    await page.reload();
    await expect(page.getByText(t('Unsaved changes from this browser tab are available.'))).toBeVisible();
    await page.getByRole('button', { name: t('Restore recovery copy') }).click();
    await expect(page.locator('.product-order li > span')).toContainText([
      products.a!.document.id,
      products.b!.document.id,
    ]);
    await expect(designerStatus(page)).toContainText(t('Unsaved changes'));
  });
});

test.describe('designer conflicts', () => {
  // The refused save is a 409 response, which Chromium also logs to the console.
  test.use({ allowedConsole: [/status of 409/] });

  test('a save from a stale tab is refused, keeps the edits and settles either way', async ({
    page,
    context,
    request,
    t,
  }) => {
    const token = runToken();
    const products = await seedGarments(request, token);
    const { document } = await seedCatalogue(request, {
      title: `Conflict ${token}`,
      slug: `conflict-${token}`,
      locale: 'en',
      outputs: { web: true, pdf: false },
      web: [{ title: 'Shared', productIds: [products.a!.document.id] }],
    });
    const other = await context.newPage();
    await openDesigner(page, document.id, 'web', t('Web designer'));
    await openDesigner(other, document.id, 'web', t('Web designer'));

    const title = (tab: Page) => tab.getByRole('textbox', { name: t('Page title') });
    const saved = async () => (await getDesign(request, document.id)).snapshot.catalogue?.web.pages[0]?.title;
    const refusedRename = async (tab: Page, value: string, base: number) => {
      await title(tab).fill(value);
      await title(tab).press('Tab');
      await tab.getByRole('button', { name: t('Save catalogue'), exact: true }).click();
      const notice = tab.getByRole('alert').filter({
        hasText: t('This catalogue was saved elsewhere after revision {revision}. Your changes are still here.', {
          revision: base,
        }),
      });
      await expect(notice).toBeVisible();
      await expect(designerStatus(tab)).toContainText(t('Unsaved changes'));
      await expect(title(tab)).toHaveValue(value);
      return notice;
    };

    await title(other).fill('Saved in the other tab');
    await title(other).press('Tab');
    await saveCatalogue(other, t, 2);
    const first = await refusedRename(page, 'Kept over the other tab', 1);
    expect(await saved()).toBe('Saved in the other tab');
    await first.getByRole('button', { name: t('Keep mine on the latest') }).click();
    await expect(designerStatus(page)).toContainText(`${t('Saved')} · ${t('Revision')} 3`);
    await expect(first).toBeHidden();
    expect(await saved()).toBe('Kept over the other tab');

    const second = await refusedRename(other, 'Given up', 2);
    await second.getByRole('button', { name: t('Reload theirs') }).click();
    await expect(designerStatus(other)).toContainText(`${t('Saved')} · ${t('Revision')} 3`);
    await expect(second).toBeHidden();
    await expect(title(other)).toHaveValue('Kept over the other tab');
    await other.getByRole('button', { name: t('Undo'), exact: true }).click();
    await expect(title(other)).toHaveValue('Given up');
    expect(await saved()).toBe('Kept over the other tab');
  });
});
