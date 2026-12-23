# Product releases

*Last updated: 2026-12-23*

Handlers and services for the releases behind the public product feed. A release holds the brand, price note, garment
types, published collections and every product that is public in at least one language, with approved copy, confirmed
prices and active images only.

## Publish

- `ProductReleaseDraftService` builds a release from the products, collections and settings as they are saved now.
- `GET releases/changes` compares that draft with the live release and answers a fingerprint. A publish names the
  fingerprint, so it publishes what was reviewed: a public fact saved meanwhile answers 409 `changes_outdated`. A
  private fact, such as a note or a piece count, does not.
- A publish that takes a product, one of its languages or a collection off the site answers 409
  `publication_would_remove` with the list in `removed`, until it is sent with `allowRemovals`. The problem has the
  shape Desk's publish answers.
- Images the live release does not show yet are read whole before the publish; a missing or damaged one refuses it.
- The highest revision is the live one unless it was withdrawn. A withdrawal does not bring the release before it back.
- `GET releases` answers a page of the history, newest first: 20 releases unless `pageSize` asks for up to 100.

## Put an older release back

- `GET releases/{id}/changes` and `POST releases/{id}/activate` review and approve it as a publish, through the same
  `ProductReleasePublicationService`. It makes a new release with the older one's content, whose `sourceReleaseId`
  names it, so the history keeps every step and the newest release is always the live one.
- The saved products stay as they are: what they changed since waits for the next publish again.
- What the older release shows otherwise than saved is kept with the new one, so no release the host makes undoes it.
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

`SystemProductReleaseService` runs at every boot, before the first request, and after `import-sqlite`. It makes the
first release of a store, and one after a rollback, when a build that makes no releases saved something. Its releases
name nobody, carry `isMadeBySystem` and say why in their note. `EarlierBuildDraftService` builds them by this rule:

1. It starts from the live release, or from an empty one when there is none; after a withdrawal it does nothing.
2. An item is taken as saved now only when no save of it since the one the release shows names anybody.
3. Even then a product stays as it is when it would newly show a fact that a save with a name holds.
4. An item an owner put back stays as it was put back, and all of this lasts until a person publishes.
5. When the public would see nothing new, no release is made: without a live one the feed keeps answering 503.

The reason: such a build showed every save to the public at once, so its own saves were public already. A save with a
name is an edit nobody approved, and the next save of such a build carries that edit inside it.

What "names nobody" means:

- A product revision with neither `saved_by_subject` nor `saved_by_name`. Every row from before migration `003` reads so,
  which is right: the build that saved it showed it. This build writes a person on each save, and `Catalogue` as the name
  on what the host saves itself, such as the first products of an empty store; those wait for a publish too.
- A collection or the settings by `saved_by_revision`, the last revision this build saved: an earlier build leaves it
  behind. A collection made again under an old id starts at revision 1, so `saved_by_at` tells the two saves apart.
- A collection that is gone without a row in `collection_deletions` was deleted by an earlier build, so it leaves.

What follows from the rule:

- Fact by fact (line 3): an earlier build can approve a draft or restore a revision a person wrote. Texts, prices, images,
  sizes, tags and stock are compared; a value that equals one a person saved waits for a publish too.
- A product a person listed in a collection while it was hidden stays out of that collection: no owner saw it there.
- A product whose garment type the released settings do not hold waits, and so do settings that drop the type of a
  released product.
- `ProductReleaseSources`, stored beside each release, keeps which saves it shows and what an owner put back. A release
  made before that shape says neither, so nothing is taken after it until a person publishes.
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
