import { vi } from 'vitest';

import type { Guide, TrendVideo } from '../../src/domain/trends/Trends';

/** A signed-in editor of the one organization. */
export const EditorSession = {
  isAuthenticated: true,
  person: { sub: 'editor-sub', name: 'Editor', picture: null, email: null, phoneNumber: null },
  organization: { id: 'b8c672a6-c2e4-4516-82ad-5b178e71ace1', name: 'Ocharo', role: 'owner', slug: 'ocharo' },
  permissions: ['trends:edit'],
  csrfToken: 'csrf-token',
  expiresAt: '2099-01-01T00:00:00Z',
};

/** Another person of the same organization. */
export const OtherSession = {
  ...EditorSession,
  person: { ...EditorSession.person, sub: 'other-sub', name: 'Other' },
};

/** The session route's answer without a session. */
export const SignedOutSession = { isAuthenticated: false };

/** An unreviewed short with the id `v{number}`. */
export function video(number: number, patch: Partial<TrendVideo> = {}): TrendVideo {
  return {
    id: `v${number}`,
    title: `Video ${number}`,
    url: `https://www.youtube.com/shorts/video${String(number).padStart(6, '0')}`,
    creator: 'Creator',
    format: 'short',
    status: 'unreviewed',
    note: '',
    updatedAt: null,
    reviewer: null,
    ...patch,
  };
}

/** A published guide with one example and one frame. */
export function guide(slug: string, patch: Partial<Guide> = {}): Guide {
  return {
    slug,
    title: `Guide ${slug}`,
    kind: 'trend',
    summary: `About ${slug}.`,
    steps: ['Turn'],
    examples: [{ title: 'Example', url: 'https://youtu.be/abcdefghijk', startSeconds: 65 }],
    storyboard: [{ image: `${slug}/frame-1.png`, caption: 'Start' }],
    ...patch,
  };
}

/** The routes a test can fail or hold. */
export type ServerRoute = 'session' | 'guides' | 'videos' | 'save';

/** One request the app sent. */
export interface ServerRequest {
  readonly route: ServerRoute;
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly headers: Headers;
}

/** Stubs `fetch` with an in-memory Trends API behind the session it holds. */
export function serveTrends(initial: { videos?: TrendVideo[]; guides?: Guide[] } = {}) {
  const held = new Map<ServerRoute, Promise<void>>();
  const once = new Set<ServerRoute>();
  let versions = 0;
  const server = {
    session: EditorSession as Record<string, unknown>,
    videos: initial.videos ?? [video(1), video(2), video(3)],
    guides: initial.guides ?? [guide('spin'), guide('match-cut', { kind: 'transition' })],
    failures: new Map<ServerRoute, number>(),
    requests: [] as ServerRequest[],
    /** The requests one route received. */
    sent: (route: ServerRoute) => server.requests.filter((request) => request.route === route),
    /** Changes a stored video and its version, as another reviewer's save would. */
    write(id: string, patch: Partial<TrendVideo>) {
      const updatedAt = new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++versions)).toISOString();
      const reviewer = { subject: 'other-sub', name: null };
      server.videos = server.videos.map((current) =>
        current.id === id ? { ...current, updatedAt, reviewer, ...patch } : current,
      );
    },
    /** Holds only the route's next answer until the returned function runs. */
    holdNext(route: ServerRoute) {
      once.add(route);
      return server.hold(route);
    },
    /** Holds the route's answers until the returned function runs. */
    hold(route: ServerRoute) {
      let release = () => {};
      held.set(route, new Promise<void>((resolve) => (release = resolve)));
      return () => {
        held.delete(route);
        release();
      };
    },
  };

  const problem = (status: number, more: Record<string, unknown> = {}) =>
    Response.json(
      { title: 'Refused', status, ...more },
      { status, headers: { 'Content-Type': 'application/problem+json' } },
    );

  function answer(request: ServerRequest): Response {
    const failure = server.failures.get(request.route);
    if (failure) return problem(failure);
    if (request.route === 'session') return Response.json({ data: server.session });
    if (request.route === 'guides') return Response.json(server.guides);
    if (server.session.isAuthenticated !== true) return problem(401);
    if (request.route === 'videos') return Response.json(server.videos);
    const id = decodeURIComponent(request.path.split('/').at(-1)!);
    const stored = server.videos.find((current) => current.id === id);
    const body = request.body as Partial<TrendVideo>;
    if (!stored) return problem(404);
    if (!('updatedAt' in body)) return problem(400, { code: 'Validation' });
    if (body.updatedAt !== stored.updatedAt) return problem(409, { code: 'Conflict', current: stored });
    const person = server.session.person as typeof EditorSession.person;
    server.write(id, { status: body.status, note: body.note, reviewer: { subject: person.sub, name: person.name } });
    return Response.json(server.videos.find((current) => current.id === id));
  }

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input instanceof Request ? input.url : input);
      const path = new URL(url, 'https://localhost').pathname;
      const method = init.method ?? 'GET';
      const route: ServerRoute | undefined =
        path === '/api/identity/session'
          ? 'session'
          : path === '/api/trends/public/guides'
            ? 'guides'
            : path === '/api/trends/review/videos'
              ? 'videos'
              : path.startsWith('/api/trends/review/videos/') && method === 'PUT'
                ? 'save'
                : undefined;
      if (path === '/api/identity/sign-out')
        return Response.json({ data: { endSessionUrl: 'https://identity.example.test/connect/endsession' } });
      if (!route) return problem(404);
      const request: ServerRequest = {
        route,
        method,
        path,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        headers: new Headers(init.headers),
      };
      server.requests.push(request);
      const response = answer(request);
      const wait = held.get(route);
      if (once.delete(route)) held.delete(route);
      await wait;
      return response;
    }),
  );
  return server;
}
