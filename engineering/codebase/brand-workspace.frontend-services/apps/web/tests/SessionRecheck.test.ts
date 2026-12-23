import { defineComponent, h, ref, type Component } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@wod-sdk-beta/fe/auth';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { useAccess, type AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { SourcingUploads } from '@/application/sourcing/hooks/UseSourcingUploads';
import SessionGate from '@/presentation/access/SessionGate.vue';
import MediaPage from '@/presentation/media/pages/MediaPage.vue';
import SourcingUploader from '@/presentation/sourcing/media/SourcingUploader.vue';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
/** The BFF's answer for a signed-in operator; the overrides name what changed since. */
const signedIn = (overrides: { sub?: string; organizationId?: string; csrfToken?: string } = {}) =>
  Response.json({
    data: {
      isAuthenticated: true,
      person: { sub: overrides.sub ?? 'operator', name: 'Operator', email: 'operator@example.test', phoneNumber: null },
      organization: { id: overrides.organizationId ?? ORG, role: 'owner' },
      permissions: ['desk:edit'],
      csrfToken: overrides.csrfToken ?? 'token',
      expiresAt: '2027-01-07T00:00:00Z',
    },
  });
const signedOut = () => Response.json({ data: { isAuthenticated: false } });
const navigation = { assign: vi.fn(), reload: vi.fn() };
let access: AccessControls;
let wrapper: VueWrapper;
/** Answers `GET /api/identity/session`; each test replaces it to hold or change the next answer. */
let respond: (signal: AbortSignal | null | undefined) => Promise<Response>;

/** Stands for a page: a caption field and an action that follow the shared busy state, as every Desk page does. */
const EditorPage = defineComponent({
  setup() {
    const caption = ref('');
    return () =>
      h('form', [
        h('input', {
          'data-caption': '',
          value: caption.value,
          disabled: access.busy.value,
          onInput: (event: Event) => {
            caption.value = (event.target as HTMLInputElement).value;
          },
        }),
        h(
          'button',
          {
            type: 'button',
            disabled: access.busy.value,
            onClick: () => access.navigate(`/organizations/${ORG}/media`),
          },
          'Media',
        ),
      ]);
  },
});

/** Mounts a page behind the real provider and gate, with the first session answer settled. */
async function open(page: () => ReturnType<typeof h> = () => h(EditorPage)): Promise<void> {
  wrapper = mount(
    defineComponent({
      setup() {
        access = useAccess(navigation);
        // The generic SFC's props cannot be inferred through `h`; AppRoot passes the same two props in its template.
        return () =>
          h(AuthProvider as unknown as Component, { strategy: access.strategy, bridge: access.bridge }, () =>
            h(SessionGate, { access }, { default: page }),
          );
      },
    }),
    { attachTo: document.body },
  );
  await flushPromises();
}
/** Holds every following session answer until the test settles it. */
function holdSession() {
  let resolve!: (response: Response) => void;
  let reject!: (reason: unknown) => void;
  respond = (signal) =>
    new Promise((answer, fail) => {
      resolve = answer;
      reject = fail;
      signal?.addEventListener('abort', () => fail(signal.reason));
    });
  return { answer: (response: Response) => resolve(response), fail: () => reject(new TypeError('offline')) };
}
async function focusWindow(): Promise<void> {
  window.dispatchEvent(new Event('focus'));
  await flushPromises();
}
async function pick(name: string): Promise<void> {
  const input = wrapper.get('input[type=file]');
  Object.defineProperty(input.element, 'files', {
    configurable: true,
    value: [new File(['image'], name, { type: 'image/png' })],
  });
  await input.trigger('change');
}

beforeEach(() => {
  vi.clearAllMocks();
  respond = () => Promise.resolve(signedIn());
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input instanceof Request ? input.url : input), 'https://localhost').pathname;
      return path === '/api/identity/session' ? respond(init?.signal) : Promise.resolve(Response.json({ data: null }));
    }),
  );
});
afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('background session recheck', () => {
  it('shows the skeleton only while nothing is known about the session', async () => {
    const session = holdSession();
    await open();
    expect(access.checking.value).toBe(true);
    expect(wrapper.find('[aria-busy=true]').exists()).toBe(true);
    expect(wrapper.find('[data-caption]').exists()).toBe(false);

    session.answer(signedIn());
    await flushPromises();
    expect(access.checking.value).toBe(false);
    expect(wrapper.find('[data-caption]').exists()).toBe(true);
  });

  it('keeps the page visible, enabled and focused with its edit while the window regains focus', async () => {
    await open();
    const caption = wrapper.get<HTMLInputElement>('[data-caption]');
    caption.element.focus();
    const session = holdSession();
    await focusWindow();

    expect(access.rechecking.value).toBe(true);
    expect(access.busy.value).toBe(false);
    expect(caption.isVisible()).toBe(true);
    expect(caption.element.disabled).toBe(false);
    await caption.setValue('Silk ikat, spring');
    expect(document.activeElement).toBe(caption.element);

    session.answer(signedIn());
    await flushPromises();
    expect(access.rechecking.value).toBe(false);
    expect(wrapper.get<HTMLInputElement>('[data-caption]').element).toBe(caption.element);
    expect(caption.element.value).toBe('Silk ikat, spring');
    expect(navigation.reload).not.toHaveBeenCalled();
  });

  it('carries out a click that brings the window back', async () => {
    await open();
    holdSession();
    await focusWindow();
    await wrapper.get('button').trigger('click');
    expect(navigation.assign).toHaveBeenCalledWith(`/organizations/${ORG}/media`);
  });

  it('keeps a photo picked while the session is rechecked', async () => {
    const workspace = { media: ref([]), canEdit: ref(true), uploadMedia: vi.fn() } as unknown as WorkspaceControls;
    await open(() => h(MediaPage, { access, workspace }));
    holdSession();
    await focusWindow();
    await pick('photo.png');
    expect(wrapper.text()).toContain('photo.png');
  });

  it('queues a supplier file picked while the session is rechecked', async () => {
    const enqueue = vi.fn();
    const uploads = { items: [], running: ref(false), enqueue, clearFinished: vi.fn() } as unknown as SourcingUploads;
    await open(() => h(SourcingUploader, { access, uploads, supplierId: null }));
    holdSession();
    await focusWindow();
    await pick('lookbook.png');
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it('holds a write until the recheck confirms the same session', async () => {
    await open();
    const session = holdSession();
    await focusWindow();
    const operation = vi.fn(() => Promise.resolve(ResultExtensions.ok(access.session.value?.csrfToken)));
    const pending = access.write(operation);
    await flushPromises();
    expect(operation).not.toHaveBeenCalled();
    expect(access.busy.value).toBe(true);

    session.answer(signedIn({ csrfToken: 'fresh-token' }));
    expect(await pending).toEqual(ResultExtensions.ok('fresh-token'));
    expect(access.busy.value).toBe(false);
  });

  it('cancels a held write when the recheck finds another person signed in', async () => {
    await open();
    const session = holdSession();
    await focusWindow();
    let aborted = false;
    const pending = access.write((signal) => {
      aborted = signal.aborted;
      return Promise.resolve(ResultExtensions.ok(undefined));
    });
    session.answer(signedIn({ sub: 'someone-else' }));
    await pending;
    expect(aborted).toBe(true);
    expect(navigation.reload).toHaveBeenCalledOnce();
  });

  it.each([
    ['signed-out', signedOut],
    ['changed-organization', () => signedIn({ organizationId: OTHER })],
  ])('replaces the page on a %s answer', async (_name, answer) => {
    await open();
    const session = holdSession();
    await focusWindow();
    session.answer(answer());
    await flushPromises();
    expect(access.invalidated.value).toBe(true);
    expect(wrapper.find('[data-caption]').exists()).toBe(false);
    expect(navigation.reload).toHaveBeenCalledOnce();
  });
});

describe('unavailable session recheck', () => {
  it('keeps the last good session, says so once per outage and never locks the page', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await open();
    const caption = wrapper.get<HTMLInputElement>('[data-caption]');
    respond = () => Promise.reject(new TypeError('offline'));
    await focusWindow();
    await focusWindow();

    expect(access.sessionStale.value).toBe(true);
    expect(access.sessionError.value).toBeNull();
    expect(access.session.value?.user?.id).toBe('operator');
    expect(access.busy.value).toBe(false);
    expect(caption.isVisible()).toBe(true);
    expect(caption.element.disabled).toBe(false);
    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'warning', title: 'Session check unavailable' }),
    );
    const write = vi.fn(() => Promise.resolve(ResultExtensions.ok(undefined)));
    await access.write(write);
    expect(write).toHaveBeenCalledOnce();
  });

  it('takes the notice back once the session answers again', async () => {
    const dismiss = vi.spyOn(feedbackBus, 'dismiss');
    await open();
    respond = () => Promise.reject(new TypeError('offline'));
    await focusWindow();
    respond = () => Promise.resolve(signedIn());
    await focusWindow();
    expect(access.sessionStale.value).toBe(false);
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it('releases a held write when the recheck never answers', async () => {
    await open();
    const expiry = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(expiry.signal);
    holdSession();
    await focusWindow();
    const write = vi.fn(() => Promise.resolve(ResultExtensions.ok(undefined)));
    const pending = access.write(write);
    await flushPromises();
    expect(write).not.toHaveBeenCalled();
    expiry.abort(new DOMException('The recheck took too long.', 'TimeoutError'));
    await pending;
    expect(write).toHaveBeenCalledOnce();
    expect(access.sessionStale.value).toBe(true);
  });

  it('says nothing about a recheck while signed out', async () => {
    respond = () => Promise.resolve(signedOut());
    await open();
    const notify = vi.spyOn(feedbackBus, 'notify');
    respond = () => Promise.reject(new TypeError('offline'));
    await focusWindow();
    expect(notify).not.toHaveBeenCalled();
  });
});
