import { effectScope, isReadonly } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { useAccess } from '@/application/common/hooks/UseAccess';
import { useDesignDocument } from '@/application/design/DocumentStore';
import { RecoveryDelayMs } from '@/application/design/hooks/UseDesignRecovery';
import { useDesignPreflight } from '@/application/design/hooks/UseDesignPreflight';
import type { DesignDocument, DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createDesignRecoveryStorage } from '@/integration/design/DesignRecoveryStorage';

import { createCatalogueTemplate } from './helpers/CatalogueTemplates';

const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  organization = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const scopes: ReturnType<typeof effectScope>[] = [];
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  vi.useRealTimers();
  vi.restoreAllMocks();
  sessionStorage.clear();
});
const saved = (snapshot: DesignSnapshot): DesignDocument => ({
  id,
  organizationId: organization,
  kind: 'catalogue',
  title: 'Season',
  revision: 1,
  archived: false,
  createdAtUtc: '2026-09-30T00:00:00Z',
  updatedAtUtc: '2026-09-30T00:00:00Z',
  snapshot,
});
/** The editor's store on the largest shipped catalogue. */
async function open() {
  const scope = effectScope();
  scopes.push(scope);
  const { store } = scope.run(() => {
    const access = useAccess({ assign: vi.fn(), reload: vi.fn() });
    access.session.value = {
      authenticated: true,
      user: { id: user, email: 'test@example.test', displayName: 'Test' },
      sessionId: 'session',
      csrfToken: 'token',
      organizationId: null,
      role: null,
      permissions: [],
    };
    vi.spyOn(access.api, 'getDesign').mockResolvedValue(ResultExtensions.ok(saved(createCatalogueTemplate('ru'))));
    return { store: useDesignDocument(access, organization, 'catalogue') };
  })!;
  await store.load(id);
  return store;
}
/** The open design with one page painted, every page a new object, as the editing tools hand it over. */
function painted(snapshot: DesignSnapshot, index: number, background = '#abcdef'): DesignSnapshot {
  const next = JSON.parse(JSON.stringify(snapshot)) as DesignSnapshot;
  next.pages[index]!.background = background;
  return next;
}

describe('an edit of a large catalogue', () => {
  it('keeps every other page the same object, so only the edited one is drawn again', async () => {
    const store = await open(),
      before = store.snapshot.value!;
    store.replace(painted(before, 8));
    const after = store.snapshot.value!;
    expect(after.pages[8]!.background).toBe('#abcdef');
    expect(after.pages.map((page, index) => page === before.pages[index])).toEqual(
      before.pages.map((_, index) => index !== 8),
    );
    store.undo();
    expect(store.snapshot.value!.pages[8]).toBe(before.pages[8]);
  });

  it('is no step to undo when nothing changed', async () => {
    const store = await open(),
      { background } = store.snapshot.value!.pages[8]!;
    store.replace(painted(store.snapshot.value!, 8, background));
    expect(store.canUndo.value).toBe(false);
    expect(store.dirty.value).toBe(false);
  });

  it('is unsaved until it is taken back, by undo or by hand', async () => {
    const store = await open(),
      { background } = store.snapshot.value!.pages[8]!;
    store.replace(painted(store.snapshot.value!, 8));
    expect(store.dirty.value).toBe(true);
    store.replace(painted(store.snapshot.value!, 8, background));
    expect(store.dirty.value).toBe(false);
    store.undo();
    expect(store.dirty.value).toBe(true);
    store.undo();
    expect(store.dirty.value).toBe(false);
  });

  it('is not unsaved because the server stores its keys in another order', async () => {
    const store = await open(),
      snapshot = store.snapshot.value!,
      page = snapshot.pages[8]!;
    store.replace(painted(snapshot, 8));
    const reordered = Object.fromEntries(Object.entries(page).reverse()) as unknown as typeof page;
    store.replace({ ...snapshot, pages: snapshot.pages.map((item, index) => (index === 8 ? reordered : item)) });
    expect(store.dirty.value).toBe(false);
  });
});

describe('the copy of unsaved edits in the tab', () => {
  const identity = { userId: user, organizationId: organization, kind: 'catalogue' as const };
  const kept = () => createDesignRecoveryStorage(identity).read()[0] as DesignDocument | undefined;

  it('is written once the edits pause, not for each of them', async () => {
    const store = await open();
    store.recovery.enable();
    vi.useFakeTimers();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    for (const shade of ['#111111', '#222222', '#333333']) store.replace(painted(store.snapshot.value!, 8, shade));
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(RecoveryDelayMs);
    expect(write.mock.calls.filter(([, value]) => value.length > 1000)).toHaveLength(1);
    expect(kept()!.snapshot.pages[8]!.background).toBe('#333333');
  });

  it('is written at once when the page closes', async () => {
    const store = await open();
    store.recovery.enable();
    store.replace(painted(store.snapshot.value!, 8));
    expect(kept()).toBeUndefined();
    window.dispatchEvent(new Event('pagehide'));
    expect(kept()!.snapshot.pages[8]!.background).toBe('#abcdef');
  });
});

describe('what the design composables hand out', () => {
  it('can be read, and changed only through their own commands', async () => {
    const store = await open(),
      { recovery } = store,
      scope = effectScope();
    scopes.push(scope);
    const preflight = scope.run(useDesignPreflight)!;
    const { title, record, receipt, error, status, loading, busy } = store;
    for (const [name, value] of Object.entries({
      ...{ title, record, receipt, error, status, loading, busy },
      ...{ snapshot: store.snapshot, dirty: store.dirty, canUndo: store.canUndo, canRedo: store.canRedo },
      ...{ enabled: recovery.enabled, offered: recovery.offered, hasOwn: recovery.hasOwn },
      ...{ recoveryStatus: recovery.status, recoveryError: recovery.error, supported: recovery.supported },
      ...{ checking: preflight.busy, review: preflight.review },
    }))
      expect(isReadonly(value), name).toBe(true);
    store.rename('Autumn');
    expect(title.value).toBe('Autumn');
    expect(store.dirty.value).toBe(true);
  });
});
