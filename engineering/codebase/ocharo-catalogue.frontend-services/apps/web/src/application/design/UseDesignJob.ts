import { onScopeDispose, readonly, shallowRef } from 'vue';

import { notifyError } from '../common/UseFeedback';
import { usePageOwner } from '../common/UseIdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';

/** Defines how one designer action runs. */
export interface DesignJobOptions {
  /** Whether Cancel, and leaving the designer, may stop it part-way; a write is left to finish. */
  readonly isCancellable?: boolean;
}

/** Manages the designer's one action at a time: its busy state, progress notice, failure copy and cancellation. */
export function useDesignJob(describe: (cause: unknown) => string) {
  const { t } = useUiLocale();
  const isOwner = usePageOwner();
  const busy = shallowRef(false);
  const cancellable = shallowRef(false);
  const notice = shallowRef('');
  let controller: AbortController | undefined;

  function announce(message: string): void {
    notice.value = message;
  }

  /** Reports a failure, unless the person cancelled the action that met it or someone else signed in since. */
  function fail(cause: unknown): void {
    if (!controller?.signal.aborted && isOwner()) notifyError(describe(cause));
  }

  /** Runs one action; a second one started meanwhile is ignored. */
  async function run(
    action: (signal: AbortSignal) => Promise<void>,
    { isCancellable = false }: DesignJobOptions = {},
  ): Promise<void> {
    if (busy.value) return;
    const current = new AbortController();
    controller = current;
    busy.value = true;
    cancellable.value = isCancellable;
    announce('');
    try {
      await action(current.signal);
    } catch (cause) {
      fail(cause);
    } finally {
      if (current.signal.aborted) announce(t('Cancelled.'));
      controller = undefined;
      cancellable.value = false;
      busy.value = false;
    }
  }

  function cancel(): void {
    if (cancellable.value) controller?.abort();
  }

  onScopeDispose(cancel);

  return {
    busy: readonly(busy),
    cancellable: readonly(cancellable),
    notice: readonly(notice),
    announce,
    fail,
    run,
    cancel,
  };
}

export type DesignJobControls = ReturnType<typeof useDesignJob>;
