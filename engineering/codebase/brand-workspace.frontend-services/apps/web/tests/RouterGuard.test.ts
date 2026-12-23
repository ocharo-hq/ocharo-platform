import { defineComponent, h } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { useAccess, type AccessControls } from '@/application/common/hooks/UseAccess';

import { installDeskGuards } from '@/bootstrap/router/DeskGuards';

import { deskRouter } from './helpers/DeskRouter';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
let access: AccessControls;
let wrapper: VueWrapper | undefined;
let router: Awaited<ReturnType<typeof deskRouter>>;
const assign = vi.fn();

beforeEach(async () => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', `/organizations/${ORG}/brands`);
  router = await deskRouter();
  wrapper = mount(
    defineComponent({
      setup() {
        access = useAccess({ assign, reload: vi.fn(), router });
        installDeskGuards(router, access);
        return () => h('div');
      },
    }),
    { global: { plugins: [router] } },
  );
  access.session.value = {
    authenticated: true,
    user: { id: 'user', email: 'operator@example.test', displayName: 'Operator' },
    sessionId: 'session',
    csrfToken: 'token',
    organizationId: null,
    role: null,
    permissions: [],
  };
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('in-document navigation guard', () => {
  it('moves between sections of the same organization without replacing the document', async () => {
    await access.navigate(`/organizations/${ORG}/sourcing`);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/sourcing`);
    expect(assign).not.toHaveBeenCalled();
  });

  it('asks before leaving unsaved edits by back, forward or a link, and stays when declined', async () => {
    access.setDirty(true);
    const declined = router.push(`/organizations/${ORG}/media`);
    await flushPromises();
    resolveConfirmation(false);
    await declined;
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/brands`);
    expect(access.dirty.value).toBe(true);

    const accepted = router.push(`/organizations/${ORG}/media`);
    await flushPromises();
    resolveConfirmation(true);
    await accepted;
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/media`);
    expect(access.dirty.value).toBe(false);
  });

  it('holds the page while a write is pending and says so', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    let finish!: () => void;
    const pending = access.write<void>(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(ResultExtensions.ok(undefined));
        }),
    );
    await router.push(`/organizations/${ORG}/media`);
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/brands`);
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tone: 'info', title: 'Finishing your upload or save' }),
    );
    finish();
    await pending;
    await router.push(`/organizations/${ORG}/media`);
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/media`);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('moves while the session is rechecked in the background', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    window.dispatchEvent(new Event('focus'));
    expect(access.rechecking.value).toBe(true);
    await router.push(`/organizations/${ORG}/media`);
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/media`);
  });

  it('lets a move inside the same address through without asking, even beside a pending write', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    access.setDirty(true);
    let finish!: () => void;
    const pending = access.write<void>(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(ResultExtensions.ok(undefined));
        }),
    );
    await router.push(`/organizations/${ORG}/brands#app-shell-main`);
    expect(router.currentRoute.value.hash).toBe('#app-shell-main');
    expect(confirmation.value).toBeNull();
    expect(access.dirty.value).toBe(true);
    expect(notify).not.toHaveBeenCalled();
    finish();
    await pending;
  });

  it('still asks when the query changes along with the fragment', async () => {
    access.setDirty(true);
    const move = router.push(`/organizations/${ORG}/brands?view=all#app-shell-main`);
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(false);
    await move;
    expect(router.currentRoute.value.fullPath).toBe(`/organizations/${ORG}/brands`);
  });

  it('replaces the document to reach another organization, so no private state crosses it', async () => {
    await router.push(`/organizations/${OTHER}/brands`);
    expect(assign).toHaveBeenCalledWith(`/organizations/${OTHER}/brands`);
    expect(router.currentRoute.value.path).toBe(`/organizations/${ORG}/brands`);

    assign.mockClear();
    await access.navigate(`/organizations/${OTHER}`);
    expect(assign).toHaveBeenCalledWith(`/organizations/${OTHER}`);
  });

  it('keeps the organization-free diagnostics inside the document', async () => {
    await access.navigate('/system');
    expect(router.currentRoute.value.path).toBe('/system');
    expect(assign).not.toHaveBeenCalled();
  });
});
