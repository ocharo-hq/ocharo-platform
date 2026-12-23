import { computed, nextTick, ref } from 'vue';
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils';
import { vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import {
  emptyCopy,
  initialCommerce,
  type CatalogueEdition,
  type CommerceDraft,
  type CommerceRelease,
  type CommerceReleaseSummary,
  type CommerceSnapshot,
  type Product,
} from '@/domain/common/models/Commerce';
import CommercePage from '@/presentation/commerce/pages/CommercePage.vue';

import { stubLayout } from './Layout';

/** Whether Products says its edits are unsaved; the words keep their place while it does not. */
export const saysUnsaved = (wrapper: VueWrapper | DOMWrapper<Element>): boolean =>
  !wrapper.get('[data-unsaved]').classes().includes('invisible');

/** A product with English wording and nothing else decided. */
export function productNamed(id: string, name: string): Product {
  return {
    revision: 1,
    sourceRevision: null,
    document: {
      id,
      garmentType: 'vest',
      variantCode: id,
      status: 'draft',
      sortOrder: 0,
      sizes: ['M'],
      fabricCodes: [],
      decorationCodes: [],
      tags: [],
      locales: { uz: emptyCopy(), ru: { ...emptyCopy(), name: `${name} (ru)` }, en: { ...emptyCopy(), name } },
      pricing: null,
      media: [],
      issues: [],
      notes: null,
      stock: null,
      madeToOrder: false,
    },
  };
}

/** A saved draft of one brand; `change` edits its snapshot first. */
export function savedDraft(revision = 3, change: (snapshot: CommerceSnapshot) => void = () => {}): CommerceDraft {
  const snapshot = initialCommerce('Ocharo', 'ocharo');
  change(snapshot);
  return { brandId: 'brand', revision, snapshot, updatedAt: '2026-09-29T00:00:00Z' };
}

/** An image in the organization's library. */
export const libraryImage = (id = 'media', sha256 = 'a'.repeat(64)) => ({
  id,
  organizationId: 'org',
  fileName: `${id}.png`,
  contentType: 'image/png',
  byteLength: 2048,
  sha256,
  provenance: 'Photograph by Ocharo',
  createdAtUtc: '2026-09-29T00:00:00Z',
});

/** @internal What a release says of itself, listed or read alone. */
const releaseNumbered = (revision: number) => ({
  id: `release-${revision}`,
  brandId: 'brand',
  revision,
  sourceRevision: revision,
  publishedAt: '2026-10-01T00:00:00Z',
  note: `Note ${revision}`,
  withdrawnAt: null,
  isLive: false,
});

/** A release of the brand with what it published; the first argument is its number. */
export const releaseOf = (revision: number, change: Partial<CommerceRelease> = {}): CommerceRelease => ({
  ...releaseNumbered(revision),
  snapshot: savedDraft().snapshot,
  ...change,
});

/** A release as the brand's history lists it. */
export const listedRelease = (
  revision: number,
  change: Partial<CommerceReleaseSummary> = {},
): CommerceReleaseSummary => ({ ...releaseNumbered(revision), activatedAt: null, activatedBy: null, ...change });

/** One page of releases as the API client answers it, with the size of the whole list. */
export const releasePage = (items: CommerceReleaseSummary[], total: number = items.length) =>
  ResultExtensions.ok({ items, total });

/** An edition prepared for the brand and waiting for approval. */
export const editionOf = (id: string, change: Partial<CatalogueEdition> = {}): CatalogueEdition => ({
  id,
  sourceDesignId: `design-${id}`,
  sourceRevision: 4,
  title: id,
  slug: id,
  locale: 'en',
  templateId: 'fixture',
  pages: [],
  pdfSha256: null,
  approvedForPublication: false,
  createdAt: '2026-09-29T00:00:00Z',
  ...change,
});

/** The API's refusal of a publish that would remove something; its sentence is as long as the API writes it. */
export function wouldRemove(removed: readonly string[], approvableEditionIds: readonly string[] = []) {
  const more = removed.length > 10 ? ` and ${removed.length - 10} more` : '';
  return ResultExtensions.fail(
    ApiFailureFactory.create(
      'http',
      { status: 409, headers: new Headers() },
      {
        code: 'Conflict',
        reason: 'publication_would_remove',
        detail: `Publishing would remove ${removed.slice(0, 10).join(', ')}${more} from the public site. Restore it in the draft first, or publish with allowRemovals to let it go.`,
        removed,
        approvableEditionIds,
      },
    ),
  );
}

export interface CommercePageOptions {
  canEdit?: boolean;
  canApprove?: boolean;
  brands?: { id: string; name: string }[];
  media?: ReturnType<typeof libraryImage>[];
}

/** Mounts Products & releases over a stubbed session and library, and waits for its first reads. */
export async function openCommerce(options: CommercePageOptions = {}) {
  stubLayout();
  const access = {
    busy: ref(false),
    session: ref({ csrfToken: 'token', sessionId: 'session' }),
    setDirty: vi.fn(),
    recheck: vi.fn(),
    write: vi.fn((operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal)),
  };
  const workspace = {
    organization: ref({ id: 'org' }),
    brands: ref(options.brands ?? [{ id: 'brand', name: 'Ocharo' }]),
    media: ref(options.media ?? []),
    canEdit: computed(() => options.canEdit ?? true),
    canApprove: computed(() => options.canApprove ?? options.canEdit ?? true),
    refreshing: ref(false),
    isWaiting: () => false,
    pageError: () => null,
    retry: vi.fn(),
  };
  const client = createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
  const wrapper: VueWrapper = mount(CommercePage, {
    props: { access: access as unknown as AccessControls, workspace: workspace as unknown as WorkspaceControls },
    global: { plugins: [queryPlugin(client)] },
    // A form is submitted by its button only inside the document.
    attachTo: document.body,
  });
  await flushPromises();
  await nextTick();
  const button = (label: string) => {
    const found = wrapper.findAll('button').find((item) => item.text() === label);
    if (!found) throw new Error(`Missing button: ${label}`);
    return found;
  };
  return {
    wrapper,
    access,
    workspace,
    client,
    button,
    hasButton: (label: string) => wrapper.findAll('button').some((item) => item.text() === label),
    async press(label: string): Promise<void> {
      await button(label).trigger('click');
      await flushPromises();
    },
  };
}
