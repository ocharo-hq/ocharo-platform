import type { Page } from '@playwright/test';
import { getProduct, runToken, seedProduct } from './support/catalogueApi';
import { expect, test } from './support/fixtures';
import { syntheticPhoto } from './support/images';
import { choose, expectDrawn } from './support/ui';

/** Opens a product and waits for its saved revision. */
async function openProduct(page: Page, id: string, revision: number): Promise<void> {
  await page.goto(`/products/${id}`);
  await expect(page.getByText(`${id} · Revision ${revision}`)).toBeVisible();
}

test.describe('product conflicts', () => {
  // The refused save is a 409 response, which Chromium also logs to the console.
  test.use({ allowedConsole: [/status of 409/] });

  test('two tabs save one product; the later one keeps its edits or takes the saved ones', async ({
    page,
    context,
    request,
    t,
  }) => {
    const token = runToken();
    const { document, revision } = await seedProduct(request, {
      variant: `${token}w`,
      locales: { uz: { name: `Umumiy nimcha ${token}` } },
    });
    const other = await context.newPage();
    await openProduct(page, document.id, revision);
    await openProduct(other, document.id, revision);

    const note = (tab: Page) => tab.getByRole('textbox', { name: t('Internal note (not printed)') });
    const family = (tab: Page) => tab.getByRole('textbox', { name: t('Design family') });
    const save = (tab: Page) => tab.getByRole('button', { name: t('Save'), exact: true });
    const conflict = (tab: Page) => tab.locator('.product-conflict');
    const savedAt = (tab: Page, value: number) =>
      expect(tab.getByText(`${document.id} · ${t('Revision')} ${value}`, { exact: false }).first()).toBeVisible();

    await note(other).fill('From the other tab');
    await family(other).fill('Linen');
    await save(other).click();
    await savedAt(other, revision + 1);

    // Keep mine: the field both changed is mine, the one only they changed stays theirs.
    await note(page).fill('From this tab');
    await save(page).click();
    await expect(conflict(page)).toContainText(
      t('Saved elsewhere: this product is now at revision {revision}. Your edits are kept.', {
        revision: revision + 1,
      }),
    );
    await expect(conflict(page).getByRole('listitem')).toHaveCount(2);
    await expect(save(page)).toBeDisabled();
    expect((await getProduct(request, document.id)).document.notes).toBe('From the other tab');
    await conflict(page)
      .getByRole('button', { name: t('Keep mine') })
      .click();
    await savedAt(page, revision + 2);
    await expect(conflict(page)).toBeHidden();
    await expect(family(page)).toHaveValue('Linen');
    expect((await getProduct(request, document.id)).document).toMatchObject({
      notes: 'From this tab',
      designId: 'Linen',
    });

    // Take theirs: the other tab gives its edit up and holds the saved product.
    await note(other).fill('Given up');
    await save(other).click();
    await conflict(other)
      .getByRole('button', { name: t('Take theirs') })
      .click();
    await expect(conflict(other)).toBeHidden();
    await expect(note(other)).toHaveValue('From this tab');
    await expect(other.getByText(t('All changes saved'))).toBeVisible();
    expect((await getProduct(request, document.id)).revision).toBe(revision + 2);
  });
});

test('an active product named in English only is saved from the editor', async ({ page, request, t }) => {
  const token = runToken(),
    name = `Linen vest ${token}`;
  const { document, revision } = await seedProduct(request, { variant: `${token}e`, locales: { en: { name } } });
  expect(document.status).toBe('active');
  expect(document.locales.uz.name ?? null).toBeNull();
  await openProduct(page, document.id, revision);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  await page.getByRole('textbox', { name: t('Internal note (not printed)') }).fill('Ask for the second photo');
  await page.getByRole('button', { name: t('Save'), exact: true }).click();
  await expect(page.getByText(`${document.id} · ${t('Revision')} ${revision + 1}`, { exact: true })).toBeVisible();
  await expect(page.getByText(t('All changes saved'))).toBeVisible();
  expect((await getProduct(request, document.id)).document).toMatchObject({
    status: 'active',
    notes: 'Ask for the second photo',
  });
});

test('a new product gets its text and image in the editor and becomes active', async ({ page, request, t }) => {
  const token = runToken(),
    name = `Hand-made vest ${token}`;
  await page.goto('/products/new');
  await page.getByRole('textbox', { name: t('Variant code (blank = automatic)') }).fill(`${token}n`);
  const copy = page.getByRole('region', { name: t('Product text') });
  for (const [language, text] of [
    ['O‘zbekcha', `Qo‘lda tikilgan nimcha ${token}`],
    ['English', name],
  ] as const) {
    await choose(copy, t('Content language'), language);
    await copy.getByRole('textbox', { name: t('Name'), exact: true }).fill(text);
    await copy.getByRole('checkbox', { name: `${t('I confirm the translation')} · ${language}` }).check();
  }
  await page.getByRole('button', { name: t('Save'), exact: true }).click();
  const id = `nimcha-${token}n`;
  await expect(page).toHaveURL(new RegExp(`/products/${id}$`));

  const images = page.getByRole('region', { name: t('Images') });
  const chooser = page.waitForEvent('filechooser');
  await images.getByRole('button', { name: t('Add'), exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'vest.png', mimeType: 'image/png', buffer: syntheticPhoto([180, 60, 140], 600, 800) });
  await expect(images.getByRole('listitem')).toHaveCount(1);
  await expectDrawn(images.locator('li img'));

  await page
    .getByRole('group', { name: t('Status') })
    .getByRole('button', { name: t('Active') })
    .click();
  await page.getByRole('button', { name: t('Save'), exact: true }).click();
  await expect(page.getByText(t('All changes saved'))).toBeVisible();
  const { document } = await getProduct(request, id);
  expect(document.status).toBe('active');
  expect(document.locales.en).toMatchObject({ status: 'approved', name });
  expect(document.media).toHaveLength(1);
});
