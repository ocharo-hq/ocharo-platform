import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';

/** Defines why the API refused a write it understood, or why a read has nothing to show yet. */
export const ProblemReason = {
  /** Refers to a write sent over an older revision than the stored one. */
  StaleRevision: 'stale_revision',
  /** Refers to a write that met another one in the database; the same write may be sent again. */
  Busy: 'busy',
  /** Refers to a new product or collection whose id is taken. */
  AlreadyExists: 'already_exists',
  /** Refers to an image the product shows already. */
  DuplicateImage: 'duplicate_image',
  /** Refers to an address another catalogue uses in the same language. */
  SlugTaken: 'slug_taken',
  /** Refers to a catalogue that is archived. */
  Archived: 'archived',
  /** Refers to a catalogue that is not archived. */
  NotArchived: 'not_archived',
  /** Refers to products or settings saved since a release was being prepared. */
  ProductsChanged: 'products_changed',
  /** Refers to an edition whose catalogue, products or settings were saved since. */
  ReleaseOutdated: 'release_outdated',
  /** Refers to a release that was withdrawn. */
  ReleaseWithdrawn: 'release_withdrawn',
  /** Refers to an address another catalogue still publishes at. */
  AddressHeld: 'address_held',
  /** Refers to public changes saved since they were read. */
  ChangesOutdated: 'changes_outdated',
  /** Refers to a publish that would change nothing. */
  NothingChanged: 'nothing_changed',
  /** Refers to a publish that would take products or collections off the public sites. */
  PublicationWouldRemove: 'publication_would_remove',
  /** Refers to a release a later one replaced. */
  ReleaseNotLive: 'release_not_live',
  /** Refers to an older release whose content was deleted. */
  SnapshotDeleted: 'snapshot_deleted',
  /** Refers to a public feed that no release was published to yet. */
  NoProductRelease: 'no_product_release',
} as const;

export type ProblemReason = (typeof ProblemReason)[keyof typeof ProblemReason];

/** Extends `ApiFailure` with the reason the API's problem names. */
export const ProblemReasonExtensions = {
  /** Whether a failure carries this reason. */
  is(failure: ApiFailure, reason: ProblemReason): boolean {
    return failure.problem?.reason === reason;
  },

  /** Whether the write was sent over an older revision, so that there is a newer version to read. */
  isStale(failure: ApiFailure): boolean {
    return ProblemReasonExtensions.is(failure, ProblemReason.StaleRevision);
  },

  /** Reads what a publish would take away, each as one readable line. */
  removed(failure: ApiFailure): string[] {
    const removed = failure.problem?.removed;
    return Array.isArray(removed) ? removed.filter((line): line is string => typeof line === 'string') : [];
  },
} as const;
