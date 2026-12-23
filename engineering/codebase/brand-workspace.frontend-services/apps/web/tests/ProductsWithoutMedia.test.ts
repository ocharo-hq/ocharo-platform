import { flushPromises } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';

import { productNamed, savedDraft } from './helpers/Commerce';
import { openDesk, Org } from './helpers/DeskShell';
import { fieldValue } from './helpers/Fields';

let desk: Awaited<ReturnType<typeof openDesk>>;
afterEach(() => {
  desk.close();
  vi.unstubAllGlobals();
});

it('opens Products when the media library cannot be read, and lets its image picker try again', async () => {
  let mediaWorks = false;
  const draft = savedDraft(3, (snapshot) => snapshot.products.push(productNamed('coat', 'Coat')));
  desk = await openDesk(`/organizations/${Org}/products`, ({ path }) => {
    if (path.endsWith('/media')) return mediaWorks ? undefined : Response.json({ status: 500 }, { status: 500 });
    if (path.endsWith('/brands'))
      return Response.json({ data: [{ id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' }] });
    if (path.endsWith('/commerce')) return Response.json({ data: draft });
    return undefined;
  });
  await vi.waitFor(() => expect(desk.wrapper.text()).toContain('Draft 3'));
  expect(desk.wrapper.text()).not.toContain('Workspace unavailable');
  expect(fieldValue(desk.wrapper, 'Product name')).toBe('Coat');
  expect(desk.wrapper.text()).toContain('Images from Media could not be loaded');

  mediaWorks = true;
  await desk.wrapper
    .findAll('button')
    .find((item) => item.text() === 'Try again')!
    .trigger('click');
  await flushPromises();
  expect(desk.wrapper.text()).not.toContain('Images from Media could not be loaded');
});
