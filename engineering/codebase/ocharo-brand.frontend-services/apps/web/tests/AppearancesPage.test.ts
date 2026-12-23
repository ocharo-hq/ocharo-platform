import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { Temporal } from 'temporal-polyfill';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { BrandAppearance, LogoVersion } from '../src/domain/brand/BrandModels';
import { brandApi } from '../src/integration/brand';
import AppearancesPage from '../src/presentation/brand/AppearancesPage.vue';
import { mountInBrand, OwnerSession, type BrandHostOptions } from './helpers/BrandApp';
import { serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { fieldInput, findButton, press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** A scheduled event from 21 to 24 March 2027, Tashkent time. */
function event(over: Partial<BrandAppearance> = {}): BrandAppearance {
  return {
    id: 'navruz',
    revision: 3,
    name: 'Navruz',
    startsAt: '2027-03-20T19:00:00+00:00',
    endsAt: '2027-03-23T19:00:00+00:00',
    status: 'scheduled',
    overrides: {},
    accentHex: '#1f7a4d',
    ...over,
  };
}

const uploaded: LogoVersion = {
  id: 'v1',
  slot: 'on-light',
  sha256: 'hash-1',
  fileName: 'navruz.png',
  contentType: 'image/png',
  byteLength: 1,
  hasPreview: false,
  status: 'draft',
  uploadedAt: '2027-03-01T00:00:00Z',
};

async function open(appearances: BrandAppearance[] = [], options: BrandHostOptions = {}) {
  serveBrandReads();
  vi.mocked(brandApi.appearances).mockResolvedValue(ResultExtensions.ok(appearances));
  const { wrapper } = await mountInBrand(AppearancesPage, options);
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

const emit = async (wrapper: VueWrapper, component: string, value: unknown, index = 0) => {
  wrapper.findAllComponents({ name: component })[index]!.vm.$emit('update:modelValue', value);
  await nextTick();
};
const type = (wrapper: VueWrapper, label: string, text: string) => fieldInput(wrapper, label).setValue(text);
/** Sets the form's start (`0`) or end (`1`), as its date-time field does. */
const setTime = (wrapper: VueWrapper, index: 0 | 1, value: string) =>
  emit(wrapper, 'DateTimeInput', Temporal.PlainDateTime.from(value), index);
const isSaveBlocked = () => findButton('Save')!.disabled;

/** Picks a file in the form's upload input. */
async function chooseFile(wrapper: VueWrapper) {
  const input = wrapper.get('input[type="file"]');
  const file = new File(['x'], 'navruz.png', { type: 'image/png' });
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
  await input.trigger('change');
}

/** Holds the upload open until the returned function answers it. */
function holdUpload() {
  let answer!: () => void;
  vi.spyOn(brandApi, 'upload').mockReturnValue(
    new Promise((resolve) => {
      answer = () => resolve(ResultExtensions.ok(uploaded));
    }),
  );
  return () => answer();
}

/** The logo each override picker of the form holds, in slot order. */
const overrides = (wrapper: VueWrapper) =>
  wrapper
    .findAllComponents({ name: 'SelectPicker' })
    .slice(0, 6)
    .map((picker) => picker.props('modelValue'));

describe('Appearance upload', () => {
  it('lands on the slot it was started for after another slot is picked', async () => {
    const wrapper = await open();
    const answer = holdUpload();
    const save = vi.spyOn(brandApi, 'saveAppearance').mockResolvedValue(ResultExtensions.ok(event()));
    await press('New event');
    await type(wrapper, 'Name', 'Navruz');
    await chooseFile(wrapper);
    await emit(wrapper, 'SelectPicker', 'favicon', 6);
    answer();
    await settleBrandReads();
    await press('Save');
    await settleBrandReads();
    expect(save.mock.calls[0]?.[0].overrides).toEqual({ 'on-light': 'v1' });
  });

  it('leaves a form opened after the upload started as it is', async () => {
    const wrapper = await open();
    const answer = holdUpload();
    await press('New event');
    await chooseFile(wrapper);
    await press('New event');
    answer();
    await settleBrandReads();
    expect(overrides(wrapper)).toEqual(['', '', '', '', '', '']);
  });

  it('cannot be started while a command runs', async () => {
    const wrapper = await open();
    const answer = holdUpload();
    await press('New event');
    expect(findButton('File')!.disabled).toBe(false);
    await chooseFile(wrapper);
    const blocked = findButton('File')!.disabled;
    answer();
    await settleBrandReads();
    expect(blocked).toBe(true);
    expect(findButton('File')!.disabled).toBe(false);
  });

  it('cannot be started by a viewer, who opens no form', async () => {
    const wrapper = await open([event()], { identitySession: { ...OwnerSession, permissions: [] } });
    expect(findButton('New event')!.disabled).toBe(true);
    await press('Edit');
    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
  });
});

describe('Appearance checks', () => {
  it('blocks a range that overlaps a listed event and names it', async () => {
    const wrapper = await open([event()]);
    await press('New event');
    await type(wrapper, 'Name', 'Spring week');
    await emit(wrapper, 'ColorInput', '#1f7a4d');
    await setTime(wrapper, 0, '2027-03-23T00:00');
    await setTime(wrapper, 1, '2027-03-26T00:00');
    expect(wrapper.text()).toContain('Overlaps “Navruz”');
    expect(isSaveBlocked()).toBe(true);
    // An event may start the minute another one ends.
    await setTime(wrapper, 0, '2027-03-24T00:00');
    expect(wrapper.text()).not.toContain('Overlaps');
    expect(isSaveBlocked()).toBe(false);
  });

  it('counts neither the edited event itself nor a cancelled one as an overlap', async () => {
    const wrapper = await open([event(), event({ id: 'old', name: 'Old', status: 'cancelled' })]);
    await press('Edit');
    expect(wrapper.text()).not.toContain('Overlaps');
    expect(isSaveBlocked()).toBe(false);
  });

  it('names what keeps a new event from saving', async () => {
    const wrapper = await open();
    await press('New event');
    await type(wrapper, 'Name', 'Spring week');
    const blocked = (problem: string) => {
      expect(wrapper.text()).toContain(problem);
      expect(isSaveBlocked()).toBe(true);
    };
    blocked('Choose a logo override, an accent color or an event link.');
    await type(wrapper, 'Badge text', 'New collection');
    blocked('An event link needs both a badge text and an address.');
    await type(wrapper, 'Link (https://)', 'http://ocharo.example');
    blocked('The event link must be a full https:// address.');
    await type(wrapper, 'Link (https://)', 'https://ocharo.example');
    expect(isSaveBlocked()).toBe(false);
    await setTime(wrapper, 0, '2027-05-01T00:00');
    await setTime(wrapper, 1, '2027-05-01T00:00');
    blocked('The end must be after the start.');
    await setTime(wrapper, 1, '2027-08-01T00:01');
    blocked('Keep an event to 92 days or less.');
    await setTime(wrapper, 1, '2027-08-01T00:00');
    expect(isSaveBlocked()).toBe(false);
  });
});

describe('Appearance times', () => {
  it('are typed, saved and listed in Tashkent time whatever zone the browser is in', async () => {
    vi.stubEnv('TZ', 'Asia/Dubai');
    expect(new Date(2027, 0, 1).getTimezoneOffset()).toBe(-240);
    const wrapper = await open([event()]);
    const save = vi.spyOn(brandApi, 'saveAppearance').mockResolvedValue(ResultExtensions.ok(event()));
    expect(wrapper.text()).toContain('21 Mar 2027 · 00:00');
    await press('Edit');
    expect(wrapper.findAllComponents({ name: 'DateTimeInput' })[0]!.props('modelValue').toString()).toBe(
      '2027-03-21T00:00:00',
    );
    expect(wrapper.text()).toContain('Tashkent time (UTC+5)');
    await press('Save');
    await settleBrandReads();
    expect(save.mock.calls[0]?.[0]).toMatchObject({
      startsAt: '2027-03-20T19:00:00Z',
      endsAt: '2027-03-23T19:00:00Z',
    });
  });

  it('starts a new event at tomorrow’s midnight in Tashkent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 21:00 UTC is already the next day in Tashkent.
    vi.setSystemTime(new Date('2027-03-20T21:00:00Z'));
    const wrapper = await open();
    await press('New event');
    const value = (index: number) =>
      wrapper.findAllComponents({ name: 'DateTimeInput' })[index]!.props('modelValue').toString();
    expect([value(0), value(1)]).toEqual(['2027-03-22T00:00:00', '2027-03-25T00:00:00']);
  });
});

describe('Appearance list', () => {
  it('moves a badge on with the clock and offers nothing on an ended event', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2027-03-20T00:00:00Z'));
    const wrapper = await open([
      event({ id: 'soon', name: 'Soon', startsAt: '2027-03-20T00:00:30Z', endsAt: '2027-03-20T00:01:30Z' }),
      event({ id: 'past', name: 'Past', startsAt: '2027-03-01T00:00:00Z', endsAt: '2027-03-02T00:00:00Z' }),
    ]);
    const [soon, past] = wrapper.findAll('li');
    expect(soon!.text()).toContain('scheduled');
    expect(past!.text()).toContain('ended');
    expect(past!.findAll('button')).toHaveLength(0);
    vi.advanceTimersByTime(60_000);
    await nextTick();
    expect(soon!.text()).toContain('active');
    vi.advanceTimersByTime(60_000);
    await nextTick();
    expect(soon!.text()).toContain('ended');
    expect(soon!.findAll('button')).toHaveLength(0);
  });

  it('asks before it cancels an event', async () => {
    const wrapper = await open([event({ startsAt: '2099-03-20T19:00:00Z', endsAt: '2099-03-23T19:00:00Z' })]);
    const cancel = vi.spyOn(brandApi, 'cancelAppearance').mockResolvedValue(ResultExtensions.ok(event()));
    await press('Cancel');
    expect(document.body.textContent).toContain('Cancel “Navruz”?');
    expect(cancel).not.toHaveBeenCalled();
    await press('Keep event');
    expect(cancel).not.toHaveBeenCalled();
    await press('Cancel');
    await press('Cancel event');
    await settleBrandReads();
    expect(cancel).toHaveBeenCalledExactlyOnceWith('navruz', 3);
    expect(wrapper.find('li').exists()).toBe(true);
  });
});
