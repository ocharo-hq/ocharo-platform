import { ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useCommerce } from '@/application/common/hooks/UseCommerce';
import { initialCommerce } from '@/domain/common/models/Commerce';

const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));

/** Holds each read until the test answers it, in order. */
let answers: ((revision: number) => void)[];
let signals: AbortSignal[];
beforeEach(() => {
  answers = [];
  signals = [];
  api.get.mockImplementation((_organization: string, _brand: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise((resolve) => {
      answers.push((revision) => resolve(ResultExtensions.ok({ revision })));
    });
  });
});
const session = () => ({ session: ref({ csrfToken: 'token' }) }) as unknown as AccessControls;
const read = (access: AccessControls, brand = 'brand', controller = new AbortController()) =>
  useCommerce(access).get('org', brand, controller.signal);

describe('the shared commerce read', () => {
  it('sends one request for panels that open together, and gives each of them the answer', async () => {
    const access = session();
    const reads = [read(access), read(access), read(access)];

    expect(api.get).toHaveBeenCalledTimes(1);
    answers[0]!(4);
    expect(await Promise.all(reads)).toEqual(Array(3).fill(ResultExtensions.ok({ revision: 4 })));
  });

  it('reads again once the first answer is in, so a refresh is never an old copy', async () => {
    const access = session();
    const first = read(access);
    answers[0]!(4);
    await first;

    const second = read(access);
    expect(api.get).toHaveBeenCalledTimes(2);
    answers[1]!(5);
    expect(await second).toEqual(ResultExtensions.ok({ revision: 5 }));
  });

  it('keeps brands and sessions apart', () => {
    const access = session();
    void read(access, 'brand');
    void read(access, 'other');
    void read(session(), 'brand');
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('goes on while one panel still waits, and stops when the last one leaves', async () => {
    const access = session();
    const closing = new AbortController();
    const staying = new AbortController();
    void read(access, 'brand', closing);
    void read(access, 'brand', staying);

    closing.abort();
    expect(signals[0]!.aborted).toBe(false);
    staying.abort();
    expect(signals[0]!.aborted).toBe(true);
    void read(access);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('never answers a read made after a save with one that started before it', async () => {
    const access = session();
    void read(access);
    api.save.mockResolvedValue(ResultExtensions.ok({ revision: 5 }));
    await useCommerce(access).save(
      'org',
      'brand',
      4,
      initialCommerce('Ocharo', 'ocharo'),
      new AbortController().signal,
    );

    const after = read(access);
    expect(api.get).toHaveBeenCalledTimes(2);
    answers[1]!(5);
    answers[0]!(4);
    expect(await after).toEqual(ResultExtensions.ok({ revision: 5 }));
  });
});
