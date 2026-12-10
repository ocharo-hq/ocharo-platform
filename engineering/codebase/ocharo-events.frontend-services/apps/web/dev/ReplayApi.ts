import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import type { TrackedEventModel, TrackingModel } from '@wow-two-beta/fe-events/contracts';
import {
  buildFacets,
  buildSummary,
  filterTracking,
  pageTracking,
  parseSummaryQuery,
  parseTrackingQuery,
  sortTracking,
  type ReplayCatalog,
} from './ReplayQuery';

/**
 * Replay mode (`pnpm dev:replay`): the dev server answers the whole `/api` surface the app calls from a snapshot of the
 * dev API's real responses, so the layout can be worked on with real events, no backend and no sign-in. Reads only: the
 * list, facets and summary are computed over the snapshot (`ReplayQuery.ts`), the session is synthetic, every write
 * answers 403 except two that are kept in memory: the one that saves the person's filters (`savedFilters`) and the
 * tracking writes the feed's Favorites star sends (`trackingWrites`).
 */

/** What the snapshot folder holds, read once when the server starts. */
interface ReplaySnapshot {
  readonly organizationId: string;
  readonly items: readonly TrackedEventModel[];
  readonly catalogSlug: string;
  readonly catalog: ReplayCatalog;
  /** The workflow route's recorded answer: a problem body and its status. */
  readonly workflow: { readonly status: number; readonly body: unknown };
  readonly runtimeConfig: unknown;
  readonly systemStatus: unknown;
}

/** Ocharo's two lost stages (`statusClasses` in `src/domain/events/Events.ts`): the summary's deadlines skip them. */
const lostStages: readonly string[] = ['skipped', 'rejected'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The five keys of the person's saved events filters (`src/domain/events/SavedFilters.ts`), each a list of text. */
const savedFilterKeys = ['regions', 'kinds', 'stages', 'cities', 'sources'] as const;
/** What the saved-filters route answers: the five keys and when they were saved. */
interface SavedFiltersRecord {
  readonly filters: Readonly<Record<(typeof savedFilterKeys)[number], readonly string[]>>;
  readonly updatedAtUtc: string;
}
/**
 * The saved filters of the replay's one synthetic user, by organization (lower-case id): a module-level map, so they live
 * as long as the dev server runs and are forgotten when it restarts. Nothing is written to disk.
 */
const savedFilters = new Map<string, SavedFiltersRecord>();
/** The most a saved-filters body may be, in bytes, and the most values a key may hold: the replay stays a dev tool. */
const savedFiltersBodyLimit = 64 * 1024;
const savedFiltersValueLimit = 50;
/**
 * The tracking written since the server started, by event (lower-case id). A
 * module-level map, so a stage survives a page reload and is forgotten when the dev server restarts; the snapshot on
 * disk is never changed. Every tracking read answers the snapshot with these laid over it (`trackedItems`).
 */
const trackingWrites = new Map<string, TrackingModel>();
const trackingPriorities: readonly string[] = ['high', 'normal', 'low'];
const identifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const folderHint = 'See apps/web/dev/dev.md.';

function readJson(dir: string, name: string): unknown {
  const file = join(dir, name);
  if (!existsSync(file)) throw new Error(`Replay mode needs ${name} in ${dir}. ${folderHint}`);
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

/** The `value` of each entry of a facet list, in the order the service listed them. */
function facetValues(facets: Record<string, unknown>, key: string): string[] {
  const list = facets[key];
  if (!Array.isArray(list)) throw new Error(`Replay mode: facets-0.json lists no "${key}". ${folderHint}`);
  return list.flatMap((entry: unknown) => (isRecord(entry) && typeof entry.value === 'string' ? [entry.value] : []));
}

function loadSnapshot(dir: string): ReplaySnapshot {
  const replay = readJson(dir, 'replay.json');
  const organizationId = isRecord(replay) ? replay.organizationId : undefined;
  if (typeof organizationId !== 'string' || !identifier.test(organizationId))
    throw new Error(
      `Replay mode needs replay.json in ${dir} with {"organizationId": "<the organization's id>"}. ${folderHint}`,
    );

  const tracking = readJson(dir, 'tracking-all.json');
  const page = isRecord(tracking) && isRecord(tracking.data) ? tracking.data : undefined;
  const listed: unknown = page?.items;
  const items: readonly unknown[] = Array.isArray(listed) ? listed : [];
  if (items.length === 0 || !items.every((item) => isRecord(item) && isRecord(item.event)))
    throw new Error(`Replay mode: tracking-all.json holds no events. ${folderHint}`);
  const events = items as readonly TrackedEventModel[];

  const facets = readJson(dir, 'facets-0.json');
  const counted = isRecord(facets) && isRecord(facets.data) ? facets.data : undefined;
  if (!counted) throw new Error(`Replay mode: facets-0.json is not a facets answer. ${folderHint}`);
  const stages = facetValues(counted, 'stages');
  const defaultStage = stages[0];
  if (defaultStage === undefined) throw new Error(`Replay mode: facets-0.json lists no stages. ${folderHint}`);

  const workflow = readJson(dir, 'workflow.json');
  return {
    organizationId,
    items: events,
    catalogSlug: events[0]!.event.catalog,
    catalog: { kinds: facetValues(counted, 'kinds'), stages, defaultStage, lostStages },
    workflow: {
      status: isRecord(workflow) && typeof workflow.status === 'number' ? workflow.status : 404,
      body: workflow,
    },
    runtimeConfig: readJson(dir, 'runtime-config.json'),
    systemStatus: readJson(dir, 'system-status.json'),
  };
}

/** The signed-in session the replay serves: a synthetic reviewer of the snapshot's organization who reads and tracks. */
function replaySession(organizationId: string): Record<string, unknown> {
  return {
    isAuthenticated: true,
    person: { sub: 'replay-reviewer', name: 'Replay Reviewer', picture: null, email: null, phoneNumber: null },
    organization: { id: organizationId, name: 'Replay Organization', role: 'editor', slug: 'replay-organization' },
    permissions: ['events:read', 'events:track'],
    csrfToken: 'replay-csrf-token',
    expiresAt: '2099-01-01T00:00:00Z',
  };
}

function send(response: ServerResponse, status: number, body: unknown, contentType = 'application/json'): void {
  response.writeHead(status, { 'Content-Type': `${contentType}; charset=utf-8`, 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

/** Answers a structured API failure, shaped as the service's problem bodies. */
function sendProblem(response: ServerResponse, instance: string, status: number, title: string, detail?: string): void {
  const requestId = randomUUID();
  send(
    response,
    status,
    {
      type: 'about:blank',
      title,
      status,
      ...(detail ? { detail } : {}),
      code: title.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      instance,
      requestId,
      traceId: requestId,
    },
    'application/problem+json',
  );
}

function redirect(response: ServerResponse, location: string): void {
  response.writeHead(302, { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  response.end();
}

/** Whether `target` is a same-origin path, as the SDK's sign-in accepts a return address. */
const isLocalPath = (target: string): boolean =>
  target.startsWith('/') &&
  !target.startsWith('//') &&
  ![...target].some((character) => character === '\\' || character.charCodeAt(0) < 32);

/** An image's own address when it is an absolute https one; the stored-image route sends the browser there. */
function httpsAddress(value: string): string | null {
  try {
    const address = new URL(value);
    return address.protocol === 'https:' ? address.href : null;
  } catch {
    return null;
  }
}

function decodedSegments(pathname: string): string[] | null {
  try {
    return pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
}

/** The saved-filters route's own address: `organizations/{orgId}/me/events-filters`. */
const isSavedFiltersRoute = (parts: readonly string[]): boolean =>
  parts.length === 5 && parts[1] === 'organizations' && parts[3] === 'me' && parts[4] === 'events-filters';

/** The body of a request as JSON, or `undefined` when it is too large, not JSON or empty. */
async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const part = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    size += part.length;
    if (size > savedFiltersBodyLimit) return undefined;
    chunks.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/** The saved choices a PUT body holds: `{ "filters": { … } }` with each of the five keys a list of text (one left out is none); `null` for any other shape. */
function parseSavedFilters(body: unknown): SavedFiltersRecord['filters'] | null {
  if (!isRecord(body) || !isRecord(body.filters)) return null;
  const filters: Record<string, string[]> = {};
  for (const key of savedFilterKeys) {
    const listed = body.filters[key];
    if (listed === undefined || listed === null) {
      filters[key] = [];
      continue;
    }
    if (!Array.isArray(listed) || !listed.every((value) => typeof value === 'string')) return null;
    const values = [...new Set(listed.map((value: string) => value.trim()).filter((value) => value !== ''))];
    if (values.length > savedFiltersValueLimit) return null;
    filters[key] = values;
  }
  return filters as unknown as SavedFiltersRecord['filters'];
}

/**
 * Serves the person's saved events filters (`organizations/{orgId}/me/events-filters`) from memory: `GET` answers the
 * saved set or `{ "data": null }`, `PUT { "filters": { … } }` replaces it and answers it, `DELETE` removes it (204).
 * Another organization is a 404, as the other routes answer.
 */
async function handleSavedFilters(
  snapshot: ReplaySnapshot,
  parts: readonly string[],
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<void> {
  if (parts[2]?.toLowerCase() !== snapshot.organizationId.toLowerCase())
    return sendProblem(response, url.pathname, 404, 'Not Found');
  const organization = snapshot.organizationId.toLowerCase();
  if (request.method === 'GET') return send(response, 200, { data: savedFilters.get(organization) ?? null });
  if (request.method === 'PUT') {
    const filters = parseSavedFilters(await readJsonBody(request));
    if (!filters)
      return sendProblem(
        response,
        url.pathname,
        400,
        'Bad Request',
        'The body must be {"filters": {…}} with each of regions, kinds, stages, cities and sources a list of text',
      );
    const record: SavedFiltersRecord = { filters, updatedAtUtc: new Date().toISOString() };
    savedFilters.set(organization, record);
    return send(response, 200, { data: record });
  }
  if (request.method === 'DELETE') {
    savedFilters.delete(organization);
    response.writeHead(204, { 'Cache-Control': 'no-store' });
    response.end();
    return;
  }
  return sendProblem(response, url.pathname, 405, 'Method Not Allowed');
}

/** The snapshot's events with the tracking written since the server started in place of the recorded one. */
function trackedItems(snapshot: ReplaySnapshot): readonly TrackedEventModel[] {
  if (trackingWrites.size === 0) return snapshot.items;
  return snapshot.items.map((item) => {
    const written = trackingWrites.get(item.event.id.toLowerCase());
    return written ? { ...item, tracking: written } : item;
  });
}

/** The tracking write's own address after `events-api`: `api/events/v1/catalogs/{catalog}/tracking/{eventId}`. */
const isTrackingWriteRoute = (parts: readonly string[]): boolean =>
  parts.length === 11 &&
  parts[1] === 'organizations' &&
  parts[3] === 'events-api' &&
  parts[4] === 'api' &&
  parts[5] === 'events' &&
  parts[6] === 'v1' &&
  parts[7] === 'catalogs' &&
  parts[9] === 'tracking' &&
  identifier.test(parts[10] ?? '');

/**
 * Answers the tracking write the feed sends (`PUT …/catalogs/{catalog}/tracking/{eventId}` with a `TrackingSpec`) as the
 * contract says, and keeps the result in memory: `{ "data": TrackingModel }` with the next revision. The stage must be
 * one of the workflow's; `expectedRevision` must be the revision the event's tracking has now (`null` for none), else a
 * 409, as the service answers a stale write. Another organization, catalog or event is a 404; another method stays 403.
 */
async function handleTrackingWrite(
  snapshot: ReplaySnapshot,
  parts: readonly string[],
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<void> {
  const missing = () => sendProblem(response, url.pathname, 404, 'Not Found');
  if (parts[2]?.toLowerCase() !== snapshot.organizationId.toLowerCase() || parts[8] !== snapshot.catalogSlug)
    return missing();
  const eventId = parts[10]!.toLowerCase();
  const item = trackedItems(snapshot).find((entry) => entry.event.id.toLowerCase() === eventId);
  if (!item) return missing();
  const invalid = (detail: string) => sendProblem(response, url.pathname, 400, 'Bad Request', detail);
  const spec = await readJsonBody(request);
  if (!isRecord(spec)) return invalid('The body must be a tracking spec');
  if (typeof spec.stage !== 'string' || !snapshot.catalog.stages.includes(spec.stage))
    return invalid("The stage must be one of the workflow's stages");
  if (spec.priority !== undefined && !(typeof spec.priority === 'string' && trackingPriorities.includes(spec.priority)))
    return invalid('The priority must be high, normal or low');
  const current = item.tracking ?? null;
  if ((spec.expectedRevision ?? null) !== (current?.revision ?? null))
    return sendProblem(response, url.pathname, 409, 'Conflict', 'The tracking changed since it was read');
  const now = new Date().toISOString();
  const written = {
    id: current?.id ?? randomUUID(),
    eventId: item.event.id,
    stage: spec.stage,
    priority: spec.priority ?? current?.priority ?? 'normal',
    assignee: typeof spec.assignee === 'string' ? spec.assignee : null,
    notes: typeof spec.notes === 'string' ? spec.notes : '',
    ...(spec.fields !== undefined ? { fields: spec.fields } : {}),
    references: Array.isArray(spec.references) ? spec.references : [],
    revision: (current?.revision ?? 0) + 1,
    createdAtUtc: current?.createdAtUtc ?? now,
    updatedAtUtc: now,
  } as TrackingModel;
  trackingWrites.set(eventId, written);
  return send(response, 200, { data: written });
}

/** Serves the mirrored Events routes (`…/events-api/api/events/v1/…`); `parts` follow `events-api`. */
function handleEvents(
  snapshot: ReplaySnapshot,
  parts: readonly string[],
  url: URL,
  today: string,
  response: ServerResponse,
): void {
  const missing = () => sendProblem(response, url.pathname, 404, 'Not Found');
  if (parts[0] !== 'api' || parts[1] !== 'events' || parts[2] !== 'v1') return missing();
  /** The events with the tracking written in this run: every tracking read below answers from these. */
  const items = trackedItems(snapshot);
  const [area, ...rest] = parts.slice(3);
  if (area === 'workflow' && rest.length === 0)
    return send(response, snapshot.workflow.status, snapshot.workflow.body, 'application/problem+json');
  const [slug, resource, ...tail] = rest;
  if (area !== 'catalogs' || slug !== snapshot.catalogSlug) return missing();
  const find = (id: string | undefined) => items.find((item) => item.event.id.toLowerCase() === id?.toLowerCase());

  if (resource === 'tracking') {
    const [next, ...after] = tail;
    if (next === undefined) {
      const query = parseTrackingQuery(url.searchParams);
      if (!query.ok) return sendProblem(response, url.pathname, 400, 'Bad Request', query.detail);
      const sort = query.value.sort ?? 'starts';
      const page = pageTracking(
        sortTracking(filterTracking(items, query.value, snapshot.catalog, today), sort, today),
        sort,
        query.value.cursor,
        query.value.limit,
      );
      if (!page.ok) return sendProblem(response, url.pathname, 400, 'Bad Request', page.detail);
      return send(response, 200, {
        data: { items: page.value.items, ...(page.value.nextCursor ? { nextCursor: page.value.nextCursor } : {}) },
      });
    }
    if (next === 'facets' && after.length === 0) {
      const query = parseTrackingQuery(url.searchParams);
      if (!query.ok) return sendProblem(response, url.pathname, 400, 'Bad Request', query.detail);
      return send(response, 200, { data: buildFacets(items, query.value, snapshot.catalog, today) });
    }
    if (next === 'summary' && after.length === 0) {
      const query = parseSummaryQuery(url.searchParams, today);
      if (!query.ok) return sendProblem(response, url.pathname, 400, 'Bad Request', query.detail);
      return send(response, 200, {
        data: buildSummary(items, snapshot.catalog, query.value.today, query.value.deadlineKinds),
      });
    }
    const item = find(next);
    if (!item) return missing();
    if (after.length === 0) return send(response, 200, { data: item });
    if (after.length === 1 && after[0] === 'history') return send(response, 200, { data: [] });
    return missing();
  }

  if (resource === 'events') {
    const [id, images, index, ...extra] = tail;
    const item = find(id);
    if (!item) return missing();
    if (images === undefined) return send(response, 200, { data: item.event });
    if (images === 'images' && index !== undefined && /^\d+$/.test(index) && extra.length === 0) {
      const target = httpsAddress(item.event.facts.images?.[Number(index)]?.url ?? '');
      return target ? redirect(response, target) : missing();
    }
  }
  return missing();
}

/** Answers one `/api` request: reads from the snapshot, the saved filters and the tracking writes from memory, every other method refused. */
async function handle(
  snapshot: ReplaySnapshot,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<void> {
  const parts = decodedSegments(url.pathname);
  if (parts && isSavedFiltersRoute(parts)) return handleSavedFilters(snapshot, parts, request, response, url);
  if (parts && request.method === 'PUT' && isTrackingWriteRoute(parts))
    return handleTrackingWrite(snapshot, parts, request, response, url);
  if (request.method !== 'GET') return sendProblem(response, url.pathname, 403, 'Replay mode is read-only');
  if (parts === null) return sendProblem(response, url.pathname, 400, 'Bad Request', 'The address is not valid');
  const today = new Date().toISOString().slice(0, 10);
  const route = parts.slice(1).join('/');

  if (route === 'runtime-config') return send(response, 200, snapshot.runtimeConfig);
  if (route === 'system/status') return send(response, 200, snapshot.systemStatus);
  if (route === 'identity/session') return send(response, 200, { data: replaySession(snapshot.organizationId) });
  if (route === 'identity/sign-in') {
    // Always signed in: sign-in only returns to where the person came from.
    const returnUrl = url.searchParams.get('returnUrl') ?? '/';
    return redirect(response, isLocalPath(returnUrl) ? returnUrl : '/');
  }
  if (parts[1] === 'organizations' && parts[3] === 'events-api') {
    if (parts[2]?.toLowerCase() !== snapshot.organizationId.toLowerCase())
      return sendProblem(response, url.pathname, 404, 'Not Found');
    return handleEvents(snapshot, parts.slice(4), url, today, response);
  }
  return sendProblem(response, url.pathname, 404, 'Not Found');
}

/** The replay's Vite plugin: a dev-server middleware on `/api` over the snapshot in `dir`, never part of a build. */
export function replayApi(options: { readonly dir: string }): Plugin {
  return {
    name: 'ocharo-events-replay-api',
    apply: 'serve',
    configureServer(server) {
      const snapshot = loadSnapshot(options.dir);
      server.config.logger.info(
        `  Replay mode: ${snapshot.items.length} events from the snapshot; /api is answered here, read only (saved filters and tracking writes live in memory).`,
      );
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'https://localhost');
        if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return next();
        handle(snapshot, request, response, url).catch((error: unknown) => {
          server.config.logger.error(`Replay mode: ${error instanceof Error ? error.message : String(error)}`);
          if (!response.headersSent) sendProblem(response, url.pathname, 500, 'Internal Server Error');
        });
      });
    },
  };
}
