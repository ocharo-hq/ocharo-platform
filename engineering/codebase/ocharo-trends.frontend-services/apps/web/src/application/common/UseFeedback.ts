import { createFeedbackBus } from '@wod-sdk-beta/fe/feedback';

/** The app's one feedback bus; the root mounts its toast host once. */
export const feedbackBus = createFeedbackBus();

/** Reports a failed request; the same message replaces its toast. */
export function notifyError(message: string): void {
  feedbackBus.notify({ id: message, tone: 'danger', title: message, durationMs: 10_000 });
}

/** Confirms a command. */
export function notifySuccess(message: string): void {
  feedbackBus.notify({ tone: 'success', title: message });
}
