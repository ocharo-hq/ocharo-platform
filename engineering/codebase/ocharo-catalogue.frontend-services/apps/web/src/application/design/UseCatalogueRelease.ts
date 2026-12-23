import { computed, shallowRef, type ShallowRef } from 'vue';

import type { CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import { publicationGaps, type DesignSource, type PublicationGap } from '../../domain/design/CatalogueDesign';
import type { DesignDocument } from '../../domain/design/EditorModels';
import { describeRefusal } from '../../integration/catalogue/CatalogueApi';
import {
  designApi,
  type DesignRevision,
  type PreparedRelease,
  type ReleaseSummary,
} from '../../integration/design/DesignApi';
import { renderCatalogueBundle } from '../../integration/design/DesignExport';
import { createDesignImageLoader } from '../../integration/design/DesignImageLoader';
import { notifyError, requestConfirmation } from '../common/UseFeedback';
import { usePageOwner } from '../common/UseIdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';
import { ReleaseSummaryExtensions } from './ReleaseSummaryExtensions';
import type { CatalogueDraftControls } from './UseCatalogueDraft';
import type { CatalogueExportControls } from './UseCatalogueExport';
import type { DesignJobControls } from './UseDesignJob';
import { useEditionText } from './UseEditionText';

/** Represents a product a prepared release leaves out. */
export interface ExcludedProduct {
  readonly id: string;
  /** The product's name, in another language when the release's has none; absent for a product this app never read. */
  readonly name?: string;
  /** What this app sees missing; empty when only the API found a reason. */
  readonly gaps: ReadonlyArray<PublicationGap>;
}

/** Defines the designer state a release reads. */
export interface CatalogueReleaseContext {
  readonly document: Readonly<ShallowRef<DesignDocument | null>>;
  readonly draft: CatalogueDraftControls;
  readonly source: Readonly<ShallowRef<DesignSource | null>>;
  readonly job: DesignJobControls;
  readonly exporter: Pick<CatalogueExportControls, 'check' | 'announcePage'>;
}

/** Manages preparing, publishing and withdrawing editions, and the catalogue's saved history. */
export function useCatalogueRelease({ document, draft, source, job, exporter }: CatalogueReleaseContext) {
  const { t } = useUiLocale();
  const text = useEditionText();
  const isOwner = usePageOwner();
  const candidate = shallowRef<{
    readonly release: PreparedRelease;
    readonly excluded: ReadonlyArray<ExcludedProduct>;
  } | null>(null);
  const revisions = shallowRef<ReadonlyArray<DesignRevision>>([]);
  /** The editions, or null while no read has answered what they are now. */
  const editions = shallowRef<ReadonlyArray<ReleaseSummary> | null>(null);
  /** Why the last read of the editions failed; empty otherwise. */
  const failure = shallowRef('');
  let latestRead = 0;

  /** The candidate, only while the saved catalogue is still the one it was prepared from. */
  const ready = computed(() =>
    candidate.value && !draft.dirty.value && candidate.value.release.designRevision === document.value?.revision
      ? candidate.value
      : null,
  );
  /** The editions by language, with the one readers see in each. */
  const languages = computed(() =>
    editions.value && document.value
      ? ReleaseSummaryExtensions.byLanguage(editions.value, {
          locale: document.value.snapshot.locale,
          archived: document.value.archived,
        })
      : [],
  );
  const publicLanguages = computed(() => languages.value.filter(({ current }) => current));

  /** Reads the editions; a failed read forgets the earlier ones, which may be public no more. */
  async function readEditions(id: string, signal?: AbortSignal): Promise<void> {
    const ticket = ++latestRead;
    const read = await designApi.releases(id, signal);
    // A later read's answer replaces an earlier one's.
    if (ticket !== latestRead || signal?.aborted) return;
    editions.value = read.ok ? read.value : null;
    failure.value = read.ok ? '' : describeRefusal(read.failure, t);
  }

  /** Reads the editions of a catalogue being opened; the designer never waits for it. */
  function open(id: string, signal: AbortSignal): void {
    void readEditions(id, signal);
  }

  /** Reads the editions again, after a read that failed. */
  async function readReleases(): Promise<void> {
    if (document.value) await readEditions(document.value.id);
  }

  /** Names the products a preparation leaves out, with what this app sees missing. */
  function toExcluded(ids: ReadonlyArray<string>, locale: CatalogueLanguage): ExcludedProduct[] {
    return ids.map((id) => {
      const product = source.value?.products.find((item) => item.document.id === id);
      if (!product) return { id, gaps: [] };
      const name = ProductNameExtensions.resolve(product.document.locales, locale) ?? undefined;
      return { id, name, gaps: publicationGaps(product, locale) };
    });
  }

  /** Renders and uploads the saved catalogue as a release to review. */
  async function prepare(): Promise<void> {
    if (draft.dirty.value) return notifyError(t('Save your changes before preparing a release.'));
    await job.run(
      async (signal) => {
        const current = document.value,
          snapshot = draft.snapshot.value;
        if (!current || !snapshot) return;
        const preparation = await designApi.preparation(current.id, signal);
        if (!preparation.ok) return job.fail(preparation.failure);
        const { designRevision, fingerprint, pdfPageIds, excludedProductIds } = preparation.value;
        if (designRevision !== current.revision) throw new Error('This catalogue changed. Reload before preparing.');
        const images = createDesignImageLoader(signal);
        const selected = { ...snapshot, pages: snapshot.pages.filter((page) => pdfPageIds.includes(page.id)) };
        const hasPdf = !!snapshot.catalogue?.outputs.pdf;
        if (hasPdf && !(await exporter.check(selected, { signal, images }))) return;
        const bundle = hasPdf
          ? await renderCatalogueBundle(selected, draft.title.value, { signal, images, onPage: exporter.announcePage })
          : undefined;
        job.announce(t('Uploading the release…'));
        const release = await designApi.prepare(
          current.id,
          { expectedRevision: current.revision, fingerprint },
          bundle,
          signal,
        );
        if (!release.ok) return job.fail(release.failure);
        candidate.value = { release: release.value, excluded: toExcluded(excludedProductIds, snapshot.locale) };
        // The history gains the new edition; the person reviews the release without waiting for it.
        void readEditions(current.id);
        job.announce(
          [t('Prepared for review. Publish when ready.'), ...describeExclusions(excludedProductIds.length)].join(' '),
        );
      },
      { isCancellable: true },
    );
  }

  /** Says how many products a release leaves out; nothing when it holds them all. */
  function describeExclusions(count: number): string[] {
    return count ? [t('Products left out: {count}.', { count })] : [];
  }

  /** Asks about a release by what publishing it changes: the edition it replaces and the languages it leaves alone. */
  function publishQuestion(release: PreparedRelease, excluded: number): string {
    const language = text.language(release.locale);
    const replaced = publicLanguages.value.find(({ locale }) => locale === release.locale)?.current;
    const others = publicLanguages.value.filter(({ locale }) => locale !== release.locale);
    return [
      t('Publish revision {revision} in {language}?', { revision: release.designRevision, language }),
      replaced
        ? t('It replaces the public {language} edition: revision {revision}, published {time}.', {
            language,
            revision: replaced.designRevision,
            time: text.time(replaced.publishedAtUtc ?? replaced.createdAtUtc),
          })
        : t('No {language} edition is public now.', { language }),
      ...(others.length
        ? [
            t('What is public in {languages} stays as it is.', {
              languages: text.list(others.map(({ locale }) => text.language(locale))),
            }),
          ]
        : []),
      ...describeExclusions(excluded),
    ].join(' ');
  }

  /** Publishes the prepared release in place of its language's public edition. */
  async function publish(): Promise<void> {
    await job.run(async () => {
      const current = document.value;
      if (!current || !ready.value) return;
      const { release, excluded } = ready.value;
      // Someone else may have published since this designer opened.
      await readEditions(current.id);
      if (!isOwner()) return;
      if (!editions.value)
        return notifyError(t('Nothing was published: the public editions could not be read. Try again.'));
      const isAccepted = await requestConfirmation(publishQuestion(release, excluded.length), {
        confirmLabel: t('Publish catalogue'),
      });
      if (!isAccepted) return;
      const published = await designApi.publish(current.id, release.id, current.revision);
      if (!published.ok) return job.fail(published.failure);
      candidate.value = null;
      job.announce(t('Catalogue published.'));
      await readEditions(current.id);
    });
  }

  /** Withdraws every published edition, in every language. */
  async function withdraw(): Promise<void> {
    await job.run(async () => {
      const current = document.value;
      if (!current || draft.dirty.value) return;
      // A read that fails never stops a takedown; the question then names no language.
      await readEditions(current.id);
      if (!isOwner()) return;
      const names = publicLanguages.value.map(({ locale }) => text.language(locale));
      const isAccepted = await requestConfirmation(
        names.length
          ? t(
              'Withdraw every public edition of this catalogue: {languages}? Existing public links will stop serving it.',
              { languages: text.list(names) },
            )
          : t('Withdraw every public edition of this catalogue? Existing public links will stop serving it.'),
        { confirmLabel: t('Withdraw catalogue') },
      );
      if (!isAccepted) return;
      const withdrawn = await designApi.withdraw(current.id, current.revision);
      if (!withdrawn.ok) return job.fail(withdrawn.failure);
      candidate.value = null;
      job.announce(t('Published catalogue withdrawn.'));
      await readEditions(current.id);
    });
  }

  /** Reads the saved revisions and the editions made from them. */
  async function history(): Promise<void> {
    await job.run(async () => {
      const current = document.value;
      if (!current) return;
      const [saved] = await Promise.all([designApi.revisions(current.id), readEditions(current.id)]);
      if (!saved.ok) return job.fail(saved.failure);
      revisions.value = saved.value;
    });
  }

  /** Forgets the catalogue's release and history. */
  function reset(): void {
    candidate.value = null;
    revisions.value = [];
    editions.value = null;
    failure.value = '';
    latestRead++;
  }

  return {
    /** The release ready to publish. */
    prepared: computed(() => ready.value?.release ?? null),
    /** The products the release ready to publish leaves out. */
    excluded: computed(() => ready.value?.excluded ?? []),
    revisions,
    releases: computed(() => editions.value ?? []),
    /** Whether the editions were read, so none means the catalogue was never prepared. */
    releasesLoaded: computed(() => editions.value !== null),
    /** Why the editions could not be read; empty otherwise. */
    releasesFailure: computed(() => failure.value),
    languages,
    open,
    readReleases,
    prepare,
    publish,
    withdraw,
    history,
    reset,
  };
}

export type CatalogueReleaseControls = ReturnType<typeof useCatalogueRelease>;
