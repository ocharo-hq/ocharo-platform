import { defineComponent, h } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { useAccess, type AccessControls } from '@/application/common/hooks/UseAccess';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { createCardTemplate } from '@/domain/design/Templates';

import { designId, editorAddress, openDesignDesk, savedDesign } from './helpers/DesignDesk';
import { openDesk, Operator, Org, type DeskAnswer } from './helpers/DeskShell';
import { fieldControl, fieldValue } from './helpers/Fields';

const Other = '22222222-2222-4222-8222-222222222222';
const DraftId = '33333333-3333-4333-8333-333333333333';
const Typed = 'Typed and never saved';
const person = (sub: string, organizationId: string) => ({
  isAuthenticated: true,
  person: { sub, name: 'Operator', email: 'operator@example.test' },
  organization: { id: organizationId, role: 'owner' },
  permissions: ['desk:edit', 'desk:approve'],
  csrfToken: 'token',
  expiresAt: '2027-11-07T00:00:00Z',
});
const draft = {
  id: DraftId,
  brandId: 'brand',
  title: 'Autumn',
  revision: 3,
  status: 'draft',
  updatedAtUtc: '2026-09-26T00:00:00Z',
  caption: 'The saved caption',
  language: 'en',
  destination: 'Telegram',
  sourceNotes: '',
  media: [],
};
/** What the BFF says about the session from the next recheck on. */
let current = person('session', Org);
const answers =
  (organizationId: string): DeskAnswer =>
  ({ path }) => {
    const organization = `/api/organizations/${organizationId}`;
    if (path === '/api/organizations')
      return Response.json({ data: [{ id: organizationId, name: 'Ocharo', slug: 'ocharo', role: 'owner' }] });
    if (path === '/api/identity/session') return Response.json({ data: current });
    if (path === `${organization}/brands`)
      return Response.json({ data: [{ id: 'brand', organizationId, name: 'Ocharo', timeZone: 'UTC' }] });
    if (path === `${organization}/drafts/${DraftId}`) return Response.json({ data: draft });
    return undefined;
  };

let desk: Awaited<ReturnType<typeof openDesk>>;
const openDraft = async (organizationId: string, sub = Operator) => {
  desk = await openDesk(`/organizations/${organizationId}/drafts/${DraftId}`, answers(organizationId), sub);
  await flushPromises();
};
const button = (label: string) => desk.wrapper.findAll('button').find((item) => item.text() === label);
async function focusWindow(): Promise<void> {
  window.dispatchEvent(new Event('focus'));
  await flushPromises();
}
/** Types into the draft, then finds the same person in another organization, as this tab's reload does. */
async function leaveTyped(): Promise<void> {
  await openDraft(Org);
  await fieldControl(desk.wrapper, 'Caption').setValue(Typed);
  current = person('session', Other);
  await focusWindow();
  expect(desk.access.invalidated.value).toBe(true);
  closeForReload();
}
/** Closes the page as a reload does: its history entry stays. */
function closeForReload(): void {
  const { state } = window.history;
  desk.close();
  window.history.replaceState(state, '');
}

beforeEach(() => {
  sessionStorage.clear();
  current = person('session', Org);
});
afterEach(() => {
  desk?.close();
  vi.unstubAllGlobals();
});

describe('text typed when the organization changes in another window', () => {
  it('is offered again in its own organization, and only there', async () => {
    await leaveTyped();

    await openDraft(Other);
    expect(desk.wrapper.html()).not.toContain(Typed);
    expect(button('Restore the text')).toBeUndefined();
    expect(desk.requests.every(({ method }) => method === 'GET')).toBe(true);
    desk.close();

    await openDraft(Org);
    expect(fieldValue(desk.wrapper, 'Caption')).toBe('The saved caption');
    await button('Restore the text')!.trigger('click');
    expect(fieldValue(desk.wrapper, 'Caption')).toBe(Typed);
    expect(desk.access.dirty.value).toBe(true);
    expect(button('Restore the text')).toBeUndefined();
    await desk.wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(Object.values({ ...sessionStorage }).join()).not.toContain(Typed);
  });

  it('is dropped for good once the operator says so', async () => {
    await leaveTyped();
    await openDraft(Org);
    await button('Discard the text')!.trigger('click');
    expect(fieldValue(desk.wrapper, 'Caption')).toBe('The saved caption');
    desk.close();
    await openDraft(Org);
    expect(button('Restore the text')).toBeUndefined();
  });

  it('is never offered to another person who signed in', async () => {
    await openDraft(Org);
    await fieldControl(desk.wrapper, 'Caption').setValue(Typed);
    current = person('somebody-else', Other);
    await focusWindow();
    expect(desk.access.invalidated.value).toBe(true);
    closeForReload();

    await openDraft(Org, 'somebody-else');
    expect(desk.wrapper.html()).not.toContain(Typed);
    expect(button('Restore the text')).toBeUndefined();
  });
});

describe('the reloaded page', () => {
  let access: AccessControls;
  let page: VueWrapper;
  const open = () => {
    page = mount(
      defineComponent({
        setup() {
          access = useAccess({ assign: vi.fn(), reload: vi.fn() });
          return () => h('div');
        },
      }),
    );
  };
  const resolve = () => access.strategy.resolveUser({ signal: new AbortController().signal } as never);
  afterEach(() => page.unmount());

  it('says once that the text was kept, and says it only to the same person', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await leaveTyped();
    current = person(Operator, Other);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ data: current }))),
    );
    open();
    await resolve();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('offered again when its organization is open') }),
    );
    notify.mockClear();
    await resolve();
    expect(notify).not.toHaveBeenCalled();
    page.unmount();

    await leaveTyped();
    current = person('somebody-else', Other);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ data: current }))),
    );
    notify.mockClear();
    open();
    await resolve();
    expect(notify).not.toHaveBeenCalled();
  });

  /** Signs the same person in after the reload and answers what the page says. */
  async function said(): Promise<string[]> {
    current = person(Operator, Other);
    const notify = vi.spyOn(feedbackBus, 'notify');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ data: current }))),
    );
    open();
    await resolve();
    return notify.mock.calls.map(([toast]) => String(toast.title));
  }

  it('says that the text is lost, even where the browser refuses to store anything', async () => {
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Refused', 'QuotaExceededError');
    });
    await leaveTyped();
    expect(refused).toHaveBeenCalled();
    expect(await said()).toEqual(['Unsaved changes lost']);
    refused.mockRestore();
  });

  /** Renames the open design and finds the operator in another organization, as this tab's reload does. */
  async function leaveRenamed(name: string): Promise<void> {
    await desk.wrapper.get('input[aria-label="Design name"]').setValue(name);
    current = person('session', Other);
    await focusWindow();
    expect(desk.access.invalidated.value).toBe(true);
    closeForReload();
  }
  const openCard = async () => {
    current = person('session', Org);
    desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
      designs: [savedDesign(1, createCardTemplate('labelled', 'en'), 'Card')],
      answer: answers(Org),
    });
  };
  const stored = () => Object.values({ ...sessionStorage }).join();

  it.each([true, false])('says that a design is kept, with tab recovery %s', async (isRecovering) => {
    await openCard();
    if (isRecovering) await button('Enable tab recovery')!.trigger('click');
    await leaveRenamed('Never saved');
    expect(await said()).toEqual(['Unsaved text kept']);
    expect(stored()).toContain('Never saved');
  });

  it('says that a design is kept beside an earlier copy that still waits', async () => {
    await openCard();
    await leaveRenamed('The earlier copy');
    await openCard();
    await leaveRenamed('Never saved');
    expect(await said()).toEqual(['Unsaved text kept']);
    expect(stored()).toContain('The earlier copy');
    expect(stored()).toContain('Never saved');
  });
});

describe('a save held while another person turns out to be signed in', () => {
  /** Whether the browser would ask before leaving. */
  const asksToLeave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('never stops the reload, which a "Stay" would leave half done', async () => {
    let answer!: (response: Response) => void;
    await openDraft(Org);
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ),
    );
    window.dispatchEvent(new Event('focus'));
    const send = vi.fn(() => new Promise<never>(() => {}));
    void desk.access.write(send);
    await flushPromises();
    expect(send).not.toHaveBeenCalled();
    expect(asksToLeave()).toBe(true);

    answer(Response.json({ data: person('somebody-else', Org) }));
    await flushPromises();
    expect(desk.access.invalidated.value).toBe(true);
    expect(desk.access.pendingWrites.value).toBe(1);
    expect(asksToLeave()).toBe(false);
  });

  it('still asks while a save of the known person runs', async () => {
    await openDraft(Org);
    let finish!: () => void;
    const saving = desk.access.write<void>(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(ResultExtensions.ok(undefined));
        }),
    );
    expect(asksToLeave()).toBe(true);
    finish();
    await saving;
    expect(asksToLeave()).toBe(false);
  });
});
