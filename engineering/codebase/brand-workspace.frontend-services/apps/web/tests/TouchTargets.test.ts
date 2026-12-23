import { flushPromises } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';

import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';

import { openDesk, Org } from './helpers/DeskShell';

let desk: Awaited<ReturnType<typeof openDesk>>;
afterEach(() => {
  desk.close();
  vi.unstubAllGlobals();
});
const reach = ['relative', ...CoarseHitArea.After.split(' ')];

it('gives the Overview view buttons a 44 px touch area without a bigger look', async () => {
  desk = await openDesk(`/organizations/${Org}`);
  await flushPromises();
  const views = desk.wrapper.findAll('.overview-variations button');
  expect(views).toHaveLength(3);
  for (const view of views) expect(view.classes()).toEqual(expect.arrayContaining(reach));
});

it('gives the way back to all suppliers one too', async () => {
  desk = await openDesk(`/organizations/${Org}/sourcing/inbox`);
  await flushPromises();
  expect(desk.wrapper.get('.sourcing-back').classes()).toEqual(expect.arrayContaining(reach));
});
