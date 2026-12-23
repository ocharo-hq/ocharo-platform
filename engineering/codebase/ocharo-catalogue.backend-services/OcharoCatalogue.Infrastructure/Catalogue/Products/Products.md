# Products

*Last updated: 2026-12-23*

Handlers, validators and services for products: editing, history, bulk actions, copy and stock.

- A bulk command saves every product it can change in one transaction, or none when one of them was saved elsewhere
  meanwhile. `{ changed, skipped }` names each product left as it was, as `{id}: {reason}`; `changed` is 0 on a clash.
- Changed wording of an approved language is saved as a draft, in the editor, the copy grid and an import, even when
  the request says `approved`; a second save approves it. Unchanged wording keeps the status sent.
- An additional language left out of the copy keeps its stored text; one sent as `null`, or as a blank draft, is
  removed.
- `bulk`, `copy`, `new` and `stock` are no ids for a new product, created or imported: fixed routes hold those places.
- A product stored past a later bound stays editable: its images and review notes may stay or shrink, never grow, and a
  review note keeps an id longer than the bound.
- A change summary is cut to 200 characters on a whole character; one holding a NUL answers 400.
- The next variant follows the highest `{garmentType}-vNN` id of at most four digits, over every product: one moved to
  another garment type keeps its id. A copy starts with no stock.
- `ProductSaveService` is the one write path: a create, a save over the edited revision, or a bulk range.
- A product row's `wholesalePrice` is the band that starts at ten pieces, null when none does; a stored 0 stays 0, as in
  the web app's price sheet. A public price leaves out every band of 0: `retail` is the band at 1, `wholesale` the band
  at 10, and a sheet with no price left has no `pricing`.
- A save on an older revision answers 409 `stale_revision` before its content is judged: what it names, such as an
  image or a size, may have been right for the product the caller read.
- `names` on a list row holds the name in every content language that has one (`ContentNames`), beside `nameUz`,
  `nameRu` and `nameEn`.
- `ProductPublicationEligibility` owns the price band rules, `CatalogueBounds` the lengths and counts.
