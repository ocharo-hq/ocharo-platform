import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, type Component } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

/** An answered request that failed with `status` and the problem it sends. */
export const refusal = (status: number, problem: Record<string, unknown> | null = null) =>
  ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status }), problem));

/** A write sent over an older revision than the stored one. */
export const stale = () => refusal(409, { status: 409, reason: 'stale_revision' });

/** A promise the test settles when it chooses. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const Elsewhere = defineComponent({ name: 'ElsewherePage', render: () => h('p', 'Elsewhere') });

/** Replaces the popup select and dialog with plain markup. */
const Stubs = {
  CatalogueSelect: {
    props: ['modelValue', 'options', 'label'],
    emits: ['update:modelValue'],
    template:
      '<select :aria-label="label" :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select>',
  },
  Modal: { props: ['open'], template: '<div><slot /></div>' },
  ModalContent: { template: '<div><slot /></div>' },
  OverlayTitle: { template: '<h2><slot /></h2>' },
};

/** Mounts `component` as the page at `/sheet`, left the way the app leaves it; one in the document takes the focus. */
export async function openPage(component: Component, isInDocument = false) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/sheet', component },
      { path: '/elsewhere', component: Elsewhere },
      { path: '/products/:id', component: Elsewhere },
    ],
  });
  await router.push('/sheet');
  const wrapper: VueWrapper = mount(RouterView, {
    ...(isInDocument ? { attachTo: document.body } : {}),
    global: { plugins: [router], stubs: Stubs },
  });
  await flushPromises();
  return { wrapper, router };
}

/** The first button reading `text`. */
export function button(wrapper: VueWrapper, text: string) {
  const match = wrapper.findAll('button').find((candidate) => candidate.text().trim() === text);
  if (!match) throw new Error(`No button reads "${text}".`);
  return match;
}

/** Sends the browser's own close or reload question and answers whether the page asked for it. */
export function closesWithQuestion(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
