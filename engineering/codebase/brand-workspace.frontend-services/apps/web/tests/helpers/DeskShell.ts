import { defineComponent, h } from 'vue';
import { RouterView } from 'vue-router';
import { flushPromises, mount } from '@vue/test-utils';
import { vi } from 'vitest';

import { ColorModeProvider } from '@wod-sdk-beta/fe/foundation/primitives';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import { useAccess, type AccessControls } from '@/application/common/hooks/UseAccess';
import { provideUiLocale } from '@/application/common/hooks/UseUiLocale';
import { installDeskGuards } from '@/bootstrap/router/DeskGuards';

import { deskRouter } from './DeskRouter';
import { stubLayout } from './Layout';

export const Org = '11111111-1111-4111-8111-111111111111';
/** The person signed in at the shell. */
export const Operator = '44444444-4444-4444-8444-444444444444';

/** One request the shell sent. */
export interface DeskRequest {
  readonly path: string;
  readonly search: string;
  readonly method: string;
  readonly body: unknown;
  readonly signal: AbortSignal | null | undefined;
}

/** Answers one request; `undefined` leaves it to the shell's empty default. */
export type DeskAnswer = (request: DeskRequest) => Response | Promise<Response> | undefined;

/** Never answers, and rejects once the request is aborted. */
export const unanswered = (signal: AbortSignal | null | undefined) =>
  new Promise<Response>((_answer, fail) => signal?.addEventListener('abort', () => fail(signal.reason)));

/** Mounts the Desk of a signed-in owner at `path`, as the app renders it once the session is resolved. */
export async function openDesk(path: string, answer: DeskAnswer = () => undefined, person = Operator) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: 1440 >= Number(query.match(/min-width:\s*(\d+)px/)?.[1] ?? Infinity),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  stubLayout();
  const requests: DeskRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input instanceof Request ? input.url : input), 'https://localhost');
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body;
      const request: DeskRequest = {
        path: url.pathname,
        search: url.search,
        method: init?.method ?? 'GET',
        body,
        signal: init?.signal,
      };
      requests.push(request);
      const answered = answer(request);
      if (answered !== undefined) return Promise.resolve(answered);
      if (url.pathname === '/api/runtime-config') return Promise.resolve(Response.json({}));
      if (url.pathname === '/api/system/status')
        return Promise.resolve(Response.json({ service: 'brand-workspace', version: '1.0.0' }));
      const data =
        url.pathname === '/api/organizations' ? [{ id: Org, name: 'Ocharo', slug: 'ocharo', role: 'owner' }] : [];
      return Promise.resolve(Response.json({ data }));
    }),
  );
  window.history.replaceState(null, '', path);
  const router = await deskRouter();
  const client = createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
  let access!: AccessControls;
  const wrapper = mount(
    defineComponent({
      setup() {
        provideUiLocale();
        access = useAccess({ assign: vi.fn(), reload: vi.fn(), router });
        access.session.value = {
          authenticated: true,
          user: { id: person, email: 'operator@example.test', displayName: 'Operator' },
          sessionId: 'session',
          csrfToken: 'token',
          organizationId: Org,
          role: 'owner',
          permissions: ['desk:edit', 'desk:approve'],
        };
        installDeskGuards(router, access);
        return () =>
          h(ColorModeProvider, { storageKey: 'ocharo.desk.theme.test' }, () =>
            h(RouterView, null, {
              default: ({ Component }: { Component: unknown }) =>
                Component ? h(Component as never, { access }) : null,
            }),
          );
      },
    }),
    { global: { plugins: [queryPlugin(client), router] }, attachTo: document.body },
  );
  await flushPromises();
  return {
    wrapper,
    router,
    access,
    requests,
    close(): void {
      wrapper.unmount();
      client.clear();
      window.history.replaceState(null, '', '/');
    },
  };
}
