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
- After it nothing goes public by itself, so no release the host makes undoes it (below).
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

`SystemProductReleaseService` runs at every boot, before the first request, and after `import-sqlite`. Its releases
name nobody, carry `isMadeBySystem` and say why in their note. The rule (`EarlierBuildDraftService`), in two cases:

1. No save since the live release (ever, before the first one) names a person: the boot releases all that is saved,
   whole and unchecked. The first upgrade is this case.
2. A save since then names a person, or an owner put the live release back: nothing new goes public by itself. The boot
   only takes off the products and collections that an earlier build hid since, unless a person's save had hidden them.
3. Everything else in case 2 waits: `GET releases/changes` lists it, the log counts it (8297), and a person publishes.
4. No difference for the public makes no release, and several hosts at once make at most one.
5. After a withdrawal a boot makes none. In case 2 without a live release it makes none either: the feed answers 503.

The reason: a build that names nobody showed every save at once, so what it saved was public already. Once a person
saves too, the next save of such a build carries that edit inside it, and nothing tells the two apart for certain. So
the saved state is released whole or not at all.

What names a person:

- A product revision with `saved_by_subject` or `saved_by_name`. What the host saves itself, such as the first products
  of an empty store, carries the name `Catalogue`: no earlier build showed it, so it counts too.
- A collection by `saved_by_revision` and `saved_by_at`, the settings by `saved_by_revision`. An earlier build leaves
  them behind. The time is needed because a collection made again under an old id counts from revision 1.
- A row in `collection_deletions`, which only this build writes.

`ProductReleaseSources`, stored beside each release, keeps the last such save of every item (`PersonSave`), and a boot
looks for one that is not among them. Any save counts, a private note too. A publish reads the list before the saved
state and a boot after it, so a save that lands in between counts as made since. A release from before that shape does
not say, so nothing follows it until a person publishes.

What follows from the rule:

- Hidden is a product that is public in no language, and a collection that is unpublished or gone. A language, price or
  stock count that an earlier build took back waits with the rest, so the site shows it again until a publish.
- The last save that names a person since the live release decides who hid an item: the product's revision, and
  `is_hidden_by_person` for a collection, whose row keeps no history. A row an earlier build deleted keeps nothing, so
  that collection leaves, whatever a person had saved on it.
- What an owner put back although it is hidden as saved stays (`ProductReleaseHolds`), also through a release a boot
  makes. What an earlier build hides after that leaves.
- The write takes an advisory lock and looks again. A stopped run leaves nothing, because the release and its images are
  one transaction. A failed one stops the boot and the next boot starts over.
- A host from before releases neither reads nor writes these tables: running beside the new schema, it keeps serving the
  feed from the saved products. What it saves after a new host booted waits for a publish or the next boot.

## How long a release is kept

`ProductReleaseRetentionService` deletes what an old release shows and its hold on its images, at the start of the host
and then once a day. Every release keeps its row for good: number, dates, people, note, reason and counts.

A release keeps its content while one of these holds:

- it is among the newest `ProductReleases:KeptSnapshotCount` releases (20), the live one always;
- it was published within `ProductReleases:SnapshotRetention` (`90.00:00:00`).

`ProductReleases:SnapshotSweepInterval` (`1.00:00:00`) is the time between two passes; zero turns them off.
