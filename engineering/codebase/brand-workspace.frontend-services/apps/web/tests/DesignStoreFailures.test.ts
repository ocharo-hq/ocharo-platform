import { effectScope } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { useAccess } from '@/application/common/hooks/UseAccess';
import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { useDesignDocument } from '@/application/design/DocumentStore';
import { createCardTemplate } from '@/domain/design/Templates';

const organizationId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const unavailable = () => ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 503 })));
const scopes: ReturnType<typeof effectScope>[] = [];
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  vi.restoreAllMocks();
});

function setup() {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(() => {
    const access = useAccess({ assign: vi.fn(), reload: vi.fn() });
    const store = useDesignDocument(access, organizationId, 'business-card');
    return { access, store, notify: vi.spyOn(feedbackBus, 'notify') };
  })!;
}
const said = (notify: ReturnType<typeof setup>['notify']) => notify.mock.calls.map(([toast]) => toast.description);

describe('a repeated design failure', () => {
  it('is said again for the same refused save, edit and design', async () => {
    const { store, notify } = setup();
    await store.create(createCardTemplate(), ' ');
    await store.save();
    await store.save();
    expect(said(notify)).toEqual(['Give your design a name.', 'Give your design a name.']);

    notify.mockClear();
    const broken = createCardTemplate();
    broken.pages[0]!.elements[0]!.width = -1;
    store.replace(broken);
    store.replace(broken);
    expect(said(notify)).toEqual(['Invalid element in design file.', 'Invalid element in design file.']);

    notify.mockClear();
    const catalogue = { ...createCardTemplate(), kind: 'catalogue' as const };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const creating = store.create(catalogue, 'Other');
      resolveConfirmation(true);
      await expect(creating).resolves.toBe(false);
    }
    expect(said(notify)).toHaveLength(2);
  });

  it('keeps saying the save worked when the design could not be read back', async () => {
    const { access, store, notify } = setup();
    vi.spyOn(access.api, 'saveDesign').mockResolvedValue(
      ResultExtensions.ok({
        id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        organizationId,
        kind: 'business-card',
        title: 'Card',
        snapshot: createCardTemplate(),
        revision: 1,
        archived: false,
        createdAtUtc: '2026-09-27T00:00:00Z',
        updatedAtUtc: '2026-09-27T00:00:00Z',
      }),
    );
    vi.spyOn(access.api, 'getDesign').mockResolvedValue(unavailable());
    await store.create(createCardTemplate(), 'Card');
    await store.save();
    expect(store.error.value).toContain('Saved successfully');
    expect(said(notify).at(-1)).toContain('Saved successfully');
  });
});
