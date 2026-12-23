import { readonly, shallowRef, watch, type WatchSource } from 'vue';
import { createFeedbackBus } from '@wod-sdk-beta/fe/feedback';
import { useUiLocale } from './UseUiLocale';

/** A list a question shows under a label; the host shortens a long one and says how much more there is. */
export interface ConfirmationList {
  readonly label: string;
  readonly items: readonly string[];
  /** Every entry shows, however many there are. */
  readonly isWhole?: boolean;
}
/** How a question ended: with a yes, a no, or the other way on it offered. */
export type ConfirmationAnswer = boolean | 'alternative';
interface ConfirmationOptions {
  readonly title?: string;
  readonly confirmLabel?: string;
  /** Says what a no keeps. */
  readonly cancelLabel?: string;
  readonly lists?: readonly ConfirmationList[];
  /** It follows a yes just given, so a press still under way must not answer it. */
  readonly isAskedAgain?: boolean;
}
interface Confirmation {
  readonly message: string;
  readonly title: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly alternativeLabel: string | null;
  readonly lists: readonly ConfirmationList[];
  readonly isAskedAgain: boolean;
}
const pending = shallowRef<Confirmation | null>(null);
let settle: ((answer: ConfirmationAnswer) => void) | null = null;
export const confirmation = readonly(pending);
export const feedbackBus = createFeedbackBus();

/** Asks through the app modal; concurrent destructive intents are rejected. */
export const requestConfirmation = async (message: string, options: ConfirmationOptions = {}): Promise<boolean> =>
  (await requestDecision(message, options)) === true;
/** Asks as `requestConfirmation` does; `alternativeLabel` names a second way on beside the yes. */
export function requestDecision(
  message: string,
  options: ConfirmationOptions & { readonly alternativeLabel?: string } = {},
): Promise<ConfirmationAnswer> {
  if (settle) return Promise.resolve(false);
  pending.value = {
    message,
    title: options.title ?? 'Please confirm',
    confirmLabel: options.confirmLabel ?? 'Continue',
    cancelLabel: options.cancelLabel ?? 'Cancel',
    alternativeLabel: options.alternativeLabel ?? null,
    lists: options.lists ?? [],
    isAskedAgain: options.isAskedAgain ?? false,
  };
  return new Promise((resolve) => {
    settle = resolve;
  });
}
/** Cancels on dismissal and resolves only the intent currently shown. */
export function resolveConfirmation(answer: ConfirmationAnswer): void {
  const resolve = settle;
  settle = null;
  pending.value = null;
  resolve?.(answer);
}
/** Publishes safe, translated errors through the explicitly mounted SDK host. */
export function notifyError(message: string, key = message): void {
  if (!message || message === 'The request was cancelled. Your edits have been retained.') return;
  const { t } = useUiLocale();
  feedbackBus.notify({
    tone: 'danger',
    title: t('Could not complete the request'),
    description: t(message),
    id: key,
    durationMs: 10000,
  });
}
/** Says that a move waits for a write still in flight; asking again refreshes the same notice. */
export function notifyHeldNavigation(): void {
  const { t } = useUiLocale();
  feedbackBus.notify({
    tone: 'info',
    title: t('Finishing your upload or save'),
    description: t('This page stays open until it is done. Then try again.'),
    id: 'navigation-held',
    durationMs: 5000,
  });
}
/** Toasts each message set on `error`; clear it before the next action, so the same failure is said again. */
export function useErrorToast(error: WatchSource<string | null>): void;
/** Toasts each failure object `error` reports, the same wording included. */
export function useErrorToast<T extends object>(
  error: WatchSource<T | null | undefined>,
  describe: (failure: T) => string,
): void;
export function useErrorToast<T>(
  error: WatchSource<T | null | undefined>,
  describe: (failure: T) => string = String,
): void {
  watch(
    error,
    (failure) => {
      if (failure) notifyError(describe(failure));
    },
    { immediate: true, flush: 'sync' },
  );
}
