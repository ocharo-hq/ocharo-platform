import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import IdentityPage from '../src/presentation/brand/IdentityPage.vue';
import { mountBrand, mountInBrand } from './helpers/BrandApp';
import { draftView, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { findButton, press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const name = (wrapper: VueWrapper) => wrapper.get<HTMLInputElement>('input[name="name"]');

describe('Leaving Identity', () => {
  async function open() {
    serveBrandReads();
    const app = await mountBrand('/identity');
    mounted.push(app.wrapper);
    await settleBrandReads();
    return app;
  }

  it('holds the navigation while edits are unsaved, until the person chooses', async () => {
    const { wrapper, router } = await open();
    await name(wrapper).setValue('Unsaved name');
    await router.push('/logos');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/identity');
    expect(document.body.textContent).toContain('Leave without saving?');
    await press('Keep editing');
    expect(router.currentRoute.value.path).toBe('/identity');
    expect(name(wrapper).element.value).toBe('Unsaved name');
    await router.push('/logos');
    await flushPromises();
    await press('Leave');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/logos'));
  });

  it('lets a person leave a form with no edits', async () => {
    const { router } = await open();
    await router.push('/logos');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/logos');
  });
});

describe('Identity saved by someone else', () => {
  /** A dirty form whose first save is refused, after another person saved revision 5. */
  async function conflict() {
    serveBrandReads();
    const save = vi
      .spyOn(brandApi, 'saveIdentity')
      .mockResolvedValue(ResultExtensions.ok({ ...draftView(), revision: 6 }))
      .mockResolvedValueOnce(ResultExtensions.fail({ ...ApiFailureFactory.create('http'), status: 409 }));
    const { wrapper } = await mountInBrand(IdentityPage);
    mounted.push(wrapper);
    await flushPromises();
    await name(wrapper).setValue('My name');
    const theirs = draftView();
    theirs.revision = 5;
    theirs.draft.identity.name = 'Their name';
    vi.mocked(brandApi.draft).mockResolvedValue(ResultExtensions.ok(theirs));
    await press('Save');
    await settleBrandReads();
    return { wrapper, save };
  }

  it('saves mine over it, against the revision read after the refusal', async () => {
    const { wrapper, save } = await conflict();
    expect(name(wrapper).element.value).toBe('My name');
    await press('Save mine over it');
    await settleBrandReads();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]?.[0]).toBe(5);
    expect(save.mock.calls[1]?.[1].name).toBe('My name');
    expect(findButton('Save mine over it')).toBeUndefined();
  });

  it('loads the saved version in place of my edits', async () => {
    const { wrapper, save } = await conflict();
    await press('Load the saved version');
    expect(name(wrapper).element.value).toBe('Their name');
    expect(findButton('Load the saved version')).toBeUndefined();
    expect(findButton('Save')!.disabled).toBe(true);
    expect(save).toHaveBeenCalledOnce();
  });
});
