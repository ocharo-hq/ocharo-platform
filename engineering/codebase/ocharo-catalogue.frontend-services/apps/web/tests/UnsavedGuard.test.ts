import { afterEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { useUnsavedGuard, type UnsavedGuardOptions } from '../src/application/common/UseUnsavedGuard';

enableAutoUnmount(afterEach);
afterEach(() => resolveConfirmation(false));

const Elsewhere = defineComponent({ name: 'ElsewherePage', render: () => h('p', 'Elsewhere') });

/** Mounts a page at `/edit`, reached through `before`, whose edits are dirty from the start, guarded with `options`. */
async function openEditor(options?: UnsavedGuardOptions, before: readonly string[] = []) {
  const dirty = ref(true);
  const Editor = defineComponent({
    name: 'EditorPage',
    setup() {
      useUnsavedGuard(() => dirty.value, options);
      return () => h('p', 'Editor');
    },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/edit', component: Editor },
      { path: '/elsewhere', component: Elsewhere },
      { path: '/allowed', component: Elsewhere },
    ],
  });
  for (const path of before) await router.push(path);
  await router.push('/edit');
  const wrapper = mount(RouterView, { global: { plugins: [router] } });
  await flushPromises();
  return { router, wrapper, dirty };
}

/** Sends the browser's own close or reload question and answers whether the page asked for it. */
function closesWithQuestion(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('the unsaved guard (CF-04)', () => {
  it('asks before a navigation drops the edits, and Cancel keeps the page', async () => {
    const { router, wrapper } = await openEditor();
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).toMatchObject({
      message: 'Discard unsaved changes?',
      confirmLabel: 'Discard changes',
    });
    expect(router.currentRoute.value.path).toBe('/edit');

    resolveConfirmation(false);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/edit');
    expect(wrapper.text()).toBe('Editor');

    // A cancelled question is asked again for the next navigation.
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
  });

  it('goes where the reader was headed once the question is accepted', async () => {
    const { router, wrapper } = await openEditor();
    await router.push('/elsewhere?from=menu');
    await flushPromises();
    resolveConfirmation(true);
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/elsewhere?from=menu'));
    await flushPromises();
    expect(wrapper.text()).toBe('Elsewhere');
    expect(closesWithQuestion()).toBe(false);
  });

  it('asks with the page’s own words', async () => {
    const { router } = await openEditor({
      message: 'Leave without saving catalogue changes? A recovery copy remains in this browser tab.',
      confirmLabel: 'Leave designer',
    });
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).toMatchObject({
      message: 'Leave without saving catalogue changes? A recovery copy remains in this browser tab.',
      confirmLabel: 'Leave designer',
    });
  });

  it('steps back when a held Back is accepted, and adds no entry of its own', async () => {
    const { router, wrapper } = await openEditor({}, ['/elsewhere?from=start']);
    const push = vi.spyOn(router.options.history, 'push');
    router.back();
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    expect(router.currentRoute.value.path).toBe('/edit');
    resolveConfirmation(false);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/edit');

    // A refused Back is asked again, and the accepted one leaves the way it was asked for.
    router.back();
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(true);
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/elsewhere?from=start'));
    await flushPromises();
    expect(wrapper.text()).toBe('Elsewhere');
    expect(push).not.toHaveBeenCalled();
    router.forward();
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/edit'));
  });

  it('never asks for a hash or a query on the same path, nor for a clean page', async () => {
    const { router, dirty } = await openEditor();
    await router.push('/edit#app-shell-main');
    await router.push('/edit?size=s#app-shell-main');
    await flushPromises();
    expect(confirmation.value).toBeNull();
    expect(router.currentRoute.value.fullPath).toBe('/edit?size=s#app-shell-main');
    // The pass ends with its navigation: the page still answers for its edits.
    expect(closesWithQuestion()).toBe(true);

    dirty.value = false;
    await flushPromises();
    expect(closesWithQuestion()).toBe(false);
    await router.push('/elsewhere');
    expect(confirmation.value).toBeNull();
    expect(router.currentRoute.value.path).toBe('/elsewhere');
  });

  it('lets through the navigations the page allows, and only those', async () => {
    const allow = vi.fn<NonNullable<UnsavedGuardOptions['allow']>>((to) => to.path === '/allowed');
    const { router } = await openEditor({ allow });
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(false);
    await flushPromises();
    await router.push('/allowed');
    expect(confirmation.value).toBeNull();
    expect(router.currentRoute.value.path).toBe('/allowed');
    expect(allow).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: '/allowed' }),
      expect.objectContaining({ path: '/edit' }),
    );
  });
});
