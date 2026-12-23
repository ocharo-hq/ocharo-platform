import { computed, shallowRef, watch, type ShallowRef } from 'vue';

import type { DesignDocument } from '../../domain/design/EditorModels';
import { describeRefusal } from '../../integration/catalogue/CatalogueApi';
import { designApi, releaseAssetUrl, type PreparedRelease } from '../../integration/design/DesignApi';
import type { WebEdition } from '../common/WebEdition';
import { notifyError } from '../common/UseFeedback';
import { toPublishedWebEdition } from '../public/PublishedWebEdition';
import { useUiLocale } from '../shared/UseUiLocale';
import type { WaitingEdition } from './UseCatalogueRelease';

/** Represents one page of an edition's PDF with the addresses of its files. */
export interface ReviewedPage {
  readonly id: string;
  readonly title: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly previewUrl: string;
  readonly imageUrl: string;
  readonly pdfUrl: string;
}

/** Represents an edition's files as a publish makes them public. */
export interface ReviewedEdition {
  readonly title: string;
  readonly web: WebEdition | null;
  readonly pages: ReadonlyArray<ReviewedPage>;
  readonly pdfUrl: string | null;
  /** The products saved since the edition was prepared, by name. */
  readonly changedProducts: ReadonlyArray<string>;
}

/** Defines what a review reads: the open catalogue and its editions that wait to be published. */
export interface EditionReviewContext {
  readonly document: Readonly<ShallowRef<DesignDocument | null>>;
  readonly waiting: () => ReadonlyArray<WaitingEdition>;
}

/** Manages the prepared edition somebody opened to look at before it is published. */
export function useEditionReview({ document, waiting }: EditionReviewContext) {
  const { t } = useUiLocale();
  const openedId = shallowRef<string | null>(null);
  const release = shallowRef<PreparedRelease | null>(null);
  /** The revision each product is saved at, read for an edition that is outdated; null until then. */
  const saved = shallowRef<ReadonlyMap<string, number> | null>(null);
  let reading: AbortController | undefined;

  /** The edition under review with where it stands now; null once it was published, withdrawn or closed. */
  const edition = computed(() => waiting().find(({ release: { id } }) => id === openedId.value) ?? null);

  /** Names the products saved again since the edition froze them. */
  function changedProducts({ products }: PreparedRelease): string[] {
    return products
      .filter(({ id, revision }) => (saved.value?.get(id) ?? 0) > revision)
      .map(({ id, name }) => (name ? `${name} (${id})` : id));
  }

  /** Reads which revision each product is saved at; the notice names none while that is not known. */
  async function readSaved(): Promise<void> {
    const signal = reading?.signal;
    const read = await designApi.source(signal);
    if (!read.ok || signal?.aborted) return;
    saved.value = new Map(read.value.products.map((product) => [product.document.id, product.revision]));
  }

  // The products the designer opened with may be older than the save that outdated the edition.
  watch(
    () => (edition.value?.outdated ? edition.value.release : null),
    (outdated) => {
      if (outdated) void readSaved();
    },
  );

  const files = computed<ReviewedEdition | null>(() => {
    const read = release.value;
    if (!read) return null;
    return {
      title: read.title,
      web: read.web && toPublishedWebEdition(read.web),
      pages: read.pages.map(({ id, title, widthMm, heightMm, pngAsset, pdfAsset }) => ({
        id,
        title,
        widthMm,
        heightMm,
        previewUrl: releaseAssetUrl(read, pngAsset, '/preview'),
        imageUrl: releaseAssetUrl(read, pngAsset),
        pdfUrl: releaseAssetUrl(read, pdfAsset),
      })),
      pdfUrl: read.pdfAsset && releaseAssetUrl(read, read.pdfAsset),
      changedProducts: changedProducts(read),
    };
  });

  function close(): void {
    reading?.abort();
    openedId.value = null;
    release.value = null;
    saved.value = null;
  }

  /** Opens a prepared edition and reads its files; a failed read closes it again. */
  async function open(id: string): Promise<void> {
    if (!document.value) return;
    close();
    const current = new AbortController();
    reading = current;
    openedId.value = id;
    const read = await designApi.release(document.value.id, id, current.signal);
    if (current.signal.aborted) return;
    if (read.ok) {
      release.value = read.value;
      return;
    }
    close();
    notifyError(describeRefusal(read.failure, t));
  }

  return { edition, files, open, close };
}
