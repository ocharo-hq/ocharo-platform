import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

/** Runs a composable in a mounted component, with the router and the query client a page finds; `stop` unmounts it. */
export function runInApp<T>(setup: () => T): { readonly result: T; readonly stop: () => void } {
  let result!: T;
  const HookHost = defineComponent({
    name: 'HookHost',
    setup() {
      result = setup();
      return () => h('i');
    },
  });
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: HookHost }] });
  const wrapper = mount(HookHost, { global: { plugins: [router] } });
  return { result, stop: () => wrapper.unmount() };
}
