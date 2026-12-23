import { ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { DesignDocument } from '@/domain/common/models/EditorModels';
import { createCardTemplate } from '@/domain/design/Templates';
import DesignRevisionHistory from '@/presentation/design/core/DesignRevisionHistory.vue';

import { deskCache } from './helpers/DeskPlugins';

const revision = (number: number, savedBy: string) => ({
  revision: number,
  title: 'Card',
  archived: false,
  savedBy,
  savedAtUtc: '2026-09-30T10:00:00Z',
});

it('names you or another member as the author of a revision, never an account id', async () => {
  const document: DesignDocument = {
    id: 'card',
    organizationId: 'org',
    kind: 'business-card',
    title: 'Card',
    revision: 2,
    archived: false,
    createdAtUtc: '2026-09-29T10:00:00Z',
    updatedAtUtc: '2026-09-30T10:00:00Z',
    snapshot: createCardTemplate(),
  };
  const access = {
    api: {
      getDesignRevisions: vi
        .fn()
        .mockResolvedValue(ResultExtensions.ok([revision(2, 'account-me'), revision(1, 'account-other')])),
      getDesignRevision: vi.fn().mockResolvedValue(ResultExtensions.ok({ ...document, revision: 1 })),
    },
    busy: ref(false),
    invalidated: ref(false),
    session: ref({ sessionId: 'session', user: { id: 'account-me' } }),
  };
  const wrapper = mount(DesignRevisionHistory, {
    props: { access: access as unknown as AccessControls, organizationId: 'org', document, canEdit: true },
    global: { plugins: [deskCache()], stubs: { DesignPrintPreview: true } },
  });
  await wrapper.get('.history-toggle').trigger('click');
  await flushPromises();
  await flushPromises();
  const [mine, other] = wrapper.findAll('.revision-choice');
  expect(mine!.text()).toContain('Saved by you');
  expect(other!.text()).toContain('Saved by another member');
  await other!.trigger('click');
  await flushPromises();
  await flushPromises();
  expect(wrapper.get('.history-preview').text()).toContain('by another member');
  expect(wrapper.text()).not.toContain('account-');
  wrapper.unmount();
});
