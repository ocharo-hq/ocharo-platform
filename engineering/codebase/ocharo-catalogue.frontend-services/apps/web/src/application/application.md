# Application

_Last updated: 2026-12-23_

Orchestration hooks: the frame's feedback, the question before unsaved edits are left (`common/UseUnsavedGuard.ts`), the mappers from a draft and from a release to one web edition, the query-backed catalogue settings and brand kit, the product, collection, stock, copy and price commands, the catalogue gallery with its archive, the design documents, the Ocharo session, the interface language (English only, whatever is stored or the browser prefers, until the SDKs' translation layer improves; authored catalogue languages are content and stay a separate choice) and the app menu's addresses.

- **Collections**: `UseCollections.ts` holds the list and `UseCollectionForm.ts` the open collection. A save or delete refused as stale reads the stored collection and offers to keep the edits or take theirs.
- **Catalogue document**: opening one also reads its releases, without holding the designer; until that read answers, the publication card claims no status.
- **Settings**: a failed read is reported once and keeps the last settings.
- **Refusals**: `describeRefusal` shows the API's own sentence for a broken rule, a lost write or an unusable file; every other failure gets the app's copy.
