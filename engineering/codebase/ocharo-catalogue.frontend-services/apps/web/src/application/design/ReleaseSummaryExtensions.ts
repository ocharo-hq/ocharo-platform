import { catalogueLanguages } from '../../domain/catalogue/CatalogueLanguages';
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

/** Defines the catalogue the editions belong to. */
export interface EditionOwner {
  /** The language it is written in now, listed first even without an edition. */
  readonly locale: string;
  /** Whether it is archived, which takes every edition down. */
  readonly archived?: boolean;
}

/** @internal The place of a language in the app's own order; an unknown one comes last. */
function placeOf(locale: string): number {
  const place = catalogueLanguages.findIndex((language) => language.code === locale);
  return place < 0 ? catalogueLanguages.length : place;
}

/** @internal Resolves when an edition was published, for comparing. */
const publishedAt = (release: ReleaseSummary) => Date.parse(release.publishedAtUtc ?? '');

/** Extends `ReleaseSummary` lists with what is public: one edition per language, the one published last. */
export const ReleaseSummaryExtensions = {
  /** Groups a catalogue's editions by language, its own language first. */
  byLanguage(releases: ReadonlyArray<ReleaseSummary>, { locale: own, archived }: EditionOwner): LanguageEditions[] {
    const others = [...new Set(releases.map((release) => release.locale))].filter((locale) => locale !== own);
    others.sort((left, right) => placeOf(left) - placeOf(right));
    return [own, ...others].map((locale) => {
      const editions = releases.filter((release) => release.locale === locale);
      const current = archived ? null : ReleaseSummaryExtensions.current(editions);
      return {
        locale,
        current,
        editions: editions.map((release) => ({
          release,
          state: !release.publishedAtUtc
            ? EditionState.Prepared
            : release === current
              ? EditionState.Published
              : release.withdrawnAtUtc || !current
                ? EditionState.Withdrawn
                : EditionState.Replaced,
        })),
      };
    });
  },

  /** Finds the edition readers see among one language's: the one published last and not withdrawn. */
  current(editions: ReadonlyArray<ReleaseSummary>): ReleaseSummary | null {
    return editions
      .filter((release) => release.publishedAtUtc && !release.withdrawnAtUtc)
      .reduce<ReleaseSummary | null>(
        (latest, release) => (latest && publishedAt(latest) >= publishedAt(release) ? latest : release),
        null,
      );
  },
} as const;
