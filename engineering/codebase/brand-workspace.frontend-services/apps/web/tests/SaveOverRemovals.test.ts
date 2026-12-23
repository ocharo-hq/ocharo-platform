import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { CommerceDraft, CommerceImage, CommerceSnapshot } from '@/domain/common/models/Commerce';
import { commerceDifferences } from '@/domain/common/TextDifferences';
import FeedbackHost from '@/presentation/common/FeedbackHost.vue';

import { productNamed, savedDraft } from './helpers/Commerce';
import { openDesk, Org } from './helpers/DeskShell';
import { typeInto } from './helpers/Fields';

const Brand = { id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' };
let desk: Awaited<ReturnType<typeof openDesk>> | undefined;

beforeAll(async () => {
  await import('@/presentation/commerce/pages/CommercePage.vue');
}, 60_000);
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const priced = (id: string, name: string) => {
  const product = productNamed(id, name);
  product.document.pricing = { currency: 'UZS', status: 'draft', wording: null, tiers: [] };
  return product;
};
const photo: CommerceImage = {
  ...{ id: 'a', role: 'model', fileName: 'a.png', contentType: 'image/png', byteLength: 1, sha256: 'a' },
  ...{ width: null, height: null, hasPreview: false, alt: null, sourcePath: null },
};
const link = { key: 'shop', label: 'Shop', handle: null, url: 'https://example.test/' };
const colour = { key: 'ink', name: 'Ink', hex: '#222222', role: 'primary' };
const record = (change: (snapshot: CommerceSnapshot) => void) => savedDraft(1, change).snapshot;

describe('the values only the newer revision has', () => {
  const text = record((snapshot) => void snapshot.products.push(productNamed('vest', 'Vest')));
  const revision = record((snapshot) => {
    const product = priced('vest', 'Vest');
    product.document.media = [photo];
    snapshot.products.push(product);
    snapshot.identity.links.push(link);
    snapshot.identity.palette.push(colour);
  });
  const removals = (mine: CommerceSnapshot, theirs: CommerceSnapshot) =>
    commerceDifferences(mine, theirs).filter(({ onlyIn }) => onlyIn === 'revision');

  it('are named on the line of their part', () => {
    expect(removals(text, revision)).toEqual([
      { name: 'Brand identity', lost: ['links', 'colors'], onlyIn: 'revision' },
      { name: 'Vest', isProduct: true, images: 1, lost: ['prices'], onlyIn: 'revision' },
    ]);
  });

  it('are no removal when the text has them, or adds them', () => {
    expect(removals(revision, text)).toEqual([]);
    expect(removals(revision, revision)).toEqual([]);
  });
});

describe('the question about a newer revision of products', () => {
  const eight = (make: (id: string, name: string) => ReturnType<typeof productNamed>) =>
    savedDraft(1, (snapshot) => {
      for (let index = 1; index <= 8; index += 1) snapshot.products.push(make(`vest-${index}`, `Vest ${index}`));
    });

  it('names every product and what saving removes from it', async () => {
    let newest: CommerceDraft = eight(productNamed);
    desk = await openDesk(`/organizations/${Org}/products`, ({ path, method }) => {
      if (path.endsWith('/brands')) return Response.json({ data: [Brand] });
      if (!path.endsWith('/commerce')) return undefined;
      if (method !== 'PUT') return Response.json({ data: newest });
      const problem = { status: 409, code: 'Conflict', reason: 'revision_stale', currentRevision: 2 };
      return Response.json({ ...problem, savedSince: [] }, { status: 409 });
    });
    await flushPromises();
    const press = async (label: string) => {
      await desk!.wrapper
        .findAll('button')
        .find((item) => item.text() === label)!
        .trigger('click');
      await flushPromises();
    };
    await press('Brand identity');
    await typeInto(desk.wrapper, 'Brand name', 'Mine');
    newest = { ...eight(priced), revision: 2 };
    newest.snapshot.identity.links.push(link);
    await press('Save draft');

    const host = mount(FeedbackHost, { attachTo: document.body });
    await flushPromises();
    const lines = [...document.querySelectorAll('[role=alertdialog] li')].map((item) => item.textContent!.trim());
    for (let index = 1; index <= 8; index += 1) {
      expect(lines).toContain(`Vest ${index}: prices`);
      expect(lines).toContain(`Vest ${index}`);
    }
    expect(lines).toContain('Brand identity: links');
    expect(document.querySelector('[role=alertdialog]')!.textContent).not.toContain(' more');
    expect(confirmation.value).not.toBeNull();
    host.unmount();
  });
});
