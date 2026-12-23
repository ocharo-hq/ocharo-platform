import {
  feedbackBus,
  notifyError,
  notifyHeldNavigation,
  requestConfirmation,
  resolveConfirmation,
} from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { computed, inject, onScopeDispose, readonly, ref, shallowRef } from 'vue';
import { routerKey, type RouteLocationNormalized, type Router } from 'vue-router';

import { createAuthBridge, type AuthStrategy } from '@wod-sdk-beta/fe/auth';
import { createSyncChannel } from '@wod-sdk-beta/fe/foundation/channels';
import { ProblemDetailsExtensions, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';

import { readWorkspaceLocation, type Session } from '@/domain/common/models/Workspace';
import { safeWorkspaceDestination } from '@/domain/common/EditorNavigation';
import { createWorkspaceApi, signInPath, type SessionTransport } from '@/integration/common/WorkspaceApi';

import { keepTypedCopies, settleTypedCopies, type KeptOutcome } from './UseTypedCopy';
import { handOverTyping, useTypingHandover } from './UseTypingHandover';

/** @internal How long a background recheck may hold a write before the last good session is used. */
const RecheckTimeoutMs = 10_000;

/** @internal The one notice of a session recheck outage. */
const SessionStaleNoticeId = 'session-stale';

/** @internal What a tab notes, for its reload, about the work that was not saved when its page was replaced. */
const UnsavedWorkKey = 'ocharo.desk.unsaved-work';

/** @internal The note itself; it speaks only to the person it is about. */
interface UnsavedWork {
  readonly person: string;
  readonly outcome: KeptOutcome;
  /** What replaced the page. */
  readonly cause: UnsavedWorkCause;
}
/** @internal The session ended, the organization changed in another window, or the browser brought an old page back. */
type UnsavedWorkCause = 'session' | 'organization' | 'return';

/** @internal What a toast says of unsaved work, by what replaced its page and what the tab holds of it. */
const UnsavedWorkTexts: Record<UnsavedWorkCause, Record<KeptOutcome, string>> = {
  session: {
    kept: 'Your session ended; what you had not saved is kept in this tab and offered again where you typed it.',
    partly:
      'Your session ended, and this tab had no room for your last edits. What it kept before them is offered again where you typed it.',
    lost: 'Your session ended, and this page could not keep what you had not saved.',
  },
  organization: {
    kept: 'Your organization changed in another window; what you had not saved is kept in this tab and offered again when its organization is open.',
    partly:
      'Your organization changed in another window, and this tab had no room for your last edits. What it kept before them is offered again when its organization is open.',
    lost: 'Your organization changed in another window, and this page could not keep what you had not saved.',
  },
  return: {
    kept: 'This page was loaded again; what you had not saved is kept in this tab and offered again where you typed it.',
    partly:
      'This page was loaded again, and this tab had no room for your last edits. What it kept before them is offered again where you typed it.',
    lost: 'This page was loaded again, and it could not keep what you had not saved.',
  },
};
/** @internal The title over each of them. */
const UnsavedWorkTitles: Record<KeptOutcome, string> = {
  kept: 'Unsaved text kept',
  partly: 'Last unsaved edits lost',
  lost: 'Unsaved changes lost',
};

/** @internal Writes the note into the page's own history entry, which a reload keeps even when storage is refused. */
const writeUnsavedWork = (note: UnsavedWork | null): void =>
  window.history.replaceState({ ...window.history.state, [UnsavedWorkKey]: note }, '');

/** Reads the reason the API authored for a refused request; access refusals and every other failure give `null`. */
export function failureDetail(error: ApiFailure): string | null {
  if (error.status < 400 || error.status >= 500 || error.status === 401 || error.status === 403) return null;
  const detail = ProblemDetailsExtensions.of(error)?.detail;
  return detail === undefined ? null : (ProblemDetailsExtensions.text({ detail }) ?? null);
}

/** Describes a failed request: the API's own reason for a refusal, else safe product wording. */
export function failureMessage(error: ApiFailure): string {
  if (error.problem?.code === 'https_required')
    return 'Sign-in requires HTTPS. Open the secure application URL, then retry.';
  const detail = failureDetail(error);
  if (error.status === 409)
    return detail
      ? `${detail} Your edits are still here.`
      : 'This record changed. Your edits are still here. Reload the latest version before trying again.';
  if (detail) return detail;
  if (error.status === 400) return 'Check the entered values and try again.';
  if (error.status === 401) return 'Your session is no longer valid. Sign in again.';
  if (error.status === 403)
    return 'This action is not permitted, or your session changed. Reload to check your access.';
  if (error.status === 404) return 'This record is unavailable in this organization.';
  if (error.code === 'protocol') return 'The service returned an unexpected response. Please retry.';
  if (error.code === 'cancelled') return 'The request was cancelled. Your edits have been retained.';
  return 'The service could not complete this request. Your edits are still here; try again.';
}

/** Defines the document navigation seam used by the runtime and isolated lifecycle tests. */
export interface DocumentNavigation {
  assign(path: string): void;
  reload(): void;
  /** Moves between sections of the same organization without reloading; absent, every move replaces the document. */
  router?: Router | null;
}

/** The runtime navigation: the document for context changes, the app router for moves inside one organization. */
function documentNavigation(): DocumentNavigation {
  return {
    assign: (path) => window.location.assign(path),
    reload: () => window.location.reload(),
    router: inject(routerKey, null),
  };
}

/** Reads a route's address without its fragment. */
export const addressOf = (route: RouteLocationNormalized): string => route.fullPath.split('#', 1)[0]!;

/** Whether a move stays on the open page: it follows a fragment link, or only the fragment differs. */
export const isFragmentMove = (to: RouteLocationNormalized, from: RouteLocationNormalized): boolean =>
  to.meta.followsFragment === true || (addressOf(to) === addressOf(from) && to.hash !== from.hash);

/** Owns the document's immutable session context and whole-document context transitions. */
export function useAccess(navigation: DocumentNavigation = documentNavigation()) {
  const { t } = useUiLocale();
  const session = shallowRef<Session | null>(null);
  /** Why the first check failed, while no session is known; a failed recheck sets `sessionStale` instead. */
  const sessionError = ref<string | null>(null);
  /** The first check is running: nothing is known about the session yet. */
  const checking = computed(() => session.value === null && sessionError.value === null);
  const recheckRun = shallowRef<Promise<void> | null>(null);
  /** A known session is being confirmed in the background; the page stays usable and writes wait for the answer. */
  const rechecking = computed(() => recheckRun.value !== null);
  /** The last recheck got no answer; the last good session stays in use. */
  const sessionStale = ref(false);
  const invalidated = ref(false);
  const pendingWrites = ref(0);
  const dirty = ref(false);
  /** What the sign-in page says this tab holds of the work that was not saved; `null` says nothing. */
  const unsavedWork = ref<KeptOutcome | null>(null);
  const channel = createSyncChannel<string>('brand-workspace.auth');
  const controller = new AbortController();
  let disposed = false;
  useTypingHandover();
  // The first current 401 of a signed-in session expires it once; the reloaded address is where sign-in returns.
  const bridge = createAuthBridge<Session>({ getIdentity: (user) => user.sessionId ?? user.user?.id });
  const unsubscribeExpired = bridge.subscribeExpired(() => endSession());
  const transport: SessionTransport = { scope: bridge.scope, onUnauthorized: bridge.onUnauthorized };
  const api = createWorkspaceApi(() => session.value?.csrfToken ?? '', transport);
  /** A write is in flight or the document is being replaced; a background recheck never counts. */
  const busy = computed(() => pendingWrites.value > 0 || invalidated.value);
  const strategy: AuthStrategy<Session> = {
    async resolveUser({ signal }) {
      sessionError.value = null;
      const result = await api.getSession(signal);
      if (!result.ok) {
        sessionError.value = failureMessage(result.failure);
        if (result.failure.code !== 'cancelled') notifyError(sessionError.value);
        return result;
      }
      session.value = result.value;
      sayUnsavedWork(result.value);
      return ResultExtensions.ok(result.value.authenticated ? result.value : null);
    },
  };

  /** Invalidates visible private state before replacing the document. */
  function invalidate(): void {
    resolveConfirmation(false);
    invalidated.value = true;
    dirty.value = false;
    controller.abort();
    navigation.reload();
  }
  /** Lets the open pages keep what the signed-in person had not saved, and notes for the reload what the tab holds. */
  function keepUnsavedWork(cause: UnsavedWorkCause): void {
    handOverTyping();
    const person = session.value?.user?.id;
    if (person && dirty.value) writeUnsavedWork({ person, outcome: keepTypedCopies(), cause });
  }
  /** Replaces the page of a session that ended; what it had not saved waits in this tab for the same person. */
  function endSession(): void {
    if (invalidated.value) return;
    keepUnsavedWork('session');
    invalidate();
  }
  /** Loads this page again without asking; the caller has kept what was not saved. */
  function reload(): void {
    dirty.value = false;
    navigation.reload();
  }
  /** The organization this document loaded; its reads and caches stay bound to it until the document is replaced. */
  const documentOrganizationId = readWorkspaceLocation(window.location.pathname).organizationId?.toLowerCase() ?? null;
  /** Whether a path stays in this document: the same organization, or the organization-free diagnostics. */
  function staysInDocument(path: string): boolean {
    const target = readWorkspaceLocation(new URL(path, window.location.origin).pathname);
    return target.section === 'system' || (target.organizationId?.toLowerCase() ?? null) === documentOrganizationId;
  }
  /** Decides whether this page must stay open; a pending write says so, a replaced document already shows it. */
  function mustStay(): boolean {
    if (pendingWrites.value > 0 && !invalidated.value && !disposed) notifyHeldNavigation();
    return busy.value || disposed;
  }
  /** Whether the page may be left: nothing runs, and nothing typed is lost without the person's word. */
  async function mayLeave(question: string): Promise<boolean> {
    if (mustStay()) return false;
    handOverTyping();
    if (!dirty.value) return true;
    if (!(await requestConfirmation(question, { confirmLabel: t('Discard changes') })) || mustStay()) return false;
    settleTypedCopies();
    dirty.value = false;
    return true;
  }
  /** Prevents accidental loss of edits; moves inside the organization in place and replaces the document otherwise. */
  async function navigate(path: string): Promise<void> {
    if (!path.startsWith('/') || path.startsWith('//')) return;
    if (!(await mayLeave(t('Discard unsaved changes and leave this page?')))) return;
    if (navigation.router && staysInDocument(path)) await navigation.router.push(path);
    else navigation.assign(path);
  }
  /** Decides a router navigation as `navigate` does; the first one and a fragment-only one always pass. */
  async function admit(to: RouteLocationNormalized, from: RouteLocationNormalized): Promise<boolean> {
    if (!from.matched.length || isFragmentMove(to, from)) return true;
    if (!(await mayLeave(t('Discard unsaved changes and leave this page?')))) return false;
    if (staysInDocument(to.fullPath)) return true;
    navigation.assign(to.fullPath);
    return false;
  }
  /** Counts writes across all active forms; each waits for a running recheck, and invalidation cancels it. */
  async function write<T>(operation: (signal: AbortSignal) => Promise<Result<T, ApiFailure>>, signal?: AbortSignal) {
    pendingWrites.value += 1;
    try {
      if (recheckRun.value) await recheckRun.value;
      const result = await operation(AbortSignal.any([controller.signal, ...(signal ? [signal] : [])]));
      if (!result.ok && result.failure.problem?.code === 'AntiforgeryValidationFailed') endSession();
      return result;
    } finally {
      pendingWrites.value -= 1;
    }
  }
  /** Announces cookie changes without sharing tokens or user data between tabs. */
  function authenticated(destination = '/'): void {
    dirty.value = false;
    channel.post('changed');
    navigation.assign(safeWorkspaceDestination(destination));
  }
  /** Sends the browser to sign in at Ocharo's Identity instance, returning to the current address. */
  function signIn(): void {
    if (busy.value || disposed) return;
    writeUnsavedWork(null);
    navigation.assign(signInPath(safeWorkspaceDestination(window.location.pathname + window.location.search)));
  }
  /** Ends the session here, then sends the browser to end it at the Identity instance. */
  async function logout(): Promise<void> {
    handOverTyping();
    if (
      mustStay() ||
      (dirty.value &&
        !(await requestConfirmation(t('Discard unsaved changes and sign out?'), {
          confirmLabel: t('Discard changes'),
        })))
    )
      return;
    if (mustStay()) return;
    const result = await write((signal) => api.logout(signal));
    if (result.ok) {
      settleTypedCopies();
      dirty.value = false;
      channel.post('changed');
      navigation.assign(result.value.endSessionUrl);
    } else notifyError(failureMessage(result.failure), 'sign-out');
  }
  /** Confirms the known session in the background after tab resumption; overlapping requests share one check. */
  async function recheck(): Promise<void> {
    if (invalidated.value || !session.value) return;
    recheckRun.value ??= confirmSession(session.value).finally(() => {
      recheckRun.value = null;
    });
    await recheckRun.value;
  }
  /** Replaces the page for a sign-out, another person or another organization; no answer keeps the session. */
  async function confirmSession(known: Session): Promise<void> {
    const result = await api.getSession(AbortSignal.any([controller.signal, AbortSignal.timeout(RecheckTimeoutMs)]));
    if (disposed || invalidated.value) return;
    if (!result.ok) {
      if (result.failure.code !== 'cancelled') markStale(known);
      return;
    }
    if (result.value.authenticated !== known.authenticated || result.value.sessionId !== known.sessionId) {
      endSession();
      return;
    }
    if (result.value.organizationId !== known.organizationId) {
      keepUnsavedWork('organization');
      invalidate();
      return;
    }
    session.value = result.value;
    if (sessionStale.value) feedbackBus.dismiss(SessionStaleNoticeId);
    sessionStale.value = false;
  }
  /** Says after the reload what became of the unsaved work; the sign-in page shows it until somebody signs in. */
  function sayUnsavedWork(current: Session): void {
    const note = (window.history.state as Record<string, UnsavedWork | null> | null)?.[UnsavedWorkKey];
    unsavedWork.value = note && !current.authenticated ? note.outcome : null;
    if (!note || !current.authenticated) return;
    writeUnsavedWork(null);
    // Another person is told nothing.
    if (note.person !== current.user?.id) return;
    feedbackBus.notify({
      tone: note.outcome === 'kept' ? 'info' : 'warning',
      title: t(UnsavedWorkTitles[note.outcome]),
      description: t(UnsavedWorkTexts[note.cause][note.outcome]),
      id: UnsavedWorkKey,
      durationMs: 30000,
    });
  }
  /** Says once per outage that a signed-in session could not be confirmed. */
  function markStale(known: Session): void {
    if (!sessionStale.value && known.authenticated)
      feedbackBus.notify({
        tone: 'warning',
        title: t('Session check unavailable'),
        description: t('You can keep working. Desk checks your session again when you return to this window.'),
        id: SessionStaleNoticeId,
        durationMs: 10000,
      });
    sessionStale.value = true;
  }
  function beforeUnload(event: BeforeUnloadEvent): void {
    // A replaced document has nothing left to lose; staying would hold the tab on its session check for good.
    if (invalidated.value) return;
    handOverTyping();
    if (dirty.value || pendingWrites.value) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  function pageshow(event: PageTransitionEvent): void {
    if (!event.persisted) return;
    keepUnsavedWork('return');
    invalidate();
  }
  function visibility(): void {
    if (document.visibilityState === 'visible') void recheck();
  }
  const unsubscribe = channel.subscribe((message) => {
    if (message === 'changed') endSession();
  });
  window.addEventListener('beforeunload', beforeUnload);
  window.addEventListener('pageshow', pageshow);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('focus', recheck);
  onScopeDispose(() => {
    unsubscribeExpired();
    resolveConfirmation(false);
    disposed = true;
    controller.abort();
    unsubscribe();
    channel.close();
    window.removeEventListener('beforeunload', beforeUnload);
    window.removeEventListener('pageshow', pageshow);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('focus', recheck);
  });
  function setDirty(value: boolean): void {
    dirty.value = value;
  }
  return {
    session,
    sessionError: readonly(sessionError),
    checking,
    rechecking,
    sessionStale: readonly(sessionStale),
    invalidated,
    busy,
    pendingWrites: readonly(pendingWrites),
    dirty: readonly(dirty),
    unsavedWork: readonly(unsavedWork),
    strategy,
    bridge,
    transport,
    api,
    navigate,
    reload,
    admit,
    write,
    signIn,
    authenticated,
    logout,
    recheck,
    setDirty,
  };
}
export type AccessControls = ReturnType<typeof useAccess>;
