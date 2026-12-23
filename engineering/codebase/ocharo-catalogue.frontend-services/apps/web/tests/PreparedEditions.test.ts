import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import { createDesignApi, type ReleaseSummary } from '../src/integration/design/DesignApi';
import { api, catalogueDocument, refused } from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { OtherUser, publishSession } from './helpers/IdentitySessions';
import { Aziza, editionSummary, preparedEdition } from './helpers/Releases';
import { httpOver } from './helpers/TestHttp';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

const DesignId = catalogueDocument().id;
const Outdated = 'One of its products, the settings or the catalogue itself was saved since.';
const errors: string[] = [];
let unsubscribe = () => {};
let screen: DesignerScreen;

/** What an editor prepared from revision 2, the saved one. */
const prepared = (more: Partial<ReleaseSummary> = {}) => editionSummary({ preparedBy: Aziza, ...more });
/** Its files: one PDF page and a website of one product, which was saved again since. */
const files = () =>
  preparedEdition({
    designId: DesignId,
    products: [
      { id: 'nimcha-v01', name: 'Waistcoat', revision: 1 },
      { id: 'gone-v01', name: null, revision: 1 },
    ],
    pages: [
      {
        id: 'cover',
        title: 'Cover',
        widthMm: 210,
        heightMm: 297,
        pngAsset: 'page-cover.png',
        pdfAsset: 'page-cover.pdf',
      },
    ],
    pdfAsset: 'catalogue.pdf',
  });

async function open(editions: ReleaseSummary[]) {
  api.releases.mockResolvedValue(ResultExtensions.ok(editions));
  screen = await openScreen(catalogueDocument(), 'web');
}
const waiting = () => screen.page.findAll('.publication-waiting li').map((item) => item.text());
const dialog = () => document.querySelector<HTMLElement>('.edition-review');
async function review(at = 0) {
  await screen.page.findAll('.publication-waiting li button')[at]!.trigger('click');
  await flushPromises();
}
async function press(text: string) {
  [...dialog()!.querySelectorAll('button')].find((item) => item.textContent?.trim() === text)!.click();
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
  api.release.mockResolvedValue(ResultExtensions.ok(files()));
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  screen.page.unmount();
  document.body.innerHTML = '';
});

describe('editions waiting to be published', () => {
  it('are listed with who prepared them and when, beside how many a publish would accept', async () => {
    await open([
      prepared(),
      prepared({ id: 'older', designRevision: 1, createdAtUtc: '2026-12-10T09:00:00Z', preparedBy: null }),
      prepared({ id: 'public', publishedAtUtc: '2026-12-11T09:00:00Z', isCurrent: true }),
      prepared({ id: 'gone', withdrawnAtUtc: '2026-12-12T09:00:00Z' }),
    ]);
    expect(waiting()).toEqual([
      expect.stringMatching(/^Revision 2 in English\s*Prepared 20 Dec 2026, 14:00 by Aziza\s*Review/),
      expect.stringMatching(/^Revision 1 in English\s*Prepared 10 Dec 2026, 14:00 by unknown/),
    ]);
    expect(waiting()[1]).toContain('The catalogue was saved since: this is revision 1, and it is at 2 now.');
    expect(screen.page.get('.publication summary').text()).toMatch(/[^·] · Waiting to be published: 1$/);
  });

  it('say that a product or the settings were saved since when the catalogue was not', async () => {
    await open([prepared({ isOutdated: true })]);
    expect(waiting()[0]).toContain(`Outdated. ${Outdated}`);
    expect(screen.button('Publish catalogue').attributes('aria-disabled')).toBe('true');
    expect(screen.page.find('.publication-publishable').exists()).toBe(false);
  });

  it('are outdated by a save made here, without asking the API', async () => {
    await open([prepared()]);
    await screen.enter('Name', 'Renamed');
    await screen.button('Save catalogue').trigger('click');
    await flushPromises();
    expect(waiting()[0]).toContain('this is revision 2, and it is at 3 now');
  });
});

describe('the review of an edition somebody else prepared', () => {
  it('shows its pages and files as a publish makes them public', async () => {
    await open([prepared({ excludedProducts: [{ id: 'nimcha-v01', reason: 'no_active_image' }] })]);
    await review();
    expect(api.release).toHaveBeenCalledWith(DesignId, 'release-next', expect.anything());
    const base = `/api/catalogue/designs/${DesignId}/releases/release-next/assets`;
    const picture = dialog()!.querySelector('img')!;
    expect([picture.getAttribute('src'), picture.alt]).toEqual([`${base}/page-cover.png/preview`, 'Cover']);
    expect([...dialog()!.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      `${base}/catalogue.pdf`,
      `${base}/page-cover.pdf`,
    ]);
    expect(dialog()!.textContent).toContain('Waistcoat (nimcha-v01): no active image');

    picture.dispatchEvent(new Event('error'));
    await flushPromises();
    expect(picture.getAttribute('src')).toBe(`${base}/page-cover.png`);
  });

  it('publishes exactly that edition at the revision it was prepared from', async () => {
    await open([prepared({ id: 'newer', locale: 'uz' }), prepared({ createdAtUtc: '2026-12-19T09:00:00Z' })]);
    await review(1);
    api.publish.mockResolvedValue(ResultExtensions.ok(prepared({ isCurrent: true })));
    await press('Publish this edition');
    expect(confirmation.value?.message).toContain('Publish revision 2 in English?');
    resolveConfirmation(true);
    await flushPromises();
    expect(api.publish).toHaveBeenCalledExactlyOnceWith(DesignId, 'release-next', 2);
    expect(dialog()).toBeNull();
  });

  it('says why an outdated one cannot be published, naming the products saved since', async () => {
    await open([prepared({ isOutdated: true })]);
    await review();
    const text = dialog()!.textContent!;
    expect(text).toContain('This edition is outdated and cannot be published.');
    expect(text).toContain(Outdated);
    expect(text).toContain('Saved since: Waistcoat (nimcha-v01)');
    expect(text).not.toContain('Publish this edition');
  });

  it('is open to an editor, who reads why the publish is not theirs', async () => {
    publishSession(OtherUser);
    await open([prepared()]);
    await review();
    expect(dialog()!.querySelector('img')).not.toBeNull();
    expect(dialog()!.textContent).toContain('Your account cannot publish catalogues.');
    expect(dialog()!.textContent).not.toContain('Publish this edition');
  });

  it('closes again when the files cannot be read', async () => {
    await open([prepared()]);
    api.release.mockResolvedValue(refused(404, 'This release is not there.'));
    await review();
    expect(dialog()).toBeNull();
    expect(errors).toHaveLength(1);
  });
});

describe('a publish that comes too late', () => {
  it('is not sent for an edition that went out of date meanwhile', async () => {
    await open([prepared()]);
    api.releases.mockResolvedValue(ResultExtensions.ok([prepared({ isOutdated: true })]));
    await screen.button('Publish catalogue').trigger('click');
    await flushPromises();
    expect(confirmation.value).toBeNull();
    expect(errors).toEqual([`${Outdated} Prepare it again to publish it.`]);
  });

  it('reads the editions again when the API refuses one as outdated', async () => {
    await open([prepared()]);
    api.publish.mockResolvedValue(refused(409, 'Prepare it again.', 'release_outdated'));
    await screen.button('Publish catalogue').trigger('click');
    await flushPromises();
    api.releases.mockResolvedValue(ResultExtensions.ok([prepared({ isOutdated: true })]));
    resolveConfirmation(true);
    await flushPromises();
    expect(errors).toEqual(['Prepare it again.']);
    expect(waiting()[0]).toContain('Outdated.');
  });
});

describe('a prepared edition on the wire', () => {
  it('reads its website as readers would', async () => {
    const sha = 'a'.repeat(64);
    const id = '01a2a34d-783a-7933-b5c0-24df60465d63';
    const raw = {
      ...{ id, designId: 'd', designRevision: 1, slug: 'spring', title: 'Spring', description: '', locale: 'en' },
      ...{ createdAtUtc: '2026-12-23T14:28:12Z', pages: [], assets: {} },
      web: {
        ...{ theme: 'grid', mediaGroup: 'all', copy: {}, productMedia: { 'nimcha-v01': [sha] } },
        pages: [{ id: 'one', title: 'Vests', layout: 'grid', productIds: ['nimcha-v01'] }],
        priceDisplay: { show: true, showCurrency: true, showQuantity: true, showRetail: true, showWholesale: true },
      },
      products: [
        {
          ...{ id: 'nimcha-v01', name: 'Vest', localeStatus: 'approved', revision: 71, sizes: ['S'], tags: [] },
          // The feed leaves a price that is not set out.
          pricing: {
            ...{ currency: 'UZS', status: 'confirmed', wholesale: 200000 },
            tiers: [{ minimumQuantity: 10, unitPrice: 200000 }],
          },
          images: [{ role: 'cutout', url: `/api/catalogue/media/${sha}`, sha256: sha, isActive: true }],
        },
      ],
    };
    const { createDesignApi: create } = await vi.importActual<{ createDesignApi: typeof createDesignApi }>(
      '../src/integration/design/DesignApi',
    );
    const read = await create(httpOver((async () => Response.json({ data: raw })) as typeof globalThis.fetch)).release(
      'd',
      id,
    );
    expect(read.ok && read.value).toMatchObject({
      products: [{ id: 'nimcha-v01', name: 'Vest', revision: 71 }],
      ...{ pdfAsset: null, excludedProducts: null },
      web: { title: 'Spring', products: [{ id: 'nimcha-v01', pricing: { retail: null, wholesale: 200000 } }] },
    });
  });
});
