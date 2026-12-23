import { effectScope } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useAccess } from '@/application/common/hooks/UseAccess';
import { useDesignDocument } from '@/application/design/DocumentStore';
import { createDesignRecoveryStorage } from '@/integration/design/DesignRecoveryStorage';
import { createCardTemplate } from '@/domain/design/Templates';
import type { DesignDocument } from '@/domain/common/models/EditorModels';
const feedback = vi.hoisted(() => ({
  requestConfirmation: vi.fn(),
  notifyError: vi.fn(),
  useErrorToast: vi.fn(),
  resolveConfirmation: vi.fn(),
}));
vi.mock('@/application/common/hooks/UseFeedback', () => feedback);
const user = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  organization = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  document = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const identity = { userId: user, organizationId: organization, kind: 'business-card' as const };
const scopes: ReturnType<typeof effectScope>[] = [];
beforeEach(() => {
  sessionStorage.clear();
  feedback.requestConfirmation.mockResolvedValue(true);
});
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  vi.restoreAllMocks();
  sessionStorage.clear();
});
function setup() {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(() => {
    const access = useAccess({ assign: vi.fn(), reload: vi.fn() });
    access.session.value = {
      authenticated: true,
      user: { id: user, email: 'test@example.test', displayName: 'Test' },
      sessionId: 'session',
      csrfToken: 'must-not-persist',
      organizationId: null,
      role: null,
      permissions: [],
    };
    const store = useDesignDocument(access, organization, 'business-card');
    return { access, store, scope };
  })!;
}
const saved = (): DesignDocument => ({
  id: document,
  organizationId: organization,
  kind: 'business-card',
  title: 'Saved card',
  revision: 3,
  archived: false,
  createdAtUtc: '2026-09-30T00:00:00Z',
  updatedAtUtc: '2026-09-30T00:00:00Z',
  snapshot: createCardTemplate(),
});
describe('design recovery lifecycle', () => {
  it('captures an edit synchronously before session reload and restores only as a new unsaved copy', async () => {
    const first = setup();
    vi.spyOn(first.access.api, 'getDesign').mockResolvedValue(ResultExtensions.ok(saved()));
    expect(await first.store.load(document)).toBe(true);
    first.store.recovery.enable();
    const changed = createCardTemplate();
    changed.pages[0]!.background = '#abcdef';
    first.store.replace(changed);
    first.store.rename('Unsaved latest title');
    first.access.invalidated.value = true;
    first.scope.stop();
    const persisted = createDesignRecoveryStorage(identity).read();
    expect(persisted).toMatchObject([{ title: 'Unsaved latest title', source: { documentId: document, revision: 3 } }]);
    expect(JSON.stringify(persisted)).not.toContain('must-not-persist');
    const second = setup();
    const [version] = second.store.recovery.offered.value;
    expect(version?.title).toBe('Unsaved latest title');
    await second.store.recovery.restore(version!.token);
    expect(second.store.record.value).toBeNull();
    expect(second.store.dirty.value).toBe(true);
    expect(second.store.snapshot.value).toEqual(changed);
    const save = vi
      .spyOn(second.access.api, 'saveDesign')
      .mockResolvedValue(
        ResultExtensions.ok({ ...saved(), id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', snapshot: changed }),
      );
    vi.spyOn(second.access.api, 'getDesign').mockResolvedValue(
      ResultExtensions.ok({ ...saved(), id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', snapshot: changed }),
    );
    await second.store.save();
    expect(save.mock.calls[0]?.[1]).toBeNull();
    expect(save.mock.calls[0]?.[2].expectedRevision).toBeNull();
    expect(createDesignRecoveryStorage(identity).read()).toEqual([]);
  });
  it('clears an active backup when undo restores the already-saved version', async () => {
    const { store, access } = setup();
    vi.spyOn(access.api, 'getDesign').mockResolvedValue(ResultExtensions.ok(saved()));
    await store.load(document);
    store.recovery.enable();
    const changed = createCardTemplate();
    changed.pages[0]!.background = '#abcdef';
    store.replace(changed);
    window.dispatchEvent(new Event('pagehide'));
    expect(createDesignRecoveryStorage(identity).read()).toHaveLength(1);
    store.undo();
    window.dispatchEvent(new Event('pagehide'));
    expect(store.dirty.value).toBe(false);
    expect(createDesignRecoveryStorage(identity).read()).toEqual([]);
    expect(store.recovery.status.value).toContain('No unsaved edits remain');
  });
  it('preserves old recovery when another saved design is opened, and keeps the edits of both', async () => {
    const { store, access } = setup();
    await store.create(createCardTemplate(), 'Unsaved first');
    store.recovery.enable();
    vi.spyOn(access.api, 'getDesign').mockResolvedValue(ResultExtensions.ok(saved()));
    await store.load(document);
    store.rename('Second design edit');
    window.dispatchEvent(new Event('pagehide'));
    expect(store.recovery.offered.value.map(({ title }) => title)).toEqual(['Unsaved first']);
    expect(createDesignRecoveryStorage(identity).read()).toMatchObject([
      { title: 'Second design edit' },
      { title: 'Unsaved first' },
    ]);
    store.recovery.discard(store.recovery.offered.value[0]!.token);
    expect(createDesignRecoveryStorage(identity).read()).toMatchObject([{ title: 'Second design edit' }]);
    expect(store.title.value).toBe('Second design edit');
    expect(store.dirty.value).toBe(true);
  });
  it('returns false for cancelled navigation or locked editing without altering input', async () => {
    const { store, access } = setup();
    await store.create(createCardTemplate(), 'Keep this');
    feedback.requestConfirmation.mockResolvedValue(false);
    expect(await store.create(createCardTemplate(), 'Other')).toBe(false);
    expect(await store.load(document)).toBe(false);
    let finish!: (value: ReturnType<typeof ResultExtensions.ok<DesignDocument>>) => void;
    vi.spyOn(access.api, 'getDesign').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    feedback.requestConfirmation.mockResolvedValue(true);
    const loading = store.load(document);
    await vi.waitFor(() => expect(store.loading.value).toBe(true));
    expect(await store.create(createCardTemplate(), 'Other')).toBe(false);
    const changed = createCardTemplate();
    changed.pages[0]!.background = '#abcdef';
    store.replace(changed);
    expect(store.title.value).toBe('Keep this');
    expect(store.snapshot.value?.pages[0]?.background).not.toBe('#abcdef');
    finish(ResultExtensions.ok(saved()));
    await loading;
    access.invalidated.value = true;
    expect(await store.create(changed, 'Other')).toBe(false);
  });
});
