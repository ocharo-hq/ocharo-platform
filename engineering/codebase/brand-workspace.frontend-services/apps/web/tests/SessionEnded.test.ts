import { defineComponent, h } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSyncChannel } from '@wod-sdk-beta/fe/foundation/channels';

import { useAccess, type AccessControls } from '@/application/common/hooks/UseAccess';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { createCardTemplate } from '@/domain/design/Templates';
import LoginPage from '@/presentation/access/LoginPage.vue';

import { savedDraft } from './helpers/Commerce';
import { designId, editorAddress, openDesignDesk, savedDesign } from './helpers/DesignDesk';
import { openDesk, Operator, Org, type DeskAnswer } from './helpers/DeskShell';
import { chooseDeskValue } from './helpers/DeskSelect';
import { fieldControl, fieldValue } from './helpers/Fields';

const DraftId = '33333333-3333-4333-8333-333333333333';
const Typed = 'Typed before the session ended';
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
const signedIn = (sub: string) => ({
  isAuthenticated: true,
  person: { sub, name: 'Operator', email: 'operator@example.test' },
  organization: { id: Org, role: 'owner' },
  permissions: ['desk:edit', 'desk:approve'],
  csrfToken: 'token',
  expiresAt: '2027-11-07T00:00:00Z',
});
const signedOut = { isAuthenticated: false };
/** What the BFF says about the session, and how it refuses a write, from now on. */
let current: object;
let refusal: Response | null;
const answer: DeskAnswer = ({ path, method }) => {
  const organization = `/api/organizations/${Org}`;
  if (path === '/api/identity/session') return Response.json({ data: current });
  if (method !== 'GET' && refusal) return refusal;
  if (path === `${organization}/brands`)
    return Response.json({
      data: ['brand', 'second'].map((id) => ({ id, organizationId: Org, name: id, timeZone: 'UTC' })),
    });
  if (path === `${organization}/drafts/${DraftId}`) return Response.json({ data: draft });
  if (path.endsWith('/commerce')) return Response.json({ data: { ...savedDraft(), brandId: path.split('/').at(-2) } });
  return undefined;
};

let desk: Awaited<ReturnType<typeof openDesk>>;
const button = (label: string) => desk.wrapper.findAll('button').find((item) => item.text() === label);
const stored = () => Object.values({ ...sessionStorage }).join();
async function openPage(path: string, person = Operator): Promise<void> {
  desk = await openDesk(`/organizations/${Org}/${path}`, answer, person);
  await flushPromises();
}
/** Closes the page as a reload does: its history entry stays. */
function closeForReload(): void {
  expect(desk.access.invalidated.value).toBe(true);
  const { state } = window.history;
  desk.close();
  window.history.replaceState(state, '');
}
async function typeCaption(): Promise<void> {
  await openPage(`drafts/${DraftId}`);
  await fieldControl(desk.wrapper, 'Caption').setValue(Typed);
}

/** Every way Desk learns that the session ended. */
const endings: Record<string, () => Promise<void>> = {
  'a save is refused': async () => {
    const { bridge, session } = desk.access;
    bridge.publishSession({ status: 'authenticated', user: session.value });
    refusal = Response.json({ code: 'authentication_required' }, { status: 401 });
    await desk.wrapper.get('form').trigger('submit');
  },
  'a save carries the token of an ended session': async () => {
    refusal = Response.json({ code: 'AntiforgeryValidationFailed' }, { status: 400 });
    await desk.wrapper.get('form').trigger('submit');
  },
  'the window is opened again': async () => {
    current = signedOut;
    window.dispatchEvent(new Event('focus'));
  },
  'another window signs out': async () => {
    const other = createSyncChannel<string>('brand-workspace.auth');
    other.post('changed');
    await vi.waitFor(() => expect(desk.access.invalidated.value).toBe(true));
    other.close();
  },
};

/** The reloaded page while nobody is signed in, or as `current` says. */
let access: AccessControls;
let page: VueWrapper | undefined;
const assign = vi.fn();
async function reload(): Promise<string> {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json({ data: current }))),
  );
  page = mount(
    defineComponent({
      setup() {
        access = useAccess({ assign, reload: vi.fn() });
        return () => h(LoginPage, { access });
      },
    }),
  );
  await access.strategy.resolveUser({ signal: new AbortController().signal } as never);
  await flushPromises();
  return page.find('[role="status"]').exists() ? page.get('[role="status"]').text() : '';
}

beforeEach(() => {
  sessionStorage.clear();
  current = signedIn('session');
  refusal = null;
});
afterEach(() => {
  desk?.close();
  page?.unmount();
  page = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('text typed when the session ends', () => {
  it.each(Object.entries(endings))('is offered back after signing in again when %s', async (_, end) => {
    await typeCaption();
    await end();
    await flushPromises();
    closeForReload();

    current = signedOut;
    refusal = null;
    expect(await reload()).toContain('Sign in again to get it back');
    page!.unmount();

    await openPage(`drafts/${DraftId}`);
    expect(fieldValue(desk.wrapper, 'Caption')).toBe('The saved caption');
    await button('Restore the text')!.trigger('click');
    expect(fieldValue(desk.wrapper, 'Caption')).toBe(Typed);
    expect(stored()).not.toContain(Typed);
  });

  it('is never shown to another person', async () => {
    await typeCaption();
    current = signedIn('somebody-else');
    window.dispatchEvent(new Event('focus'));
    await flushPromises();
    closeForReload();

    const notify = vi.spyOn(feedbackBus, 'notify');
    await reload();
    expect(notify).not.toHaveBeenCalled();
    expect(page!.find('[role="status"]').exists()).toBe(false);
    page!.unmount();

    await openPage(`drafts/${DraftId}`, 'somebody-else');
    expect(desk.wrapper.html()).not.toContain(Typed);
    expect(button('Restore the text')).toBeUndefined();
    desk.close();

    await openPage(`drafts/${DraftId}`);
    expect(button('Restore the text')).toBeDefined();
  });

  it('is said to be lost where the browser stores nothing', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Refused', 'QuotaExceededError');
    });
    await typeCaption();
    await endings['the window is opened again']!();
    await flushPromises();
    closeForReload();
    expect(await reload()).toContain('could not keep');
  });

  it('is said once: signing in takes the line away, and nothing unsaved brings none', async () => {
    await typeCaption();
    await endings['the window is opened again']!();
    await flushPromises();
    closeForReload();
    await reload();
    access.signIn();
    expect(assign).toHaveBeenCalledWith(expect.stringContaining('/api/identity/sign-in'));
    page!.unmount();
    expect(await reload()).toBe('');
    page!.unmount();
    page = undefined;

    current = signedIn('session');
    await openPage(`drafts/${DraftId}`);
    await endings['the window is opened again']!();
    await flushPromises();
    closeForReload();
    expect(await reload()).toBe('');
  });

  it('is found again when the same person already signed in elsewhere', async () => {
    await typeCaption();
    await endings['another window signs out']!();
    closeForReload();
    const notify = vi.spyOn(feedbackBus, 'notify');
    current = signedIn(Operator);
    await reload();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Unsaved text kept', description: expect.stringContaining('session ended') }),
    );
  });
});

describe('products edited when the session ends', () => {
  it('open on the brand they belong to and are offered back', async () => {
    await openPage('products');
    await chooseDeskValue(desk.wrapper, 'Brand', 'second');
    await button('Brand identity')!.trigger('click');
    await fieldControl(desk.wrapper, 'Brand name').setValue(Typed);
    expect(desk.access.dirty.value).toBe(true);
    await endings['the window is opened again']!();
    await flushPromises();
    closeForReload();

    current = signedIn('session');
    await openPage('products');
    await button('Restore the text')!.trigger('click');
    await button('Brand identity')!.trigger('click');
    expect(fieldValue(desk.wrapper, 'Brand name')).toBe(Typed);
  });
});

describe('a design edited when the session ends', () => {
  it.each([true, false])('is offered as a copy after signing in, with tab recovery %s', async (isRecovering) => {
    const design = savedDesign(1, createCardTemplate('labelled', 'en'), 'Card');
    const open = async () => {
      desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
        designs: [design],
        answer: (request) => (request.path === '/api/identity/session' ? answer(request) : undefined),
      });
    };
    await open();
    if (isRecovering) await button('Enable tab recovery')!.trigger('click');
    await desk.wrapper.get('input[aria-label="Design name"]').setValue(Typed);
    await endings['the window is opened again']!();
    await flushPromises();
    closeForReload();

    current = signedIn('session');
    await open();
    await button('Restore as new copy')!.trigger('click');
    await flushPromises();
    expect(desk.wrapper.get<HTMLInputElement>('input[aria-label="Design name"]').element.value).toContain(Typed);
    expect(desk.requests.every(({ method }) => method === 'GET')).toBe(true);
    // Recovery that was never switched on stays off; the copy waits until it is saved or discarded.
    expect(button('Enable tab recovery') === undefined).toBe(isRecovering);
  });
});
