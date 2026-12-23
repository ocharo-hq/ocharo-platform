import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { vi } from 'vitest';

import { useAccess, type AccessControls } from '@/application/common/hooks/UseAccess';
import LoginPage from '@/presentation/access/LoginPage.vue';

/** The page Desk shows after a reload, over what the BFF says about the session. */
export async function openReloadedPage(session: object) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json({ data: session }))),
  );
  const assign = vi.fn();
  let access!: AccessControls;
  const wrapper = mount(
    defineComponent({
      setup() {
        access = useAccess({ assign, reload: vi.fn() });
        return () => h(LoginPage, { access });
      },
    }),
  );
  await access.strategy.resolveUser({ signal: new AbortController().signal } as never);
  await flushPromises();
  const line = wrapper.find('[role="status"]');
  return { access, assign, line: line.exists() ? line.text() : '', close: () => wrapper.unmount() };
}
