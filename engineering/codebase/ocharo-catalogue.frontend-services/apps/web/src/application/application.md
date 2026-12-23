# Application

_Last updated: 2026-12-23_

Orchestration hooks: the frame's feedback, the question before unsaved edits are left (`common/UseUnsavedGuard.ts`), the mappers from a draft and from a release to one web edition, the query-backed catalogue settings and brand kit, the product, collection, stock, copy and price commands, the catalogue gallery with its archive, the design documents, the Ocharo session, the interface language (English only, whatever is stored or the browser prefers, until the SDKs' translation layer improves; authored catalogue languages are content and stay a separate choice) and the app menu's addresses.

- **Collections**: `UseCollections.ts` holds the list and `UseCollectionForm.ts` the open collection. A save or delete refused with the reason `stale_revision` reads the stored collection and offers to keep the edits or take theirs. `UseDeletedCollections.ts` reads who deleted which one, once somebody asks.
- **Catalogue document**: opening one also reads its releases, without holding the designer; until that read answers, the publication card claims no status.
- **Product releases**: `releases/UseReleaseChanges.ts` is the one cached read of what is saved and not public yet; every save marks it out of date, and the pages' sign and the Releases page share it. `UseProductReleases.ts` publishes, withdraws and brings an older release back; `UseReleaseAccess.ts` says who may.
- **What a page shows after a write**: one composable owns the state, `releases/UseProductReleases.ts` for the releases and `design/UseCatalogueRelease.ts` for a catalogue's editions. After a write the page shows what the write answered, also when the read after it fails. It reads again when it opens, when its tab is shown again or its session is back (`common/UseReadAgain.ts`), and after an answer that was lost or says the page is out of date. A failed read nobody asked for changes nothing on screen.
- **Kept work**: text that outlives a session or a visit is saved against the revision it was typed over, a price against the stored price, so a colleague's later change ends in the usual choice. Nothing kept is saved before its author presses a button, also on a page that stayed open. `common/UseRecoveryCopy.ts` keeps the forms and sheets, `catalogue/UsePriceRecovery.ts` the prices, `design/UseDraftRecovery.ts` the designs.
- **Prepared editions**: `design/UseEditionReview.ts` opens one that waits, whoever prepared it, and a publish sends its id. The API says which edition is current, which is outdated and what it left out.
- **People and times**: `common/UseRecordText.ts` words who and when for every history: a name, "the system" for what the host made, "unknown" where nobody was recorded.
- **Settings**: a failed read is reported once and keeps the last settings.
- **Refusals**: `describeRefusal` shows the API's own sentence for a broken rule, a lost write or an unusable file; every other failure gets the app's copy.
