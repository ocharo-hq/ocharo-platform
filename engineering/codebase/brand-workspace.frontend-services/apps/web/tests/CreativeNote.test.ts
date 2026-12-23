import { webcrypto } from 'node:crypto';
import { ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useCommerce } from '@/application/common/hooks/UseCommerce';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { readCreativeHandoff } from '@/domain/common/CreativeHandoff';

const api = vi.hoisted(() => ({ creative: vi.fn() }));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));
afterEach(() => vi.unstubAllGlobals());

/** A Studio review package: the review note is optional there, and an untouched one is written as `""`. */
const manifest = (sourceApproval: unknown, sha256 = 'a'.repeat(64)) => ({
  schemaVersion: 1,
  source: { application: 'ocharo-studio', workspaceId: 'workspace', lookId: 'look', revision: 2 },
  assetReleases: [],
  materials: [],
  derivative: { sha256, mediaType: 'image/png', fileName: 'render.png', bytes: 3 },
  sourceApproval,
});
const status = 'approved-for-review';

describe('a Studio review note', () => {
  it.each(['', '   ', null])('reads %j as no note', (note) => {
    expect(readCreativeHandoff(manifest({ status, note })).sourceApproval).toStrictEqual({ status });
  });

  it('keeps a written note and still refuses one that is not text of up to 1000 characters', () => {
    expect(readCreativeHandoff(manifest({ status, note: 'Ready' })).sourceApproval).toStrictEqual({
      status,
      note: 'Ready',
    });
    expect(() => readCreativeHandoff(manifest({ status, note: 7 }))).toThrow();
    expect(() => readCreativeHandoff(manifest({ status, note: 'a'.repeat(1001) }))).toThrow();
  });

  it('imports a package whose note is empty, without a note', async () => {
    vi.stubGlobal('crypto', webcrypto);
    const bytes = new Uint8Array([1, 2, 3]);
    const sha256 = Buffer.from(await webcrypto.subtle.digest('SHA-256', bytes)).toString('hex');
    const manifestFile = {
      size: 500,
      text: async () => JSON.stringify(manifest({ status, note: '' }, sha256)),
    } as File;
    const imageFile = { size: 3, type: 'image/png', arrayBuffer: async () => bytes.buffer } as File;
    const access = {
      session: ref({ csrfToken: 'csrf' }),
      write: (operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal),
    };
    const workspace = {
      uploadMedia: vi.fn().mockResolvedValue(ResultExtensions.ok({ id: 'media', sha256, contentType: 'image/png' })),
    };
    api.creative.mockResolvedValue(ResultExtensions.ok({ id: 'import' }));

    await useCommerce(access as unknown as AccessControls).importPackage(
      workspace as unknown as WorkspaceControls,
      'org',
      'brand',
      null,
      manifestFile,
      imageFile,
      new AbortController().signal,
    );

    expect(api.creative.mock.calls[0]![1].sourceApproval).toStrictEqual({ status });
  });
});
