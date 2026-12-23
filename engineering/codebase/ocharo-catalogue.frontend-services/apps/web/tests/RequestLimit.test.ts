import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { describe, expect, it } from 'vitest';

import { usePublishedCatalogue } from '../src/application/public/UsePublishedCatalogue';
import { describeFailure } from '../src/integration/catalogue';
import type { PublishedCatalogueApi } from '../src/integration/public/PublishedCatalogueApi';
import { runInApp } from './helpers/HookHost';

/** An answer over the public limit, with the wait the API asks for. */
const limited = (retryAfter?: string) =>
  ApiFailureFactory.create(
    'http',
    new Response(null, { status: 429, headers: retryAfter === undefined ? {} : { 'Retry-After': retryAfter } }),
    { status: 429, code: 'TooManyRequests', detail: 'Too many requests. Please try again later.' },
  );
const inSeconds = 'Too many requests. Try again in 42 s.';
const inAMoment = 'Too many requests. Wait a moment and try again.';

describe('a read over the public limit', () => {
  it('says how long to wait, when the API does', () => {
    expect(describeFailure(limited('42'))).toBe(inSeconds);
    expect(describeFailure(limited())).toBe(inAMoment);
    expect(describeFailure(limited('Wed, 23 Dec 2026 16:00:00 GMT'))).toBe(inAMoment);
    expect(describeFailure(limited('0'))).toBe(inAMoment);
  });

  it('tells a reader the same, and not that the catalogue is broken', async () => {
    let answer = limited('42');
    const api = { read: async () => ResultExtensions.fail(answer) } as unknown as PublishedCatalogueApi;
    const { result: reader } = runInApp(() => usePublishedCatalogue(api));
    await reader.load('spring');
    expect(reader.error.value).toBe(inSeconds);
    expect(reader.notFound.value).toBe(false);
    answer = ApiFailureFactory.create('http', new Response(null, { status: 500 }));
    await reader.load('spring');
    expect(reader.error.value).toBe('We could not load this catalogue. Please retry.');
  });
});
