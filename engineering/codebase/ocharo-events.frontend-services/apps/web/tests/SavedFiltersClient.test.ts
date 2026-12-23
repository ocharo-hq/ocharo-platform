import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSavedFiltersClient } from '@/integration/events/SavedFiltersClient';

const ORG = '11111111-1111-4111-8111-111111111111';
const PATH = `/api/organizations/${ORG}/me/events-filters`;
const at = '2026-11-22T09:30:00Z';

const filters = { regions: ['national'], kinds: ['runway', 'market'], stages: [], cities: [], sources: [] };

interface Sent {
  readonly method: string;
  readonly url: URL;
  readonly body: unknown;
  readonly headers: Headers;
}
let sent: Sent[] = [];
/** What the stub answers next, by call; the last answer repeats. */
let answers: Array<() => Response | Promise<Response>> = [];

beforeEach(() => {
  sent = [];
  answers = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(request ? request.url : String(input), 'https://localhost');
      const text = typeof init?.body === 'string' ? init.body : '';
      sent.push({
        method: (init?.method ?? 'GET').toUpperCase(),
        url,
        body: text ? (JSON.parse(text) as unknown) : undefined,
        headers: new Headers(init?.headers),
      });
      return answers[Math.min(sent.length - 1, answers.length - 1)]!();
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const ok = (data: unknown, status = 200) => Response.json({ data }, { status });
const problem = (status: number, title = 'Problem') =>
  new Response(JSON.stringify({ title, status }), { status, headers: { 'Content-Type': 'application/problem+json' } });

describe('reading the saved filters', () => {
  it('calls GET on the person’s route in the organization and answers the set with when it was saved', async () => {
    answers = [() => ok({ filters, updatedAtUtc: at })];

    const result = await createSavedFiltersClient(ORG).read();

    expect(sent).toHaveLength(1);
    expect(sent[0]!.method).toBe('GET');
    expect(sent[0]!.url.pathname).toBe(PATH);
    expect(result.ok && result.value).toEqual({ record: { filters, updatedAtUtc: at }, revision: null });
  });

  it('answers null when nothing is saved', async () => {
    answers = [() => ok(null)];

    const result = await createSavedFiltersClient(ORG).read();

    expect(result.ok && result.value).toEqual({ record: null, revision: null });
  });

  it('reads a key the service leaves out as none, and trims and dedupes the values it sends', async () => {
    answers = [() => ok({ filters: { kinds: [' runway ', 'runway', '', 7] } })];

    const result = await createSavedFiltersClient(ORG).read();

    expect(result.ok && result.value.record).toEqual({
      filters: { regions: [], kinds: ['runway'], stages: [], cities: [], sources: [] },
      updatedAtUtc: '',
    });
  });

  it('reads the revision beside the set, 0 with nothing stored', async () => {
    answers = [
      () => Response.json({ data: null, revision: 0 }),
      () => Response.json({ data: { filters }, revision: 7 }),
    ];
    const client = createSavedFiltersClient(ORG);

    const empty = await client.read();
    const stored = await client.read();

    expect([empty.ok && empty.value.revision, stored.ok && stored.value.revision]).toEqual([0, 7]);
  });

  it('encodes the organization in the route', async () => {
    answers = [() => ok(null)];

    await createSavedFiltersClient('a b/c').read();

    expect(sent[0]!.url.pathname).toBe('/api/organizations/a%20b%2Fc/me/events-filters');
  });
});

describe('writing the saved filters', () => {
  it('calls PUT with the five keys under filters, and answers what is now saved', async () => {
    answers = [() => ok({ filters, updatedAtUtc: at })];

    const result = await createSavedFiltersClient(ORG).write(filters);

    expect(sent).toHaveLength(1);
    expect(sent[0]!.method).toBe('PUT');
    expect(sent[0]!.url.pathname).toBe(PATH);
    expect(sent[0]!.body).toEqual({ filters });
    expect(sent[0]!.headers.get('Content-Type')).toBe('application/json');
    expect(result.ok && result.value.record?.filters).toEqual(filters);
  });

  it('sends the revision the set was chosen over, and none when there is none to name', async () => {
    answers = [() => ok({ filters, updatedAtUtc: at })];
    const client = createSavedFiltersClient(ORG);

    await client.write(filters, { expectedRevision: 0 });
    await client.write(filters, { expectedRevision: null });

    expect(sent.map((call) => call.body)).toEqual([{ filters, expectedRevision: 0 }, { filters }]);
  });

  it('sends only the five keys, whatever else the caller hands it', async () => {
    answers = [() => ok({ filters, updatedAtUtc: at })];

    await createSavedFiltersClient(ORG).write({ ...filters, q: ['silk'], sort: ['added'] } as typeof filters);

    expect(Object.keys((sent[0]!.body as { filters: object }).filters).sort()).toEqual([
      'cities',
      'kinds',
      'regions',
      'sources',
      'stages',
    ]);
  });
});

describe('a failing call', () => {
  it('answers a failure with the status of the problem, for every call and every status', async () => {
    for (const status of [400, 401, 404, 500]) {
      answers = [() => problem(status)];
      const client = createSavedFiltersClient(ORG);

      const results = [await client.read(), await client.write(filters)];

      for (const result of results) {
        expect(result.ok).toBe(false);
        expect(!result.ok && result.failure.status).toBe(status);
      }
    }
  });

  it('answers a failure and never throws when the connection fails', async () => {
    answers = [
      () => {
        throw new TypeError('Failed to fetch');
      },
    ];
    const client = createSavedFiltersClient(ORG);

    const results = await Promise.all([client.read(), client.write(filters)]);

    expect(results.map((result) => result.ok)).toEqual([false, false]);
  });

  it('answers a failure and never throws for an answer of another shape', async () => {
    const client = createSavedFiltersClient(ORG);

    answers = [() => ok('not a set')];
    expect((await client.read()).ok).toBe(false);
    answers = [() => ok({ filters: 'none' })];
    expect((await client.write(filters)).ok).toBe(false);
    answers = [() => Response.json({ filters })];
    expect((await client.read()).ok).toBe(false);
    answers = [() => new Response('<html>gateway</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })];
    expect((await client.read()).ok).toBe(false);
  });
});
