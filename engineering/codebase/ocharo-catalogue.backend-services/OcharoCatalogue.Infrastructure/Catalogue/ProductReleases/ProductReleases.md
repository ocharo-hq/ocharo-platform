# Product releases

*Last updated: 2026-12-23*

Handlers and services for the releases behind the public product feed. A release holds the brand, price note, garment
types, published collections and every product that is public in at least one language, with approved copy, confirmed
prices and active images only.

## Publish

- `ProductReleaseDraftService` builds a release from the products, collections and settings as they are saved now; the
  host's own releases are built by it too.
- `GET releases/changes` compares that draft with the live release and answers a fingerprint. A publish names the
  fingerprint, so it publishes what was reviewed: a public fact saved meanwhile answers 409 `changes_outdated`. A
  private fact, such as a note or a piece count, does not.
- A publish that takes a product, one of its languages or a collection off the site answers 409
  `publication_would_remove` with the list in `removed`, until it is sent with `allowRemovals`. The problem has the
  shape Desk's publish answers.
- Images the live release does not show yet are read whole before the publish; a missing or damaged one refuses it.
- The highest revision is the live one unless it was withdrawn. A withdrawal does not bring the release before it back.

## Put an older release back

- `GET releases/{id}/changes` and `POST releases/{id}/activate` review and approve it as a publish, through the same
  `ProductReleasePublicationService`. It makes a new release with the older one's content, whose `sourceReleaseId`
  names it, so the history keeps every step and the newest release is always the live one.
- The saved products stay as they are: what they changed since waits for the next publish again.
- A withdrawn release never comes back (`release_withdrawn`), and one whose content was deleted cannot
  (`snapshot_deleted`).

## Feed

- The feed and `MediaAccessService` read releases only, so an edit shows after the next publish. Availability is part
  of the release too: a product sold out since stays "in stock" in the feed until then.
- Before the first release the feed answers 503 `no_product_release`, never an empty list, because a site that reads
  an empty feed takes every product down.
- `release` names the release behind the answer. After a withdrawal it carries `isWithdrawn: true` beside empty lists;
  empty lists with `isWithdrawn: false` mean a publish took the last product off.
- Products and collections with the same sort order follow by id, so a tie never changes places.
- `ProductReleaseCache` keeps the newest release parsed. Which release is live is asked of the database on every read.

## Releases the host makes

`SystemProductReleaseService` runs at every boot, before the first request, and after `import-sqlite`. Its releases name
nobody, carry `isMadeBySystem` and say why in their note.

- The first release: when there is none and at least one product is public.
- A release after a rollback: when a version that makes no releases saved a product, a collection or the settings, or
  deleted a collection, after the live release was made. That version showed every save to the public at once, so
  the new release holds everything as it is saved now, a change that still waited for a publish included.
- Each release keeps the saved revisions it was made beside (`ProductReleaseSources`). A later save that names no
  person at its revision was made by such a version, because this one names everybody; the host itself saves only into
  an empty catalogue.
- No boot undoes a withdrawal: when the newest release was withdrawn, the feed stays empty until a person publishes.
- Several hosts at once make one release: the write takes an advisory lock and looks again. A stopped run leaves
  nothing, because the release and its images are one transaction. A failed one stops the boot and the next
  boot starts over.
- A host from before releases neither reads nor writes these tables: running beside the new schema, it keeps serving the
  feed from the saved products. What it saves after a new host booted waits for a publish or the next boot.

## How long a release is kept

`ProductReleaseRetentionService` deletes what an old release shows and its hold on its images, at the start of the host
and then once a day. Every release keeps its row for good: number, dates, people, note, reason and counts.

A release keeps its content while one of these holds:

- it is among the newest `ProductReleases:KeptSnapshotCount` releases (20), the live one always;
- it was published within `ProductReleases:SnapshotRetention` (`90.00:00:00`).

`ProductReleases:SnapshotSweepInterval` (`1.00:00:00`) is the time between two passes; zero turns them off.
