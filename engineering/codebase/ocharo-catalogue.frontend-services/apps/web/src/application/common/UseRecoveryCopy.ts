import { computed, onMounted, onScopeDispose, shallowRef, watch, type ComputedRef } from 'vue';
import { useRouter } from 'vue-router';
import type { StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';

import { usePersonalStorage } from './UsePersonalStorage';

/** How long edits gather before the copy is written again (ms). */
export const RecoveryCopyDelayMs = 400;

/** Defines what a page keeps of its unsaved edits, and how a kept copy comes back. */
export interface RecoveryCopyOptions<T> {
  /** The unsaved edits of this moment as plain data of their own; null when there are none. */
  readonly edits: () => T | null;
  /** A stored value as a copy that still changes something, or null. */
  readonly read: (stored: unknown) => T | null;
  /** Puts a copy back into the page. */
  readonly restore: (copy: T) => void;
  /** Where copies are kept; the signed-in person's own storage when omitted. */
  readonly broker?: StorageBroker;
}

/** Represents a page's kept copy: the offer, and the two answers to it. */
export interface RecoveryCopyControls<T> {
  /** The copy waiting for a decision; the page's own edits are not kept while it waits. */
  readonly offered: ComputedRef<T | null>;
  /** Reads the copy kept under `key`, and keeps this page's edits there from now on. */
  open(key: string): void;
  restore(): void;
  /** Forgets the offered copy. */
  discard(): void;
}

/** Manages this tab's copy of a page's unsaved edits, offered back after a crash, a reload or another's visit. */
export function useRecoveryCopy<T>(options: RecoveryCopyOptions<T>): RecoveryCopyControls<T> {
  const router = useRouter();
  const broker = options.broker ?? usePersonalStorage();
  const offered = shallowRef<T | null>(null);
  const edits = computed(options.edits);
  let key = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  function cancelWrite(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  /** Writes the copy now; a page without edits keeps none, and an undecided copy is left as it is. */
  function store(): void {
    cancelWrite();
    if (!key || offered.value !== null) return;
    // A full store never blocks editing: the broker reports the write as failed and the edit goes on.
    if (edits.value === null) broker.remove(key);
    else broker.write(key, edits.value);
  }

  function flush(): void {
    if (timer) store();
  }

  /** Ends the offer, once `answer` has taken what it wants of the copy. */
  function decide(answer?: (copy: T) => void): void {
    const copy = offered.value;
    if (copy === null) return;
    offered.value = null;
    answer?.(copy);
    store();
  }

  watch(edits, (next) => {
    if (next === null) store();
    else timer ??= setTimeout(store, RecoveryCopyDelayMs);
  });
  // A completed departure has passed the leave question, so the edits were saved or given up.
  onScopeDispose(
    router.afterEach((to, from, failure) => {
      if (failure || to.path === from.path || offered.value !== null) return;
      cancelWrite();
      if (key) broker.remove(key);
      key = '';
    }),
  );
  onMounted(() => window.addEventListener('pagehide', flush));
  onScopeDispose(() => {
    window.removeEventListener('pagehide', flush);
    flush();
    disposed = true;
  });

  return {
    offered: computed(() => offered.value),
    open(next) {
      if (disposed) return;
      key = next;
      offered.value = options.read(broker.read<unknown>(next));
      store();
    },
    restore: () => decide(options.restore),
    discard: () => decide(),
  };
}
