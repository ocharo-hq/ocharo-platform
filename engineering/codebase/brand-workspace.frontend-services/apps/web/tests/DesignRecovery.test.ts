import { effectScope, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorageBroker, type StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useDesignRecovery } from '@/application/design/hooks/UseDesignRecovery';
import { createDesignRecoveryStorage } from '@/integration/design/DesignRecoveryStorage';
import {
  validateRecovery,
  type DesignRecoveryInput,
  type DesignRecoveryRecord,
  type DesignRecoveryScope,
} from '@/domain/design/DesignRecovery';
import { createCardTemplate } from '@/domain/design/Templates';
const scope: DesignRecoveryScope = {
  userId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  organizationId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  kind: 'business-card',
};
const input = (): DesignRecoveryInput => ({
  title: 'Original card',
  snapshot: createCardTemplate(),
  source: { documentId: 'cccccccc-cccc-cccc-cccc-cccccccccccc', revision: 4 },
});
const record = (title = 'Old card'): DesignRecoveryRecord => ({
  schemaVersion: 1,
  scope,
  token: crypto.randomUUID(),
  savedAt: '2026-09-30T00:00:00Z',
  ...input(),
  title,
});
const scopes: ReturnType<typeof effectScope>[] = [];
let broker: StorageBroker;
beforeEach(() => {
  broker = memoryStorageBroker();
});
afterEach(() => {
  scopes.splice(0).forEach((item) => item.stop());
  vi.restoreAllMocks();
});
function setup(value = input(), options: { authenticated?: boolean; userId?: string; organizationId?: string } = {}) {
  const state = effectScope();
  scopes.push(state);
  return state.run(() => {
    const current = ref<DesignRecoveryInput | null>(value),
      restore = vi.fn(() => true);
    const access = {
      session: ref({ authenticated: options.authenticated ?? true, user: { id: options.userId ?? scope.userId } }),
      invalidated: ref(false),
    } as unknown as AccessControls;
    const factory = vi.fn((identity: DesignRecoveryScope) => createDesignRecoveryStorage(identity, broker));
    const controls = useDesignRecovery(
      access,
      options.organizationId ?? scope.organizationId,
      scope.kind,
      () => current.value,
      restore,
      factory,
    );
    return { state, controls, current, restore, access, factory };
  })!;
}
const titles = () =>
  (createDesignRecoveryStorage(scope, broker).read() as DesignRecoveryRecord[]).map(({ title }) => title);
describe('tab design recovery boundary', () => {
  it('persists no snapshot until explicitly enabled and verifies synchronous durability', () => {
    const { controls } = setup(),
      storage = createDesignRecoveryStorage(scope, broker);
    controls.capture();
    expect(storage.read()).toEqual([]);
    controls.enable();
    expect(storage.enabled()).toBe(true);
    expect(storage.read()).toMatchObject([input()]);
    expect(controls.status.value).toContain('kept in this tab');
  });
  it('keeps independent tab brokers isolated even when their scopes and tokens match', () => {
    const firstTab = createDesignRecoveryStorage(scope, memoryStorageBroker());
    const secondTab = createDesignRecoveryStorage(scope, memoryStorageBroker());
    const original = record();
    firstTab.setEnabled(true);
    secondTab.setEnabled(true);
    firstTab.write(original);
    secondTab.write(original);
    const newer = { ...original, title: 'Second tab change' };
    secondTab.write(newer);
    firstTab.remove(original.token);
    expect(firstTab.read()).toEqual([]);
    expect(secondTab.read()).toEqual([newer]);
  });
  it('never touches storage before authenticated identity is available', () => {
    const { controls, factory } = setup(input(), { authenticated: false });
    controls.enable();
    controls.capture();
    expect(factory).not.toHaveBeenCalled();
    expect(controls.supported.value).toBe(false);
  });
  it('separates users and organizations and rejects a foreign record', () => {
    setup().controls.enable();
    expect(setup(input(), { userId: 'dddddddd-dddd-dddd-dddd-dddddddddddd' }).controls.enabled.value).toBe(false);
    expect(setup(input(), { organizationId: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee' }).controls.offered.value).toEqual(
      [],
    );
    expect(() =>
      validateRecovery({ ...record(), scope: { ...scope, userId: 'dddddddd-dddd-dddd-dddd-dddddddddddd' } }, scope),
    ).toThrow();
  });
  it('validates stored schemas and strips unexpected imported fields rather than retaining tokens', () => {
    const value = record();
    Object.assign(value.snapshot, {
      csrfToken: 'never-store',
      0: 'never-store-extra',
      sessionId: 'private',
      password: 'private',
    });
    const checked = validateRecovery(value, scope);
    expect(JSON.stringify(checked)).not.toContain('never-store');
    expect(() => validateRecovery({ ...value, schemaVersion: 2 }, scope)).toThrow();
    expect(() => validateRecovery({ ...value, source: { documentId: scope.userId, revision: 0 } }, scope)).toThrow();
  });
  it('bounds design size and stores image references rather than uploaded image bytes', () => {
    const value = record();
    value.snapshot.pages[0]!.elements[0]!.src = `/api/organizations/${scope.organizationId}/media/cccccccc-cccc-cccc-cccc-cccccccccccc/content`;
    expect(validateRecovery(value, scope).snapshot.pages[0]!.elements[0]!.src).toContain('/media/');
    value.snapshot.pages[0]!.elements = Array.from({ length: 150 }, (_, index) => ({
      id: `text-${index}`,
      type: 'text',
      label: 'Text',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      text: 'x'.repeat(10000),
    }));
    expect(() => validateRecovery(value, scope)).toThrow('local recovery limit');
  });
  it('keeps a waiting design beside the new one until restore or discard is explicit', () => {
    setup().controls.enable();
    const [previous] = createDesignRecoveryStorage(scope, broker).read();
    const { controls } = setup({ ...input(), title: 'Unrelated new design' });
    expect(controls.offered.value.map(({ title }) => title)).toEqual(['Original card']);
    controls.capture();
    expect(createDesignRecoveryStorage(scope, broker).read()).toEqual([
      expect.objectContaining({ title: 'Unrelated new design' }),
      previous,
    ]);
    controls.discard(controls.offered.value[0]!.token);
    expect(titles()).toEqual(['Unrelated new design']);
    expect(controls.offered.value).toEqual([]);
  });
  it('stops keeping new changes without deleting the existing recovery', () => {
    const { controls, current } = setup();
    controls.enable();
    controls.disable();
    current.value = { ...input(), title: 'New edit' };
    controls.capture();
    expect(titles()).toEqual(['Original card']);
    expect(controls.enabled.value).toBe(false);
    expect(controls.offered.value.map(({ title }) => title)).toEqual(['Original card']);
  });
  it('surfaces write quota failures and retains the previous durable snapshot', () => {
    const { controls, current } = setup();
    controls.enable();
    const persisted = createDesignRecoveryStorage(scope, broker).read();
    vi.spyOn(broker, 'write').mockImplementation(() => false);
    current.value = { ...input(), title: 'Cannot persist' };
    controls.capture();
    expect(controls.error.value).toContain('full or unavailable');
    expect(createDesignRecoveryStorage(scope, broker).read()).toEqual(persisted);
  });
  it('surfaces unavailable storage while removing a recovery instead of claiming removal', () => {
    const { controls } = setup();
    controls.enable();
    vi.spyOn(broker, 'remove').mockImplementation(() => false);
    controls.discard();
    expect(controls.error.value).toContain('unavailable');
    expect(controls.hasOwn.value).toBe(true);
  });
  it('clears its own version alone once the server saved it, never what another editor kept', () => {
    const { controls } = setup();
    controls.enable();
    const other = record('Another editor');
    createDesignRecoveryStorage(scope, broker).write(other);
    controls.saved();
    expect(titles()).toEqual(['Another editor']);
    expect(controls.hasOwn.value).toBe(false);
    expect(controls.offered.value).toEqual([other]);
  });
  it('never queues a late resurrection of a saved design', () => {
    vi.useFakeTimers();
    const { controls } = setup();
    controls.enable();
    controls.captureSoon();
    controls.saved();
    vi.runAllTimers();
    vi.useRealTimers();
    expect(titles()).toEqual([]);
  });
  it('retains recovery on disposal and blocks writes after session invalidation', () => {
    const { controls, state, current, access } = setup();
    controls.enable();
    const before = createDesignRecoveryStorage(scope, broker).read();
    access.invalidated.value = true;
    current.value = { ...input(), title: 'Wrong session' };
    controls.capture();
    state.stop();
    controls.capture();
    expect(createDesignRecoveryStorage(scope, broker).read()).toEqual(before);
  });
  it('reports invalid stored records and discards only that record', () => {
    const storage = createDesignRecoveryStorage(scope, broker);
    storage.setEnabled(true);
    const readable = record();
    broker.write(`ocharo.design-recovery.v2:${scope.userId}:${scope.organizationId}:${scope.kind}`, [
      { malformed: true },
      readable,
    ]);
    const { controls, current } = setup();
    const open = current.value;
    expect(controls.error.value).toContain('invalid');
    expect(controls.offered.value).toEqual([readable]);
    controls.discard();
    expect(controls.error.value).toBe('');
    expect(storage.read()).toEqual([readable]);
    expect(current.value).toEqual(open);
    expect(storage.enabled()).toBe(true);
  });
});
