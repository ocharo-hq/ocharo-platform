import { computed, shallowRef, type ShallowRef } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';

import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import type { DesignSource } from '../../domain/design/CatalogueDesign';
import type { DesignDocument } from '../../domain/design/EditorModels';
import type { CataloguePerson } from '../../domain/shared/CataloguePerson';
import { describeRefusal } from '../../integration/catalogue/CatalogueApi';
import { LostAnswerExtensions } from '../../integration/common/LostAnswer';
import { ProblemReason, ProblemReasonExtensions } from '../../integration/common/ProblemReasons';
import {
  designApi,
  type DesignRevision,
  type PreparedRelease,
  type ReleaseSummary,
} from '../../integration/design/DesignApi';
import { renderCatalogueBundle } from '../../integration/design/DesignExport';
import { createDesignImageLoader } from '../../integration/design/DesignImageLoader';
import { notifyError, requestConfirmation } from '../common/UseFeedback';
import { useIdentitySession, usePageOwner } from '../common/UseIdentitySession';
import { useReadAgain } from '../common/UseReadAgain';
import { useRecordText } from '../common/UseRecordText';
import { useUiLocale } from '../shared/UseUiLocale';
import { ReleaseSummaryExtensions } from './ReleaseSummaryExtensions';
import type { CatalogueDraftControls } from './UseCatalogueDraft';
import type { CatalogueExportControls } from './UseCatalogueExport';
import type { DesignJobControls } from './UseDesignJob';
import { useEditionReview } from './UseEditionReview';
import { useEditionText } from './UseEditionText';

/** Represents a product an edition leaves out. */
export interface ExcludedProduct {
  readonly id: string;
  /** The product's name, in another language when the edition's has none; absent for a product this app never read. */
  readonly name?: string;
  /** The API's reason: one of `ExclusionReason`, or a rule this app does not know yet. */
  readonly reason: string;
}

/** Represents an edition somebody prepared and nobody published yet. */
export interface WaitingEdition {
  readonly release: ReleaseSummary;
  readonly preparedBy: CataloguePerson | null;
  /** Why it cannot be published any more; empty while it can. */
  readonly outdated: string;
  readonly excluded: ReadonlyArray<ExcludedProduct>;
}

/** The refusals that say an edition stands differently from how the designer lists it. @internal */
const OutdatedReasons: ReadonlyArray<ProblemReason> = [
  ProblemReason.StaleRevision,
  ProblemReason.ReleaseOutdated,
  ProblemReason.ReleaseWithdrawn,
];

/** Lists a prepare's answer among the editions, for as long as the API's own list cannot be read. @internal */
function toSummary({
  id,
  designRevision,
  slug,
  locale,
  createdAtUtc,
  excludedProducts,
}: PreparedRelease): ReleaseSummary {
  return {
    id,
    designRevision,
    slug,
    locale,
    createdAtUtc,
    preparedBy: null,
    publishedAtUtc: null,
    publishedBy: null,
    firstPublishedAtUtc: null,
    firstPublishedBy: null,
    withdrawnAtUtc: null,
    withdrawnBy: null,
    isCurrent: false,
    isOutdated: false,
    excludedProducts,
  };
}

/** Defines how the editions are read. */
interface EditionsReadOptions {
  readonly signal?: AbortSignal;
  /** Whether a failed read leaves the editions known so far; else it forgets them, since they may be public no more. */
  readonly isQuiet?: boolean;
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
  const records = useRecordText();
  const { person } = useIdentitySession();
  const isOwner = usePageOwner();
  /** The edition prepared here last, which counts until the list is read with it. */
  const candidate = shallowRef<ReleaseSummary | null>(null);
  const revisions = shallowRef<ReadonlyArray<DesignRevision>>([]);
  /** The editions, or null while no read has answered what they are now. */
  const editions = shallowRef<ReadonlyArray<ReleaseSummary> | null>(null);
  /** Why the last read of the editions failed; empty otherwise. */
  const failure = shallowRef('');
  let latestRead = 0;

  /** Says why the API would refuse to publish an edition; empty when it would not. */
  function describeOutdated({ designRevision, isOutdated }: ReleaseSummary): string {
    const saved = document.value?.revision ?? 0;
    if (designRevision < saved)
      return t('The catalogue was saved since: this is revision {revision}, and it is at {saved} now.', {
        revision: designRevision,
        saved,
      });
    return isOutdated ? t('One of its products, the settings or the catalogue itself was saved since.') : '';
  }

  /** The editions waiting to be published, newest first, with the one prepared here while no list holds it. */
  const waiting = computed<WaitingEdition[]>(() => {
    const listed = editions.value ?? [];
    const own = candidate.value;
    const isListed = !own || listed.some(({ id }) => id === own.id);
    return ReleaseSummaryExtensions.waiting(isListed ? listed : [own, ...listed]).map((release) => ({
      release,
      preparedBy: release.preparedBy,
      outdated: describeOutdated(release),
      excluded: toExcluded(release),
    }));
  });
  const review = useEditionReview({ document, waiting: () => waiting.value });
  /** The newest edition a publish would accept; none while the draft differs from what was saved. */
  const ready = computed(() => (draft.dirty.value ? undefined : waiting.value.find(({ outdated }) => !outdated)));
  /** The editions by language, with the one readers see in each. */
  const languages = computed(() =>
    editions.value && document.value
      ? ReleaseSummaryExtensions.byLanguage(editions.value, document.value.snapshot.locale)
      : [],
  );
  const publicLanguages = computed(() => languages.value.filter(({ current }) => current));

  /** Reads the editions as they stand now. */
  async function readEditions(id: string, { signal, isQuiet = false }: EditionsReadOptions = {}): Promise<void> {
    const ticket = ++latestRead;
    const read = await designApi.releases(id, signal);
    // A later read's answer replaces an earlier one's.
    if (ticket !== latestRead || signal?.aborted) return;
    if (!read.ok && isQuiet && editions.value) return;
    editions.value = read.ok ? read.value : null;
    failure.value = read.ok ? '' : describeRefusal(read.failure, t);
  }

  /** Reads the editions of a catalogue being opened; the designer never waits for it. */
  function open(id: string, signal: AbortSignal): void {
    void readEditions(id, { signal });
  }

  /** Reads the editions again, after a read that failed. */
  async function readReleases(): Promise<void> {
    if (document.value) await readEditions(document.value.id);
  }

  /** Says why a write was refused, after reading the editions again when they may not stand as they are listed. */
  async function refuse(id: string, refusal: ApiFailure): Promise<void> {
    if (
      LostAnswerExtensions.is(refusal) ||
      OutdatedReasons.some((reason) => ProblemReasonExtensions.is(refusal, reason))
    )
      await readEditions(id);
    if (isOwner()) notifyError(LostAnswerExtensions.describe(refusal, describeRefusal(refusal, t), t));
  }

  /** Names the products an edition leaves out, each with the API's reason. */
  function toExcluded({ excludedProducts, locale }: ReleaseSummary): ExcludedProduct[] {
    return (excludedProducts ?? []).map(({ id, reason }) => {
      const product = source.value?.products.find((item) => item.document.id === id);
      const name = product && ProductNameExtensions.resolve(product.document.locales, locale);
      return { id, reason, ...(name ? { name } : {}) };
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
        const { designRevision, fingerprint, pdfPageIds } = preparation.value;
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
        // An upload stopped at its end may have made the edition.
        if (!release.ok && signal.aborted) return void readEditions(current.id, { isQuiet: true });
        if (!release.ok) return refuse(current.id, release.failure);
        candidate.value = toSummary(release.value);
        // The history gains the new edition; the person reviews the release without waiting for it.
        void readEditions(current.id, { isQuiet: true });
        job.announce(
          [
            t('Prepared for review. Publish when ready.'),
            ...describeExclusions(release.value.excludedProducts?.length ?? 0),
          ].join(' '),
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
  function publishQuestion(release: ReleaseSummary, excluded: number): string {
    const language = text.language(release.locale);
    const replaced = publicLanguages.value.find(({ locale }) => locale === release.locale)?.current;
    const others = publicLanguages.value.filter(({ locale }) => locale !== release.locale);
    return [
      t('Publish revision {revision} in {language}?', { revision: release.designRevision, language }),
      replaced
        ? t('It replaces the public {language} edition: revision {revision}, published {time}.', {
            language,
            revision: replaced.designRevision,
            time: records.when(replaced.publishedAtUtc ?? replaced.createdAtUtc),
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

  /** Publishes the files of one prepared edition in place of its language's public one; else the newest that can be. */
  async function publish(id = ready.value?.release.id): Promise<void> {
    await job.run(async () => {
      const current = document.value;
      if (!current || !id) return;
      // Someone else may have published or saved since this designer opened.
      await readEditions(current.id);
      if (!isOwner()) return;
      if (!editions.value)
        return notifyError(t('Nothing was published: the public editions could not be read. Try again.'));
      const chosen = waiting.value.find(({ release }) => release.id === id);
      if (!chosen) return notifyError(t('This edition does not wait to be published any more.'));
      if (chosen.outdated) return notifyError(`${chosen.outdated} ${t('Prepare it again to publish it.')}`);
      const { release, excluded } = chosen;
      const isAccepted = await requestConfirmation(publishQuestion(release, excluded.length), {
        confirmLabel: t('Publish catalogue'),
      });
      if (!isAccepted) return;
      const published = await designApi.publish(current.id, release.id, release.designRevision);
      if (!published.ok) return refuse(current.id, published.failure);
      editions.value = ReleaseSummaryExtensions.published(editions.value ?? [], published.value);
      candidate.value = null;
      review.close();
      job.announce(t('Catalogue published.'));
      await readEditions(current.id, { isQuiet: true });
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
      if (!withdrawn.ok) return refuse(current.id, withdrawn.failure);
      if (editions.value)
        editions.value = ReleaseSummaryExtensions.withdrawn(
          editions.value,
          person.value && { subject: person.value.sub, name: person.value.name },
        );
      candidate.value = null;
      job.announce(t('Published catalogue withdrawn.'));
      await readEditions(current.id, { isQuiet: true });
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

  useReadAgain(() => {
    // An action reads the editions again itself.
    if (document.value && !job.busy.value) void readEditions(document.value.id, { isQuiet: true });
  });

  /** Forgets the catalogue's release and history. */
  function reset(): void {
    candidate.value = null;
    review.close();
    revisions.value = [];
    editions.value = null;
    failure.value = '';
    latestRead++;
  }

  return {
    /** The edition ready to publish. */
    prepared: computed(() => ready.value?.release ?? null),
    /** The products the edition ready to publish leaves out. */
    excluded: computed(() => ready.value?.excluded ?? []),
    waiting,
    /** The prepared edition open for review. */
    review,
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
