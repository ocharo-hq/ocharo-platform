import { defineComponent, h, isReadonly, type Ref } from 'vue';
import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';

import { useAccess } from '@/application/common/hooks/UseAccess';
import { useBuildIdentity } from '@/application/common/hooks/UseBuildIdentity';
import { useCreativeImports } from '@/application/common/hooks/UseCreativeImports';
import { useOverviewView } from '@/application/common/hooks/UseOverviewView';
import { useWorkspace } from '@/application/common/hooks/UseWorkspace';
import { useSourcing } from '@/application/sourcing/hooks/UseSourcing';

import { deskCache } from './helpers/DeskPlugins';

it('lets no page write the state a composable owns', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  );
  const owned: Record<string, Ref<unknown>> = {};
  const host = mount(
    defineComponent({
      setup() {
        const access = useAccess({ assign: vi.fn(), reload: vi.fn() });
        const workspace = useWorkspace(access, {
          organizationId: '11111111-1111-4111-8111-111111111111',
          section: 'overview',
          draftId: null,
        });
        const imports = useCreativeImports(access, {
          ...workspace,
          organization: { value: { id: 'org' } },
        } as never);
        Object.assign(owned, {
          'access.sessionError': access.sessionError,
          'access.sessionStale': access.sessionStale,
          'access.pendingWrites': access.pendingWrites,
          'access.dirty': access.dirty,
          'workspace.refreshing': workspace.refreshing,
          'imports.importing': imports.importing,
          'imports.refusal': imports.refusal,
          'sourcing.refreshing': useSourcing(access, workspace).refreshing,
          'build.backendVersion': useBuildIdentity().backendVersion,
          'overview.view': useOverviewView(['map', 'list'], 'map').view,
        });
        return () => h('div');
      },
    }),
    { global: { plugins: [deskCache()] } },
  );
  expect(Object.keys(owned).filter((name) => !isReadonly(owned[name]))).toEqual([]);
  host.unmount();
  vi.unstubAllGlobals();
});
