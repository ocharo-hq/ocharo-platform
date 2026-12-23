import { readonly, shallowRef } from 'vue';
import { createFeedbackBus } from '@wod-sdk-beta/fe/feedback';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { onPersonChange } from '@/integration/common/IdentitySession';

/** The app's one feedback bus; the root mounts its toast host once. */
export const feedbackBus = createFeedbackBus();

const takeovers = shallowRef(0);
/** Changes as another person or organization takes the tab over; the toast host is built anew for each. */
export const toastScope = readonly(takeovers);
// A toast or question answers one person's action, so the next person or organization to sign in starts with none.
onPersonChange(() => {
  resolveConfirmation(false);
  feedbackBus.reset();
  takeovers.value += 1;
});

/** What the confirmation dialog shows: English source phrases, translated where they render. */
interface Confirmation {
  message: string;
  title: string;
  confirmLabel: string;
}
const pending = shallowRef<Confirmation | null>(null);
let settle: ((accepted: boolean) => void) | null = null;
/** The open confirmation, if any; the root's feedback host renders it. */
export const confirmation = readonly(pending);

/** Asks through the app modal; a second concurrent intent is rejected. */
export function requestConfirmation(
  message: string,
  options: { title?: string; confirmLabel?: string } = {},
): Promise<boolean> {
  if (settle) return Promise.resolve(false);
  pending.value = {
    message,
    title: options.title ?? 'Please confirm',
    confirmLabel: options.confirmLabel ?? 'Continue',
  };
  return new Promise((resolve) => {
    settle = resolve;
  });
}

/** Cancels on dismissal and resolves only the intent currently shown. */
export function resolveConfirmation(accepted: boolean): void {
  const resolve = settle;
  settle = null;
  pending.value = null;
  resolve?.(accepted);
}

/** Publishes a safe error, translated here; the same key replaces its toast, and an empty message stays quiet. */
export function notifyError(message: string, key = message): void {
  if (!message) return;
  const { t } = useUiLocale();
  feedbackBus.notify({
    id: key,
    tone: 'danger',
    title: t('Could not complete the request'),
    description: t(message),
    durationMs: 10_000,
  });
}
