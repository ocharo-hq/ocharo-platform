import { flushPromises } from '@vue/test-utils';
import { vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { RefreshMinimumMs } from '../../src/application/brand/UseBrand';
import type { BrandAppearance, DraftView, LogoVersion } from '../../src/domain/brand/BrandModels';
import { brandApi } from '../../src/integration/brand';

/** A draft on release `latestRelease` (none before the first), with `changes` waiting to be published; empty members are
 * absent, as the API omits them. */
export function draftView(
  latestRelease: number | null = 3,
  changes: string[] = ['Colors', 'Logo on-light: removed'],
): DraftView {
  return {
    revision: 4,
    draft: {
      identity: {
        name: 'Ocharo',
        descriptor: { uz: 'Tavsif' },
        tagline: {},
        location: {},
        palette: [{ key: 'ink', name: 'Ink', hex: '#272924', role: 'text' }],
        typography: { display: 'Georgia', body: 'Arial' },
        links: [],
      },
      currentLogos: {},
    },
    updatedAt: '2026-10-02T00:00:00Z',
    logos: [],
    ...(latestRelease === null ? {} : { latestRelease }),
    unpublishedChanges: changes,
  };
}

/** Serves every Brand read from the fixtures above. Each mount starts from an empty cache: the query client is new. */
export function serveBrandReads(draft: DraftView = draftView()): void {
  vi.spyOn(brandApi, 'draft').mockResolvedValue(ResultExtensions.ok(draft));
  vi.spyOn(brandApi, 'releases').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(brandApi, 'history').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(brandApi, 'appearances').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(brandApi, 'consumers').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(brandApi, 'publicKit').mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('protocol')));
}

/** Waits out an asked-for read, which holds a short minimum so the skeleton never flickers. */
export async function settleBrandReads(): Promise<void> {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, RefreshMinimumMs));
  await flushPromises();
}

/** A scheduled event at revision 3, from 21 to 24 March 2099, Tashkent time. */
export function scheduledEvent(over: Partial<BrandAppearance> = {}): BrandAppearance {
  return {
    id: 'navruz',
    revision: 3,
    name: 'Navruz',
    startsAt: '2099-03-20T19:00:00+00:00',
    endsAt: '2099-03-23T19:00:00+00:00',
    status: 'scheduled',
    overrides: {},
    accentHex: '#1f7a4d',
    ...over,
  };
}

/** A refusal the API answers with `status` and its own sentence. */
export function refusal(status: number, detail: string) {
  return ResultExtensions.fail({ ...ApiFailureFactory.create('http'), status, problem: { detail } });
}

/** An uploaded file of the on-light slot, not approved and not the current one. */
export function logoVersion(over: Partial<LogoVersion> = {}): LogoVersion {
  return {
    id: 'v1',
    slot: 'on-light',
    sha256: 'hash-1',
    fileName: 'spring.png',
    contentType: 'image/png',
    byteLength: 1,
    hasPreview: false,
    status: 'draft',
    uploadedAt: '2027-03-01T00:00:00Z',
    ...over,
  };
}
