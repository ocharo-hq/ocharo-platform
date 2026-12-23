import type { CataloguePerson } from '../shared/CataloguePerson';

/** How long a note or a withdrawal reason may be. */
export const MaximumReleaseTextLength = 1000;

/** Represents one publish of the products: what the public feed serves while it is live. */
export interface ProductRelease {
  readonly id: string;
  /** Its number, from 1. */
  readonly revision: number;
  /** Why it was published. */
  readonly note: string;
  readonly productCount: number;
  readonly collectionCount: number;
  readonly publishedAtUtc: string;
  /** Who published it; null when nobody was recorded, or when the host made it. */
  readonly publishedBy: CataloguePerson | null;
  /** Whether the host made it as it started, for the reason its note gives. */
  readonly isMadeBySystem: boolean;
  /** The older release this one put back, or null. */
  readonly sourceReleaseId: string | null;
  readonly withdrawnAtUtc: string | null;
  readonly withdrawnBy: CataloguePerson | null;
  readonly withdrawalReason: string | null;
  readonly isLive: boolean;
  /** Whether what it showed is still kept; without it only its line in the history is left. */
  readonly hasSnapshot: boolean;
}

/** Extends `ProductRelease` with what can still be done with it, and with what several answers say of the releases. */
export const ProductReleaseExtensions = {
  /** Joins several answers, newest first: only the newest can be live, and one that stopped being live stays so. */
  join(...answers: ReadonlyArray<ReadonlyArray<ProductRelease>>): ProductRelease[] {
    const known = new Map<string, ProductRelease>();
    for (const release of answers.flat())
      if (!known.has(release.id) || (known.get(release.id)!.isLive && !release.isLive)) known.set(release.id, release);
    return [...known.values()]
      .sort((left, right) => right.revision - left.revision)
      .map((release, index) => (index > 0 && release.isLive ? { ...release, isLive: false } : release));
  },

  /** Whether it can be put back: not live, never withdrawn, and with what it showed still kept. */
  canReturn({ isLive, withdrawnAtUtc, hasSnapshot }: ProductRelease): boolean {
    return !isLive && !withdrawnAtUtc && hasSnapshot;
  },
} as const;

/** Represents one product or collection a publish would add, change or remove. */
export interface ReleaseChange {
  readonly id: string;
  readonly name: string;
  readonly addedLocales: ReadonlyArray<string>;
  readonly removedLocales: ReadonlyArray<string>;
  /** What changed in it, as the API names the fields. */
  readonly fields: ReadonlyArray<string>;
}

/** Represents the products or the collections a publish would touch. */
export interface ReleaseChangeSet {
  readonly added: ReadonlyArray<ReleaseChange>;
  readonly changed: ReadonlyArray<ReleaseChange>;
  readonly removed: ReadonlyArray<ReleaseChange>;
}

/** Represents what a publish, or putting an older release back, would do to the public sites now. */
export interface ReleaseChanges {
  /** Names exactly these changes; a publish that carries it is refused once anything public is saved. */
  readonly fingerprint: string;
  readonly liveRelease: ProductRelease | null;
  readonly productCount: number;
  readonly collectionCount: number;
  readonly hasChanges: boolean;
  readonly products: ReleaseChangeSet;
  readonly collections: ReleaseChangeSet;
  /** What changes for the whole feed, as the API names it. */
  readonly feed: ReadonlyArray<string>;
}

/** @internal How many items a set names. */
const sizeOf = ({ added, changed, removed }: ReleaseChangeSet) => added.length + changed.length + removed.length;

/** @internal The set of a publish that touches nothing. */
const NoChanges: ReleaseChangeSet = { added: [], changed: [], removed: [] };

/** Extends `ReleaseChanges` with what the unpublished sign counts, and with what is left once they are published. */
export const ReleaseChangesExtensions = {
  /** What a publish would change right after `release` made everything saved public: nothing. */
  none(release: ProductRelease): ReleaseChanges {
    const { productCount, collectionCount } = release;
    return {
      fingerprint: '',
      liveRelease: release,
      productCount,
      collectionCount,
      hasChanges: false,
      products: NoChanges,
      collections: NoChanges,
      feed: [],
    };
  },

  /** Counts the products, collections and feed-wide settings a publish would touch. */
  count({ products, collections, feed }: ReleaseChanges): number {
    return sizeOf(products) + sizeOf(collections) + feed.length;
  },
} as const;
