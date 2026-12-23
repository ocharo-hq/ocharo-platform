import type { Page } from '@playwright/test';
import { runToken, seedProduct } from './support/catalogueApi';
import { expect, horizontalOverflow, test } from './support/fixtures';
import { groupedImages } from './support/products';
import { signedInAs } from './support/Session';
import { openWaiting, publishProducts, readFeed, sendRelease } from './support/releases';
import { confirm } from './support/ui';

const sign = (page: Page) => page.locator('.unpublished-sign');
const history = (page: Page) => page.locator('.release-history > li');

// A publish is refused while other tests save products, and one that removes a product asks first: both are 409.
test.use({ allowedConsole: [/status of (404|409)/] });

test('a saved price is public only after a publish, and leaves the feed with a withdrawal', async ({
  page,
  request,
  visitor,
  t,
}) => {
  const token = runToken(),
    name = `Released vest ${token}`;
  const { document } = await seedProduct(request, {
    variant: `${token}r`,
    locales: { en: { name }, fr: { name: `Gilet ${token}` } },
    images: groupedImages([180, 140, 120]),
    prices: [420_000, 380_000],
  });
  const image = `/api/catalogue/media/${document.media[0]!.sha256}`;
  const shown = async () => (await readFeed(visitor)).products.find((product) => product.id === document.id);

  const waiting = await openWaiting(page);
  await expect(waiting).toContainText(name);
  expect((await visitor.request.get(image)).status(), 'its image is private until then').toBe(404);
  await publishProducts(page, `First ${token}`);
  expect(await shown()).toMatchObject({ name, pricing: { retail: 420_000, wholesale: 380_000 } });
  expect((await visitor.request.get(image)).status()).toBe(200);

  // A price saved and confirmed in the editor still waits for a publish.
  await page.goto(`/products/${document.id}`);
  const price = page.getByRole('region', { name: t('Price') });
  await price.getByRole('spinbutton', { name: t('1–9 pieces · UZS per piece') }).fill('450000');
  await price.getByRole('checkbox', { name: t('Prices confirmed by the owner') }).check();
  await page.getByRole('button', { name: t('Save'), exact: true }).click();
  await expect(page.getByText(t('All changes saved'))).toBeVisible();
  await expect(sign(page).last()).toContainText(t('Changes not public yet: {count}', { count: '' }).trim());
  expect((await shown())?.pricing?.retail).toBe(420_000);

  await sign(page).last().click();
  await expect(page).toHaveURL(/\/releases$/);
  await expect(waiting.locator('.release-changes li').filter({ hasText: name })).toContainText(t('Price'));
  await publishProducts(page, `Second ${token}`);
  expect((await shown())?.pricing?.retail).toBe(450_000);
  await expect(page.getByRole('region', { name: t('Live now') })).toContainText(`Second ${token}`);
  await expect(history(page).first()).toContainText(`Second ${token}`);
  // The form left with what it published, and the keyboard goes on from its card.
  await expect(waiting.getByRole('heading', { level: 2 })).toBeFocused();

  // Taking the product out names it before it leaves the public sites.
  await page.goto('/');
  await page.getByRole('searchbox', { name: t('Search') }).fill(document.id);
  await page.getByRole('button', { name: `${t('Select')} ${document.id}`, exact: true }).click();
  await page.getByRole('button', { name: t('Archive'), exact: true }).click();
  await confirm(page, t('Archive'));
  await expect(page.getByRole('status').filter({ hasText: t('Status') })).toBeVisible();
  await page.goto('/releases');
  const questions = await publishProducts(page, `Third ${token}`);
  expect(questions.flat().join('\n')).toContain(document.id);
  expect(await shown()).toBeUndefined();

  // The second release comes back over the third, and the product with it.
  const second = history(page).filter({ hasText: `Second ${token}` });
  await second.getByRole('button', { name: new RegExp(`^${t('Make live again')}`) }).click();
  const dialog = page.locator('.release-return');
  await expect(dialog.locator('.release-changes li').filter({ hasText: name })).toBeVisible();
  await sendRelease(page, {
    form: dialog,
    note: `Back ${token}`,
    submit: t('Make it live again'),
    path: /\/releases\/[^/]+\/activate$/,
  });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: t('History') })).toBeFocused();
  expect((await shown())?.pricing?.retail).toBe(450_000);

  // A withdrawal empties the feed, and every page says that nothing is public.
  const live = page.getByRole('region', { name: t('Live now') });
  const opener = live.getByRole('button', { name: t('Withdraw'), exact: true });
  await opener.click();
  await expect(live.getByRole('textbox')).toBeFocused();
  await live.getByRole('button', { name: t('Cancel') }).click();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(live).toContainText('Marketing takes no new posts from the products.');
  await expect(live).toContainText('Posts already queued in Marketing still go out; cancel them there.');
  await live.getByRole('textbox').fill(`Wrong prices ${token}`);
  await live.getByRole('button', { name: /^Withdraw release/ }).click();
  await expect(live).toContainText(t('The public feed lists no product now.'));
  await expect(live).toContainText(`Wrong prices ${token}`);
  await expect(live.getByRole('heading', { level: 2 })).toBeFocused();
  expect((await readFeed(visitor)).products).toEqual([]);
  await page.goto('/stock');
  await expect(sign(page)).toHaveText(/^Nothing is public now\. Changes waiting: [1-9]/);
  await page.goto('/print');
  await expect(page.getByText('No product is public now.')).toBeVisible();

  await page.goto('/releases');
  await publishProducts(page, `Last ${token}`);
});

test('the releases page fits every width in both colours, and an editor reads why the publish is not theirs', async ({
  page,
  browser,
  request,
  t,
}) => {
  const token = runToken();
  await seedProduct(request, { variant: `${token}w`, locales: { en: { name: `Waiting vest ${token}` } } });
  await expect(await openWaiting(page)).toContainText(token);
  const problems: Record<string, unknown> = {};
  for (const colorScheme of ['light', 'dark'] as const)
    for (const [width, height] of [
      [390, 844],
      [820, 1180],
      [1440, 900],
    ] as const) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height });
      await expect(page.getByRole('region', { name: t('History') })).toBeVisible();
      const overflow = await horizontalOverflow(page);
      const small = await page
        .locator('main')
        .locator('button, a[href]')
        .evaluateAll((controls) =>
          controls
            .map((control) => [control.textContent?.trim() ?? '', control.getBoundingClientRect().height] as const)
            .filter(([, size]) => size > 0 && size < 44),
        );
      if (overflow > 0 || small.length) problems[`${width} ${colorScheme}`] = { overflow, small };
      await page.screenshot({
        path: test.info().outputPath(`releases-${width}-${colorScheme}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }
  expect(problems, 'a page wider than the screen, or targets under 44 px').toEqual({});

  const context = await browser.newContext({ extraHTTPHeaders: signedInAs('editor') });
  const desk = await context.newPage();
  await desk.goto('/releases');
  await expect(desk.locator('.release-block')).toContainText('Your account can edit products, not publish them.');
  await expect(desk.getByRole('button', { name: t('Publish products') })).toHaveCount(0);
  await desk.screenshot({ path: test.info().outputPath('releases-editor.png'), fullPage: true });
  await context.close();
});
