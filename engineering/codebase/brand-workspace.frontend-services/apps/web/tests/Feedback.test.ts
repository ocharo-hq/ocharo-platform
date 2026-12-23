import { effectScope, nextTick, ref, shallowRef } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  confirmation,
  feedbackBus,
  notifyError,
  requestConfirmation,
  resolveConfirmation,
  useErrorToast,
} from '@/application/common/hooks/UseFeedback';
afterEach(() => resolveConfirmation(false));
describe('app feedback', () => {
  it('keeps destructive navigation pending, cancels safely and rejects overlapping intents', async () => {
    const pending = requestConfirmation('Discard edits?');
    expect(confirmation.value?.message).toBe('Discard edits?');
    expect(await requestConfirmation('A second action?')).toBe(false);
    resolveConfirmation(false);
    expect(await pending).toBe(false);
    expect(confirmation.value).toBeNull();
    const accepted = requestConfirmation('Discard edits?');
    resolveConfirmation(true);
    expect(await accepted).toBe(true);
  });
  it('sends safe error text with a stable deduplication id through the SDK bus', () => {
    const spy = vi.spyOn(feedbackBus, 'notify');
    notifyError('Retry this request.', 'catalogue-load');
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'catalogue-load',
        tone: 'danger',
        description: 'Retry this request.',
        durationMs: 10000,
      }),
    );
    spy.mockRestore();
  });
  it('toasts the same failure again once an action has cleared it', async () => {
    const spy = vi.spyOn(feedbackBus, 'notify'),
      scope = effectScope(),
      error = ref<string | null>(null);
    scope.run(() => useErrorToast(error));
    error.value = 'The upload failed.';
    await nextTick();
    error.value = null;
    error.value = 'The upload failed.';
    await nextTick();
    expect(spy).toHaveBeenCalledTimes(2);
    scope.stop();
    spy.mockRestore();
  });
  it('toasts each failure of a request, the same wording included', async () => {
    const spy = vi.spyOn(feedbackBus, 'notify'),
      scope = effectScope(),
      failure = shallowRef<{ status: number } | null>(null);
    scope.run(() => useErrorToast(failure, ({ status }) => `Refused with ${status}.`));
    failure.value = { status: 500 };
    await nextTick();
    failure.value = { status: 500 };
    await nextTick();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'Refused with 500.' }));
    scope.stop();
    spy.mockRestore();
  });
});
