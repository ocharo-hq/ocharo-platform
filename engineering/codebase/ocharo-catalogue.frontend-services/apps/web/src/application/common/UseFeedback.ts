import { h, readonly, shallowRef, watch, type Ref } from 'vue';
import { RouterLink } from 'vue-router';
import { createFeedbackBus, NoticeCategory } from '@wod-sdk-beta/fe/feedback';
import { useUiLocale } from '../shared/UseUiLocale';

interface Confirmation {
  message: string;
  title: string;
  confirmLabel: string;
  /** What the question is about, each on its own line. */
  items?: ReadonlyArray<string>;
}
const pending = shallowRef<Confirmation | null>(null);
let settle: ((accepted: boolean) => void) | null = null;
/** The question waiting for an answer, or null. */
export const confirmation = readonly(pending);
/** The app's notices: errors as toasts, saved catalogues kept in the notification menu. */
export const feedbackBus = createFeedbackBus();
const recentErrors = new Map<string, number>();
const errorDurationMs = 10_000;

/** Retains an acknowledged catalogue write for this app session, with an action back to its designer. */
export function notifyCatalogueSaved(
  saved: { id: string; revision: number; title: string },
  mode: 'web' | 'pdf',
  created = false,
): void {
  const { t } = useUiLocale();
  feedbackBus.notify({
    id: `catalogue:${saved.id}:revision:${saved.revision}`,
    category: NoticeCategory.Retained,
    tone: 'success',
    title: t(created ? 'Catalogue created.' : 'Catalogue saved.'),
    description: saved.title,
    action: h(
      RouterLink,
      {
        to: `/catalogues/${encodeURIComponent(saved.id)}/${mode}`,
        class:
          'text-sm font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      },
      () => t('Open catalogue'),
    ),
  });
}

/** Asks through the app modal; concurrent destructive intents are rejected. */
export function requestConfirmation(
  message: string,
  options: { title?: string; confirmLabel?: string; items?: ReadonlyArray<string> } = {},
): Promise<boolean> {
  if (settle) return Promise.resolve(false);
  pending.value = {
    message,
    title: options.title ?? useUiLocale().t('Confirm'),
    confirmLabel: options.confirmLabel ?? useUiLocale().t('Continue'),
    ...(options.items ? { items: options.items } : {}),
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
/** Publishes safe, translated errors through the explicitly mounted SDK host. */
export function notifyError(message: string, key = message): void {
  const { t } = useUiLocale();
  if (
    !message ||
    message === t('The request was cancelled. Your edits have been retained.') ||
    message === t('The operation was cancelled.')
  )
    return;
  const now = Date.now();
  for (const [id, time] of recentErrors) if (now - time >= errorDurationMs) recentErrors.delete(id);
  const identity = `${useUiLocale().uiLocale.value}:${key}`;
  if (recentErrors.has(identity)) return;
  recentErrors.set(identity, now);
  feedbackBus.notify({
    tone: 'danger',
    title: useUiLocale().t('Could not complete the request'),
    description: message,
    id: identity,
    durationMs: errorDurationMs,
  });
}
/** Emits each changed failure once; field validation stays beside its field. */
export function useErrorToast(error: Ref<string | null>): void {
  watch(
    error,
    (value) => {
      if (value) notifyError(value);
    },
    { immediate: true },
  );
}
