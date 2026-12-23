import { nextTick, ref, shallowRef } from 'vue';
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { Organization } from '@/domain/common/models/Workspace';
import OrganizationPage from '@/presentation/access/pages/OrganizationPage.vue';

const ocharo: Organization = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ocharo',
  slug: 'ocharo',
  role: 'owner',
};
const atelier: Organization = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Atelier',
  slug: 'atelier',
  role: 'editor',
};

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  window.history.replaceState(null, '', '/');
});

function open(organizations: Organization[] | undefined, catalogueEntry = false) {
  const navigate = vi.fn();
  const list = shallowRef(organizations);
  wrapper = mount(OrganizationPage, {
    props: {
      access: { busy: ref(false), navigate } as unknown as AccessControls,
      workspace: { organizations: list } as unknown as WorkspaceControls,
      catalogueEntry,
    },
    global: { stubs: { RouterLink: RouterLinkStub } },
  });
  return { navigate, list };
}

describe('the organization chooser', () => {
  it.each([
    [false, `/organizations/${ocharo.id}`],
    [true, `/organizations/${ocharo.id}/catalogue`],
  ])('opens the only organization without asking (catalogue entry: %s)', (catalogueEntry, path) => {
    const entries = window.history.length;

    const { navigate } = open([ocharo], catalogueEntry);

    expect(navigate).toHaveBeenCalledExactlyOnceWith(path);
    // The chooser left history, so Back does not land on it and forward again.
    expect(window.location.pathname).toBe(path);
    expect(window.history.length).toBe(entries);
  });

  it('opens it once the organizations arrive', async () => {
    const { navigate, list } = open(undefined);
    expect(navigate).not.toHaveBeenCalled();

    list.value = [ocharo];
    await nextTick();

    expect(navigate).toHaveBeenCalledExactlyOnceWith(`/organizations/${ocharo.id}`);
  });

  it('offers a link per organization when there are several', () => {
    const { navigate } = open([ocharo, atelier]);

    expect(navigate).not.toHaveBeenCalled();
    expect(wrapper!.findAllComponents(RouterLinkStub).map((link) => link.props('to'))).toEqual([
      `/organizations/${ocharo.id}`,
      `/organizations/${atelier.id}`,
    ]);
  });

  it('says how to get an organization when there is none', () => {
    const { navigate } = open([]);

    expect(navigate).not.toHaveBeenCalled();
    expect(wrapper!.text()).toContain('Your account has no organization yet.');
  });
});
