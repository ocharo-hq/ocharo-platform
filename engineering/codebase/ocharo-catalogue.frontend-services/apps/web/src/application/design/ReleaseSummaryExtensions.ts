import { catalogueLanguages } from '../../domain/catalogue/CatalogueLanguages';
import type { CataloguePerson } from '../../domain/shared/CataloguePerson';
import type { ReleaseSummary } from '../../integration/design/DesignApi';

/** Defines where an edition stands for readers. */
export const EditionState = {
  /** Refers to an edition waiting to be published. */
  Prepared: 'prepared',
  /** Refers to the edition its language's public address opens. */
  Published: 'published',
  /** Refers to an edition a later one in its language took over from. */
  Replaced: 'replaced',
  /** Refers to an edition nobody can read any more. */
  Withdrawn: 'withdrawn',
} as const;

export type EditionState = (typeof EditionState)[keyof typeof EditionState];

/** Represents one edition with where it stands. */
export interface EditionEntry {
  readonly release: ReleaseSummary;
  readonly state: EditionState;
}

/** Represents a catalogue's editions in one language, newest first. */
export interface LanguageEditions {
  readonly locale: string;
  /** The edition readers see now, or null while none is public. */
  readonly current: ReleaseSummary | null;
  readonly editions: ReadonlyArray<EditionEntry>;
}

/** @internal The place of a language in the app's own order; an unknown one comes last. */
function placeOf(locale: string): number {
  const place = catalogueLanguages.findIndex((language) => language.code === locale);
  return place < 0 ? catalogueLanguages.length : place;
}

/** @internal Resolves where an edition stands, beside the one its language's address opens. */
function stateOf(release: ReleaseSummary, current: ReleaseSummary | null): EditionState {
  if (release === current) return EditionState.Published;
  if (release.withdrawnAtUtc) return EditionState.Withdrawn;
  if (!release.publishedAtUtc) return EditionState.Prepared;
  return current ? EditionState.Replaced : EditionState.Withdrawn;
}

/** Extends `ReleaseSummary` lists with what is public, what waits to be published, and what a write leaves of both. */
export const ReleaseSummaryExtensions = {
  /** Groups a catalogue's editions by language, the language it is written in now first, even without an edition. */
  byLanguage(releases: ReadonlyArray<ReleaseSummary>, own: string): LanguageEditions[] {
    const others = [...new Set(releases.map((release) => release.locale))].filter((locale) => locale !== own);
    others.sort((left, right) => placeOf(left) - placeOf(right));
    return [own, ...others].map((locale) => {
      const editions = releases.filter((release) => release.locale === locale);
      const current = editions.find((release) => release.isCurrent) ?? null;
      return {
        locale,
        current,
        editions: editions.map((release) => ({ release, state: stateOf(release, current) })),
      };
    });
  },

  /** The list once `edition` was published: its language's address opens this one, and no other. */
  published(releases: ReadonlyArray<ReleaseSummary>, edition: ReleaseSummary): ReleaseSummary[] {
    const isListed = releases.some(({ id }) => id === edition.id);
    return (isListed ? releases : [edition, ...releases]).map((release) => {
      if (release.id === edition.id) return { ...edition, isCurrent: true };
      return release.locale === edition.locale ? { ...release, isCurrent: false } : release;
    });
  },

  /** The list once `withdrawnBy` took every published edition down. */
  withdrawn(releases: ReadonlyArray<ReleaseSummary>, withdrawnBy: CataloguePerson | null): ReleaseSummary[] {
    const withdrawnAtUtc = new Date().toISOString();
    return releases.map((release) =>
      release.publishedAtUtc && !release.withdrawnAtUtc
        ? { ...release, isCurrent: false, withdrawnAtUtc, withdrawnBy }
        : release,
    );
  },

  /** Lists the editions somebody prepared and nobody published or withdrew, newest first. */
  waiting(releases: ReadonlyArray<ReleaseSummary>): ReleaseSummary[] {
    return releases
      .filter((release) => !release.publishedAtUtc && !release.withdrawnAtUtc)
      .sort((left, right) => Date.parse(right.createdAtUtc) - Date.parse(left.createdAtUtc));
  },
} as const;
