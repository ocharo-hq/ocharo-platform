import { describe, expect, it } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';

import { failureDetail, failureMessage } from '@/application/common/hooks/UseAccess';

const refused = (status: number, problem: Record<string, unknown> | null = null) =>
  ApiFailureFactory.create('http', { status, headers: new Headers() }, problem);

describe('request failure messages', () => {
  it.each([400, 404, 413, 415, 422, 429])('shows the reason the server authored for a %i', (status) => {
    const failure = refused(status, { title: 'Refused', detail: '  Images must contain 1 byte to 5 MiB. ' });
    expect(failureDetail(failure)).toBe('Images must contain 1 byte to 5 MiB.');
    expect(failureMessage(failure)).toBe('Images must contain 1 byte to 5 MiB.');
  });

  it('keeps the reassurance about edits beside a conflict reason', () => {
    expect(failureMessage(refused(409, { detail: 'That public brand slug is already in use.' }))).toBe(
      'That public brand slug is already in use. Your edits are still here.',
    );
    expect(failureMessage(refused(409))).toContain('This record changed. Your edits are still here.');
  });

  it.each([
    ['an access refusal', refused(403, { detail: 'Owner approval is required.' }), 'This action is not permitted'],
    ['an expired session', refused(401, { detail: 'Authentication required' }), 'Your session is no longer valid'],
    ['a server failure', refused(500, { detail: 'Npgsql: connection refused' }), 'could not complete this request'],
    ['a reason too long to be one', refused(400, { detail: 'x'.repeat(301) }), 'Check the entered values'],
    ['a bare status title', refused(400, { title: 'Bad Request' }), 'Check the entered values'],
    [
      'framework field diagnostics',
      refused(400, { errors: { $: ['The JSON value could not be converted.'] } }),
      'Check the entered values',
    ],
    ['a detail that is not text', refused(400, { detail: { sql: 'select 1' } }), 'Check the entered values'],
  ])('keeps the product wording for %s', (_name, failure, message) => {
    expect(failureDetail(failure)).toBeNull();
    expect(failureMessage(failure)).toContain(message);
  });

  it('removes control and bidirectional characters from a reason', () => {
    expect(failureMessage(refused(400, { detail: 'Choose a \u202Ebrand.\u0007' }))).toBe('Choose a brand.');
  });
});
