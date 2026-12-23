import { AuthStatus, BffSessionExtensions } from '@wod-sdk-beta/fe/auth';
import { createFeedbackBus } from '@wod-sdk-beta/fe/feedback';

import { identityBridge } from '../../integration/common/IdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';

/** The app's one feedback bus; the root mounts its toast host once. */
export const feedbackBus = createFeedbackBus();

// A toast answers one person's action, so the next person or organization to sign in starts with none.
let toastOwner: string | null = null;
identityBridge.subscribeSession(({ status, user }) => {
  if (status !== AuthStatus.Authenticated || !user) return;
  const identity = BffSessionExtensions.identity(user);
  if (toastOwner !== null && identity !== toastOwner) feedbackBus.reset();
  toastOwner = identity;
});

/** Publishes a safe, already translated error; the same key replaces its toast, and an empty message stays quiet. */
export function notifyError(message: string, key = message): void {
  if (!message) return;
  feedbackBus.notify({
    id: key,
    tone: 'danger',
    title: useUiLocale().t('Could not complete the request'),
    description: message,
    durationMs: 10_000,
  });
}
