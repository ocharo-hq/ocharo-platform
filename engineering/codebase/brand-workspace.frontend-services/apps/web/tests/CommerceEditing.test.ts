import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { CatalogueEdition, CommerceSnapshot } from '@/domain/common/models/Commerce';

import { libraryImage, listedRelease, openCommerce, productNamed, releasePage, savedDraft } from './helpers/Commerce';
import { chooseDeskValue, deskSelect } from './helpers/DeskSelect';
import { fieldControl, fieldValue } from './helpers/Fields';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  releases: vi.fn(),
  save: vi.fn(),
  attach: vi.fn(),
  publish: vi.fn(),
  withdraw: vi.fn(),
  adopt: vi.fn(),
  image: vi.fn((_organization: string, _brand: string, sha: string) => `/images/${sha}`),
}));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));

let page: Awaited<ReturnType<typeof openCommerce>>;
let wrapper: VueWrapper;
async function open(...options: Parameters<typeof openCommerce>): Promise<void> {
  page = await openCommerce(...options);
  wrapper = page.wrapper;
}
const load = (draft: ReturnType<typeof savedDraft> | null) => api.get.mockResolvedValue(ResultExtensions.ok(draft));
const twoProducts = (snapshot: CommerceSnapshot) =>
  snapshot.products.push(productNamed('coat', 'Coat'), productNamed('vest', 'Vest'));

beforeEach(() => {
  api.image.mockImplementation((_organization: string, _brand: string, sha: string) => `/images/${sha}`);
  api.releases.mockResolvedValue(releasePage([]));
  // The server answers a save with the stored draft at its next revision.
  api.save.mockImplementation((_organization: string, _brand: string, revision: number, snapshot: CommerceSnapshot) =>
    Promise.resolve(ResultExtensions.ok(savedDraft(revision + 1, (next) => Object.assign(next, copyOf(snapshot))))),
  );
  load(savedDraft());
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
});
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const lastSaved = () => copyOf(api.save.mock.calls.at(-1)![3] as CommerceSnapshot);
async function confirm(): Promise<void> {
  expect(confirmation.value).not.toBeNull();
  resolveConfirmation(true);
  await flushPromises();
}

describe('a member who may only read', () => {
  beforeEach(async () => {
    load(savedDraft(3, twoProducts));
    await open({ canEdit: false });
  });

  it('opens any product and reads any language of it', async () => {
    await wrapper
      .findAll('button')
      .find((item) => item.text().includes('Vest'))!
      .trigger('click');
    expect(fieldValue(wrapper, 'Product name')).toBe('Vest');

    const language = deskSelect(wrapper, 'Product content language');
    expect(language.element.closest('fieldset[disabled]')).toBeNull();
    await chooseDeskValue(wrapper, 'Product content language', 'ru');
    expect(fieldValue(wrapper, 'Product name')).toBe('Vest (ru)');
  });

  it('cannot change what it reads', () => {
    const name = fieldControl(wrapper, 'Product name').element;
    expect(name.matches(':disabled') || name.closest('fieldset[disabled]') !== null).toBe(true);
    expect(page.hasButton('Save draft')).toBe(false);
  });
});

describe('text fields', () => {
  it('are the SDK controls, with a border and a label each', async () => {
    load(savedDraft(3, twoProducts));
    await open();
    for (const section of ['Products', 'Brand identity', 'Collections', 'Image review', 'Publish & history']) {
      await page.press(section);
      for (const field of wrapper.findAll('input:not([type=hidden]):not([type=checkbox]):not([type=color]), textarea'))
        expect(field.classes(), `${section}: ${field.html().slice(0, 120)}`).toContain('border');
    }
  });
});

describe('a new product ID', () => {
  beforeEach(async () => {
    load(savedDraft(3, twoProducts));
    await open();
  });
  const add = async (id: string) => {
    await fieldControl(wrapper, 'New product ID').setValue(id);
    await page.press('Add product');
  };

  it.each(['Nimcha 08', 'нимча', '-coat', 'coat--8'])(
    'refuses %s and says which characters are allowed',
    async (id) => {
      await add(id);
      expect(wrapper.text()).toContain('Use lowercase letters, digits and single hyphens');
      expect(wrapper.text()).not.toContain('Unsaved changes');
      expect(fieldValue(wrapper, 'New product ID')).toBe(id);
    },
  );

  it('says that an ID is taken instead of ignoring it', async () => {
    await add('coat');
    expect(wrapper.text()).toContain('already used');
  });

  it('opens the added product', async () => {
    await add('nimcha-08');
    expect(wrapper.get('article h2').text()).toBe('nimcha-08');
    expect(fieldValue(wrapper, 'New product ID')).toBe('');
  });
});

describe('a brand without a commerce record', () => {
  beforeEach(() => load(null));

  it('asks for a public slug when its name gives none', async () => {
    await open({ brands: [{ id: 'brand', name: 'Очаро' }] });
    await page.press('Start an empty draft');
    expect(wrapper.text()).toContain('Use lowercase letters, digits and single hyphens');
    expect(page.hasButton('Save draft')).toBe(false);

    await fieldControl(wrapper, 'Public slug').setValue('ocharo');
    await page.press('Start an empty draft');
    await page.press('Save draft');
    expect(api.save).toHaveBeenCalledWith('org', 'brand', 0, expect.anything(), expect.any(AbortSignal));
    expect(lastSaved().slug).toBe('ocharo');
  });

  it('adopts the preserved records under the slug it shows, without another read', async () => {
    await open({ brands: [{ id: 'brand', name: 'Ocharo Atelier' }] });
    expect(fieldValue(wrapper, 'Public slug')).toBe('ocharo-atelier');
    api.adopt.mockResolvedValue(ResultExtensions.ok(savedDraft(1, twoProducts)));
    const reads = api.get.mock.calls.length;

    await page.press('Adopt preserved Ocharo records');
    expect(api.adopt).toHaveBeenCalledWith('org', 'brand', 'ocharo-atelier', expect.any(AbortSignal));
    expect(wrapper.text()).toContain('Coat');
    expect(api.get).toHaveBeenCalledTimes(reads);
  });
});

describe('removing a part of the brand record', () => {
  const hash = 'b'.repeat(64);
  const edition = (productId: string) =>
    ({
      id: 'edition',
      title: 'Autumn',
      locale: 'en',
      pages: [{ id: 'page', title: 'One', productIds: [productId] }],
    }) as unknown as CatalogueEdition;
  function everything(snapshot: CommerceSnapshot): void {
    twoProducts(snapshot);
    snapshot.identity.palette = [
      { key: 'ink', name: 'Ink', hex: '#101010', role: 'text' },
      { key: 'silk', name: 'Silk', hex: '#f0e0d0', role: 'accent' },
    ];
    snapshot.identity.links = [
      { key: 'site', label: 'Site', handle: null, url: 'https://ocharo.example.test/' },
      { key: 'shop', label: 'Shop', handle: null, url: 'https://shop.example.test/' },
    ];
    snapshot.verifiedLinkKeys = ['site', 'shop'];
    snapshot.logos = {
      master: { ...libraryImage('mark', hash), slot: 'master', status: 'draft', uploadedAt: '', role: 'logo' } as never,
    };
    snapshot.collections = [
      {
        id: 'autumn',
        names: { uz: null, ru: null, en: 'Autumn' },
        description: null,
        productIds: ['coat', 'vest'],
        isPublished: false,
        sortOrder: 0,
      },
    ];
  }
  const removeButton = (name: string) => wrapper.get(`button[aria-label="${name}"]`);

  it('removes a colour, a destination with its verification, and a logo', async () => {
    load(savedDraft(3, everything));
    await open();
    await page.press('Brand identity');
    await removeButton('Remove color Ink').trigger('click');
    await removeButton('Remove destination Site').trigger('click');
    await removeButton('Remove logo master').trigger('click');
    await page.press('Save draft');

    expect(lastSaved().identity.palette.map((color) => color.key)).toEqual(['silk']);
    expect(lastSaved().identity.links.map((link) => link.key)).toEqual(['shop']);
    expect(lastSaved().verifiedLinkKeys).toEqual(['shop']);
    expect(lastSaved().logos).toEqual({});
  });

  it('removes a collection after asking', async () => {
    load(savedDraft(3, everything));
    await open();
    await page.press('Collections');
    await removeButton('Remove collection Autumn').trigger('click');
    await flushPromises();
    await confirm();
    await page.press('Save draft');
    expect(lastSaved().collections).toEqual([]);
  });

  it('removes a product after asking, from its collections too', async () => {
    load(savedDraft(3, everything));
    await open();
    await page.press('Remove product');
    await confirm();
    expect(wrapper.get('article h2').text()).toBe('vest');
    await page.press('Save draft');
    expect(lastSaved().products.map((product) => product.document.id)).toEqual(['vest']);
    expect(lastSaved().collections[0]!.productIds).toEqual(['vest']);
  });

  it('keeps a product a catalogue edition shows, and says how to retire it', async () => {
    load(
      savedDraft(3, (snapshot) => {
        everything(snapshot);
        snapshot.catalogueEditions = [edition('coat')];
      }),
    );
    await open();
    expect(page.button('Remove product').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Autumn (en)');
    expect(wrapper.text()).toContain('Archived');
  });

  it('gets out of unsaved edits without reloading the page', async () => {
    load(savedDraft(3, everything));
    await open();
    await page.press('Brand identity');
    await page.press('Add destination');
    expect(wrapper.text()).toContain('Unsaved changes');

    load(savedDraft(4, everything));
    await page.press('Discard changes');
    await confirm();
    expect(wrapper.text()).not.toContain('Unsaved changes');
    expect(wrapper.text()).toContain('Draft 4');
    expect(page.access.setDirty).toHaveBeenLastCalledWith(false);
  });
});

describe('values the server would refuse', () => {
  it('are named at their field before a request is sent, and open from the list', async () => {
    load(savedDraft(3, twoProducts));
    await open();
    await fieldControl(wrapper, 'Category').setValue('');
    await page.press('Brand identity');
    await page.press('Add destination');
    await fieldControl(wrapper, 'Link label').setValue('Site');
    await fieldControl(wrapper, 'HTTPS destination').setValue('http://ocharo.example.test');
    await page.press('Collections');
    await page.press('Save draft');

    expect(api.save).not.toHaveBeenCalled();
    const problems = wrapper.get('[data-problems]').findAll('button');
    expect(problems).toHaveLength(2);
    await problems.find((item) => item.text().includes('Site'))!.trigger('click');
    expect(fieldControl(wrapper, 'HTTPS destination').attributes('aria-invalid')).toBe('true');

    await fieldControl(wrapper, 'HTTPS destination').setValue('https://ocharo.example.test');
    await wrapper.get('[data-problems]').get('button').trigger('click');
    await fieldControl(wrapper, 'Category').setValue('coat');
    expect(wrapper.find('[data-problems]').exists()).toBe(false);
    await page.press('Save draft');
    expect(api.save).toHaveBeenCalledOnce();
  });

  it('withdraws the approval of an image whose kind becomes unknown', async () => {
    const hash = 'c'.repeat(64);
    load(
      savedDraft(3, (snapshot) => {
        snapshot.mediaApprovals[hash] = {
          kind: 'photo',
          approvedForPublication: true,
          sourceUrl: null,
          credit: null,
          rights: null,
        };
      }),
    );
    await open();
    await page.press('Image review');
    await chooseDeskValue(wrapper, 'Image kind', 'unknown');
    await fieldControl(wrapper, 'Source URL').setValue('https://archive.example.test/');
    await fieldControl(wrapper, 'Source URL').setValue('');
    await page.press('Save draft');
    expect(lastSaved().mediaApprovals[hash]).toMatchObject({
      kind: 'unknown',
      approvedForPublication: false,
      sourceUrl: null,
    });
  });
});

describe('requests a change costs', () => {
  it('saves with one request and shows what the server stored', async () => {
    load(savedDraft(3, twoProducts));
    await open();
    const reads = api.get.mock.calls.length;
    api.save.mockResolvedValue(
      ResultExtensions.ok(savedDraft(4, (snapshot) => snapshot.products.push(productNamed('stored', 'Stored')))),
    );
    await fieldControl(wrapper, 'Product name').setValue('Long coat');
    await page.press('Save draft');

    expect(api.get).toHaveBeenCalledTimes(reads);
    expect(api.releases).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('Draft revision 4 saved.');
    expect(wrapper.text()).toContain('Stored');
    expect(page.access.setDirty).toHaveBeenLastCalledWith(false);
  });

  it('attaches an image to an edited draft with one attach and one save, keeping the edits', async () => {
    load(savedDraft(3, twoProducts));
    const image = libraryImage();
    await open({ media: [image] });
    const reads = api.get.mock.calls.length;
    api.attach.mockResolvedValue(
      ResultExtensions.ok(
        savedDraft(4, (snapshot) => {
          twoProducts(snapshot);
          snapshot.mediaApprovals[image.sha256] = {
            kind: 'unknown',
            approvedForPublication: false,
            sourceUrl: null,
            credit: null,
            rights: null,
          };
        }),
      ),
    );
    await fieldControl(wrapper, 'Product name').setValue('Long coat');
    await chooseDeskValue(wrapper, 'Image from media library', image.id);
    await page.press('Attach image');

    expect(api.attach).toHaveBeenCalledWith('org', 'brand', 3, image.id, expect.anything(), expect.any(AbortSignal));
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.save.mock.calls[0]![2]).toBe(4);
    expect(lastSaved().products[0]!.document.locales.en.name).toBe('Long coat');
    expect(lastSaved().products[0]!.document.media.map((item) => item.id)).toEqual([image.id]);
    expect(lastSaved().mediaApprovals).toHaveProperty(image.sha256);
    expect(api.get).toHaveBeenCalledTimes(reads);
  });

  it('keeps the reviewed provenance of an image the brand already uses', async () => {
    const image = libraryImage();
    const reviewed = {
      kind: 'photo' as const,
      approvedForPublication: true,
      sourceUrl: null,
      credit: 'Ocharo',
      rights: null,
    };
    const withReview = (snapshot: CommerceSnapshot) => {
      twoProducts(snapshot);
      snapshot.mediaApprovals[image.sha256] = reviewed;
    };
    load(savedDraft(3, withReview));
    await open({ media: [image] });
    api.attach.mockResolvedValue(ResultExtensions.ok(savedDraft(4, withReview)));
    await chooseDeskValue(wrapper, 'Image from media library', image.id);
    await page.press('Attach image');
    expect(api.attach.mock.calls[0]![4]).toEqual(reviewed);
  });

  it('lists a published release without reading the record again', async () => {
    await open();
    const reads = api.get.mock.calls.length;
    api.releases.mockResolvedValue(releasePage([listedRelease(7, { isLive: true })]));
    api.publish.mockResolvedValue(
      ResultExtensions.ok({
        id: 'release',
        brandId: 'brand',
        revision: 7,
        sourceRevision: 3,
        publishedAt: '2026-09-29T00:00:00Z',
        note: 'Autumn',
        withdrawnAt: null,
        isLive: true,
        snapshot: savedDraft().snapshot,
      }),
    );
    await page.press('Publish & history');
    await wrapper.get('textarea').setValue('Autumn');
    await page.press('Publish catalogue');
    expect(wrapper.text()).toContain('Release 7 · Live');
    expect(wrapper.get('textarea').element.value).toBe('');
    expect(api.get).toHaveBeenCalledTimes(reads);
    expect(api.releases).toHaveBeenCalledTimes(2);
  });

  it('never serializes the whole record while someone types', async () => {
    load(
      savedDraft(3, (snapshot) => {
        for (let index = 0; index < 40; index += 1) snapshot.products.push(productNamed(`p-${index}`, `P ${index}`));
      }),
    );
    await open();
    const stringify = vi.spyOn(JSON, 'stringify');
    await fieldControl(wrapper, 'Product name').setValue('Coat');
    const longest = Math.max(0, ...stringify.mock.results.map((result) => String(result.value ?? '').length));
    expect(longest).toBeLessThan(5_000);
    expect(wrapper.text()).toContain('Unsaved changes');
  });
});

describe('a size that leaves a product', () => {
  it('takes its stock count along, which the server would refuse without the size', async () => {
    load(
      savedDraft(3, (snapshot) => {
        const product = productNamed('coat', 'Coat');
        product.document.sizes = ['S', 'M'];
        product.document.stock = { S: 4, M: 9 };
        snapshot.products.push(product);
      }),
    );
    await open();
    const sizes = fieldControl(wrapper, 'Sizes, separated by commas');
    sizes.element.value = 'M';
    await sizes.trigger('change');
    await page.press('Save draft');
    const { sizes: kept, stock } = lastSaved().products[0]!.document;
    expect({ kept, stock }).toEqual({ kept: ['M'], stock: { M: 9 } });
  });
});

describe('a save the server refuses', () => {
  it('keeps the edits and shows the reason', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    load(savedDraft(3, twoProducts));
    await open();
    api.save.mockResolvedValue(
      ResultExtensions.fail(
        ApiFailureFactory.create('http', new Response(null, { status: 400 }), {
          detail: 'Sizes must be distinct labels.',
        }),
      ),
    );
    await fieldControl(wrapper, 'Product name').setValue('Long coat');
    await page.press('Save draft');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Sizes must be distinct labels.' }));
    expect(fieldValue(wrapper, 'Product name')).toBe('Long coat');
    expect(wrapper.text()).toContain('Unsaved changes');
  });
});
