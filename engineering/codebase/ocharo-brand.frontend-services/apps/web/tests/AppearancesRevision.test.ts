import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { Temporal } from 'temporal-polyfill';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient, wodEnvelope } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { BrandAppearance } from '../src/domain/brand/BrandModels';
import { brandApi, createBrandApi } from '../src/integration/brand';
import AppearancesPage from '../src/presentation/brand/AppearancesPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import { refusal, scheduledEvent, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { fieldInput, findButton, press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function open(appearances: BrandAppearance[] = [scheduledEvent()]) {
  serveBrandReads();
  vi.mocked(brandApi.appearances).mockResolvedValue(ResultExtensions.ok(appearances));
  const { wrapper, brand } = await mountInBrand(AppearancesPage);
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, brand };
}
/** What the next read of the list answers. */
const nowListed = (...rows: BrandAppearance[]) =>
  vi.mocked(brandApi.appearances).mockResolvedValue(ResultExtensions.ok(rows));
const name = (wrapper: VueWrapper) => fieldInput(wrapper, 'Name').element.value;
const rename = (wrapper: VueWrapper, text: string) => fieldInput(wrapper, 'Name').setValue(text);
const save = () => vi.spyOn(brandApi, 'saveAppearance');

/** Fills a new event that is complete enough to save. */
async function fillNewEvent(wrapper: VueWrapper) {
  await press('New event');
  await rename(wrapper, 'Spring week');
  wrapper.findAllComponents({ name: 'ColorInput' })[0]!.vm.$emit('update:modelValue', '#1f7a4d');
  const fields = wrapper.findAllComponents({ name: 'DateTimeInput' });
  for (const [index, value] of ['2099-04-01T00:00', '2099-04-04T00:00'].entries())
    fields[index]!.vm.$emit('update:modelValue', Temporal.PlainDateTime.from(value));
  await nextTick();
}

describe('Appearance requests', () => {
  const calls: [string, unknown][] = [];
  const api = createBrandApi(
    createApiClient({
      envelope: wodEnvelope,
      retry: false,
      fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
        calls.push([String(input), JSON.parse(String(init?.body))]);
        return Promise.resolve(Response.json({ data: {} }));
      }) as typeof globalThis.fetch,
    }),
  );

  it('names the revision a cancel started from', async () => {
    await api.cancelAppearance('navruz', 3);
    expect(calls.at(-1)).toEqual(['/api/brand/appearances/navruz/cancel', { expectedRevision: 3 }]);
  });

  it('names the revision an edit started from', async () => {
    const { wrapper } = await open();
    const saved = save().mockResolvedValue(ResultExtensions.ok(scheduledEvent()));
    await press('Edit');
    await press('Save');
    await settleBrandReads();
    expect(saved.mock.calls[0]?.[0]).toMatchObject({ id: 'navruz', expectedRevision: 3 });
    expect(wrapper.find('input[name="name"]').exists()).toBe(false);
  });

  it('names no revision for a new event, and the listed one for a cancel', async () => {
    const { wrapper } = await open();
    const saved = save().mockResolvedValue(ResultExtensions.ok(scheduledEvent()));
    await fillNewEvent(wrapper);
    await press('Save');
    await settleBrandReads();
    expect(saved.mock.calls[0]?.[0]).not.toHaveProperty('expectedRevision');
    const cancel = vi.spyOn(brandApi, 'cancelAppearance').mockResolvedValue(ResultExtensions.ok(scheduledEvent()));
    await press('Cancel');
    await press('Cancel event');
    await settleBrandReads();
    expect(cancel).toHaveBeenCalledExactlyOnceWith('navruz', 3);
  });
});

describe('A refused appearance', () => {
  const Overlap = 'Overlaps “Ramadan”. Change the dates or cancel it first.';
  const Stale = 'The appearance was saved elsewhere (now revision 4). Reload before saving.';

  it('says why it overlaps, reads the list again and keeps the typed event', async () => {
    const { wrapper, brand } = await open();
    save().mockResolvedValue(refusal(409, Overlap));
    await fillNewEvent(wrapper);
    nowListed(
      scheduledEvent(),
      scheduledEvent({
        id: 'ramadan',
        name: 'Ramadan',
        startsAt: '2099-04-01T19:00:00Z',
        endsAt: '2099-04-04T19:00:00Z',
      }),
    );
    await press('Save');
    await settleBrandReads();
    expect(brand.error.value).toBe(Overlap);
    expect(brandApi.appearances).toHaveBeenCalledTimes(2);
    expect(name(wrapper)).toBe('Spring week');
    // The form check names the event from the list read after the refusal, with its dates.
    expect(wrapper.text()).toContain('Overlaps “Ramadan” (02 Apr 2099');
    expect(findButton('Save')!.disabled).toBe(true);
  });

  /** A renamed event whose save is refused, after another person saved revision 4. */
  async function conflict(theirs: Partial<BrandAppearance> = {}) {
    const { wrapper, brand } = await open();
    const saved = save()
      .mockResolvedValue(ResultExtensions.ok(scheduledEvent({ revision: 5 })))
      .mockResolvedValueOnce(refusal(409, Stale));
    await press('Edit');
    await rename(wrapper, 'Navruz week');
    nowListed(
      scheduledEvent({ revision: 4, name: 'Their Navruz', updatedBy: { subject: 's', name: 'Dilnoza' }, ...theirs }),
    );
    await press('Save');
    await settleBrandReads();
    return { wrapper, brand, saved };
  }

  it('offers both versions, and saves mine over the one read after the refusal', async () => {
    const { wrapper, brand, saved } = await conflict();
    expect(brand.error.value).toBe(Stale);
    expect(wrapper.text()).toContain('Dilnoza saved a newer version of this event');
    expect(name(wrapper)).toBe('Navruz week');
    expect(findButton('Save')!.disabled).toBe(true);
    await press('Save mine over it');
    await settleBrandReads();
    expect(saved).toHaveBeenCalledTimes(2);
    expect(saved.mock.calls[1]?.[0]).toMatchObject({ expectedRevision: 4, name: 'Navruz week' });
    expect(wrapper.find('input[name="name"]').exists()).toBe(false);
  });

  it('loads the saved version in place of my edits', async () => {
    const { wrapper, saved } = await conflict();
    await press('Load the saved version');
    expect(name(wrapper)).toBe('Their Navruz');
    expect(findButton('Load the saved version')).toBeUndefined();
    await press('Save');
    await settleBrandReads();
    expect(saved.mock.calls[1]?.[0]).toMatchObject({ expectedRevision: 4, name: 'Their Navruz' });
  });

  it('keeps the edits of an event someone cancelled, to save as a new one', async () => {
    const { wrapper, saved } = await conflict({ status: 'cancelled' });
    expect(wrapper.text()).toContain('Dilnoza cancelled this event');
    expect(findButton('Save')!.disabled).toBe(true);
    await press('Keep as a new event');
    await press('Save');
    await settleBrandReads();
    expect(saved.mock.calls[1]?.[0]).toMatchObject({ id: null, name: 'Navruz week' });
    expect(saved.mock.calls[1]?.[0]).not.toHaveProperty('expectedRevision');
  });

  it('says an unknown event is gone and reads the list again', async () => {
    const { wrapper, brand } = await open();
    save().mockResolvedValue(refusal(404, 'Appearance was not found.'));
    await press('Edit');
    await rename(wrapper, 'Navruz week');
    nowListed();
    await press('Save');
    await settleBrandReads();
    expect(brand.error.value).toBe('Appearance was not found.');
    expect(name(wrapper)).toBe('Navruz week');
    expect(findButton('Keep as a new event')).toBeDefined();
  });

  it('says why a cancel was refused and reads the list again', async () => {
    const { brand } = await open();
    vi.spyOn(brandApi, 'cancelAppearance').mockResolvedValue(refusal(409, Stale));
    await press('Cancel');
    await press('Cancel event');
    await settleBrandReads();
    expect(brand.error.value).toBe(Stale);
    expect(brandApi.appearances).toHaveBeenCalledTimes(2);
  });
});

describe('An open appearance form', () => {
  it('follows a newer saved version while nothing in it is typed', async () => {
    const { wrapper, brand } = await open();
    await press('Edit');
    nowListed(scheduledEvent({ revision: 4, name: 'Their Navruz' }));
    await brand.refresh();
    await flushPromises();
    expect(name(wrapper)).toBe('Their Navruz');
    expect(findButton('Save mine over it')).toBeUndefined();
  });

  it('keeps what is typed while a save runs, and saves it from the new revision', async () => {
    const { wrapper } = await open();
    let answer!: () => void;
    const saved = save()
      .mockResolvedValue(ResultExtensions.ok(scheduledEvent({ revision: 5 })))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answer = () => resolve(ResultExtensions.ok(scheduledEvent({ revision: 4 })));
        }),
      );
    await press('Edit');
    await rename(wrapper, 'Submitted name');
    await press('Save');
    await rename(wrapper, 'Later name');
    nowListed(scheduledEvent({ revision: 4, name: 'Submitted name' }));
    answer();
    await settleBrandReads();
    expect(name(wrapper)).toBe('Later name');
    expect(findButton('Save mine over it')).toBeUndefined();
    await press('Save');
    await settleBrandReads();
    expect(saved.mock.calls[1]?.[0]).toMatchObject({ expectedRevision: 4, name: 'Later name' });
  });
});
