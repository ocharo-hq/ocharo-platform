import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { vi } from 'vitest';
import { queryPlugin } from '@wod-sdk-beta/fe/query';
import { RouterHistoryMode } from '@wod-sdk-beta/fe/router';

import AppRoot from '@/bootstrap/AppRoot.vue';
import { createEventsQueryClient } from '@/bootstrap/EventsQueryClient';
import { createEventsRouter } from '@/bootstrap/EventsRouter';
import { ocharoWorkflowSpec } from '@/domain/common/OcharoWorkflow';

import { EditorSession, OrganizationId, stubViewport } from './EventsApp';

export const FeedPath = `/organizations/${OrganizationId}/events`;
export const CalendarPath = `/organizations/${OrganizationId}/calendar`;
export const SavedPath = `/api/organizations/${OrganizationId}/me/events-filters`;
const EventsApi = `/api/organizations/${OrganizationId}/events-api/api/events/v1`;
const Catalog = `${EventsApi}/catalogs/ocharo-fashion`;
const at = '2026-10-01T00:00:00Z';

/** An event's id from a small number. */
export const eventId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface ServedTracking {
  readonly stage: string;
  readonly revision: number;
  readonly notes?: string;
}
export interface ServedEvent {
  readonly id: string;
  readonly title: string;
  readonly day: string;
  readonly kind: string;
  readonly city: string;
  readonly publishedAtUtc: string;
  tracking: ServedTracking | null;
}
/** A trade fair in Tashkent on `day`, tracked at `stage` when one is given. */
export function served(
  n: number,
  title: string,
  day: string,
  stage: string | null = null,
  facts: Partial<Pick<ServedEvent, 'kind' | 'city' | 'publishedAtUtc'>> = {},
): ServedEvent {
  return {
    id: eventId(n),
    title,
    day,
    kind: 'trade-fair',
    city: 'Tashkent',
    publishedAtUtc: at,
    ...facts,
    tracking: stage ? { stage, revision: 3, notes: `Note ${n}` } : null,
  };
}

export type SavedSet = Record<'regions' | 'kinds' | 'stages' | 'cities' | 'sources', string[]>;
export const savedSet = (chosen: Partial<SavedSet> = {}): SavedSet => ({
  regions: [],
  kinds: [],
  stages: [],
  cities: [],
  sources: [],
  ...chosen,
});

export interface Call {
  readonly method: string;
  readonly url: URL;
  readonly body: unknown;
}
type Answer = Response | void;

const eventOf = (entry: ServedEvent) => ({
  id: entry.id,
  catalog: 'ocharo-fashion',
  facts: {
    title: { en: entry.title },
    kind: entry.kind,
    place: { city: entry.city, country: 'UZ' },
    starts: { value: entry.day, precision: 'day' },
  },
  review: 'published',
  sources: [],
  revision: 1,
  createdAtUtc: at,
  updatedAtUtc: at,
  publishedAtUtc: entry.publishedAtUtc,
});
const trackingOf = ({ id, tracking }: ServedEvent) =>
  tracking && {
    id: `tracking-${id}`,
    eventId: id,
    priority: 'normal',
    references: [],
    createdAtUtc: at,
    updatedAtUtc: at,
    ...tracking,
  };

/** A refusal of the Events mirror, as its problem body reads. */
export const refusal = (status: number, code = 'ExternalRejected') =>
  Response.json(
    { title: code, status, code, detail: 'WoD Events refused.' },
    { status, headers: { 'content-type': 'application/problem+json' } },
  );

/** A promise a test settles when it chooses. */
export function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
}

/** A stateful stand-in for the Events backend: tracking writes check the revision and saved filters are kept. */
export class EventsServer {
  events: ServedEvent[] = [];
  saved: SavedSet | null = null;
  session: Record<string, unknown> = EditorSession;
  calls: Call[] = [];
  /** Answers in the server's place, or holds a call; nothing returned lets it through. */
  intercept: (call: Call) => Answer | Promise<Answer> = () => {};

  readonly savedWrites = () =>
    this.calls
      .filter((call) => call.method === 'PUT' && call.url.pathname === SavedPath)
      .map((call) => (call.body as { filters: SavedSet }).filters);
  readonly trackingWrites = () =>
    this.calls
      .filter((call) => call.method === 'PUT' && call.url.pathname.startsWith(`${Catalog}/tracking/`))
      .map((call) => ({
        id: call.url.pathname.split('/').at(-1)!,
        ...(call.body as { stage: string; expectedRevision: number | null }),
      }));
  readonly lists = () =>
    this.calls.filter((call) => call.method === 'GET' && call.url.pathname === `${Catalog}/tracking`);
  readonly stageOf = (n: number) => this.events.find((entry) => entry.id === eventId(n))?.tracking?.stage;
  /** Moves an event as a teammate would, at a newer revision. */
  readonly move = (n: number, stage: string, revision = 9) => {
    this.events.find((entry) => entry.id === eventId(n))!.tracking = { stage, revision, notes: 'A teammate’s' };
  };

  handle({ method, url, body }: Call): Response {
    const path = url.pathname;
    const ok = (data: unknown) => Response.json({ data });
    const missing = () => Response.json({ title: 'Not found' }, { status: 404 });
    if (path === '/api/runtime-config') return Response.json({});
    if (path === '/api/system/status')
      return Response.json({ service: 'OcharoEvents', status: 'live', version: '0.1.4+8f2c1d9e4b7a' });
    if (path === '/api/identity/session') return ok(this.session);
    if (path === SavedPath) {
      if (method === 'PUT') this.saved = (body as { filters: SavedSet }).filters;
      return ok(this.saved && { filters: this.saved, updatedAtUtc: at });
    }
    if (path === `${EventsApi}/workflow`) return ok({ ...ocharoWorkflowSpec(), revision: 1 });
    if (path === `${Catalog}/tracking/summary`) return ok({ byStage: {}, untracked: 0, upcomingDeadlines: [] });
    if (path === `${Catalog}/tracking/facets`) return ok(this.facets(url.searchParams));
    if (path === `${Catalog}/tracking`) return ok(this.page(url.searchParams));
    const [, route, id] = path.match(/\/(tracking|events)\/([0-9a-f-]{36})$/) ?? [];
    const entry = this.events.find((event) => event.id === id);
    if (!entry) return missing();
    if (method === 'GET') return ok(route === 'events' ? eventOf(entry) : { event: eventOf(entry), tracking: null });
    const { expectedRevision, ...tracking } = body as ServedTracking & { expectedRevision: number | null };
    if ((entry.tracking?.revision ?? null) !== expectedRevision) return refusal(409, 'Conflict');
    entry.tracking = { ...tracking, revision: (expectedRevision ?? 0) + 1 };
    return ok(trackingOf(entry));
  }

  private matching(query: URLSearchParams): ServedEvent[] {
    const named = (key: string, value: string) => !query.getAll(key).length || query.getAll(key).includes(value);
    return this.events.filter((entry) => {
      const stage = entry.tracking?.stage ?? 'candidate';
      return (
        named('stages', stage) &&
        !query.getAll('excludeStages').includes(stage) &&
        named('kinds', entry.kind) &&
        named('cities', entry.city.toLowerCase()) &&
        entry.day >= (query.get('from') ?? '') &&
        entry.day <= (query.get('to') ?? '9999')
      );
    });
  }
  private page(query: URLSearchParams) {
    const matching = this.matching(query);
    if (query.get('sort') === 'added') matching.sort((a, b) => b.publishedAtUtc.localeCompare(a.publishedAtUtc));
    const start = Number(query.get('cursor') ?? 0);
    const end = start + Number(query.get('limit') ?? 50);
    return {
      items: matching.slice(start, end).map((entry) => ({ event: eventOf(entry), tracking: trackingOf(entry) })),
      nextCursor: end < matching.length ? String(end) : null,
    };
  }
  private facets(query: URLSearchParams) {
    const matching = this.matching(query);
    const tally = (valueOf: (entry: ServedEvent) => string) =>
      [...new Set(matching.map(valueOf))].map((value) => ({
        value,
        count: matching.filter((entry) => valueOf(entry) === value).length,
      }));
    return {
      total: matching.length,
      countries: tally(() => 'UZ'),
      cities: tally((entry) => entry.city.toLowerCase()),
      kinds: tally((entry) => entry.kind),
      stages: tally((entry) => entry.tracking?.stage ?? 'candidate'),
      priorities: [],
      sources: [],
      openDeadline: { before: '2026-11-07', count: 0 },
    };
  }

  /** Answers `fetch` in the page; an aborted call rejects as the browser's does. */
  install(): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = input instanceof Request ? input : null;
        const text = request ? await request.clone().text() : typeof init?.body === 'string' ? init.body : '';
        const call: Call = {
          method: (request?.method ?? init?.method ?? 'GET').toUpperCase(),
          url: new URL(request ? request.url : String(input), 'https://localhost'),
          body: text ? JSON.parse(text) : undefined,
        };
        this.calls.push(call);
        const signal = init?.signal ?? request?.signal;
        const aborted = new Promise<never>((_, reject) =>
          signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
        );
        const answered = Promise.resolve(this.intercept(call)).then((answer) => answer ?? this.handle(call));
        return Promise.race([answered, aborted]);
      }),
    );
  }
}

/** Lets the app settle: its promises, its timers of up to `ms`, and what they start. */
export async function settle(ms = 30): Promise<void> {
  for (let step = 0; step < 3; step += 1) {
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, ms / 3));
  }
  await flushPromises();
}

/** Opens the whole app at `path` over the browser's own history, so back and forward are real. */
export async function openEvents(path: string) {
  stubViewport(1440);
  window.history.replaceState(null, '', path);
  const router = createEventsRouter({ history: RouterHistoryMode.Browser });
  const wrapper: VueWrapper = mount(AppRoot, {
    attachTo: document.body,
    global: { plugins: [router, queryPlugin(createEventsQueryClient())] },
  });
  await router.isReady();
  await settle();
  return { wrapper, router };
}
