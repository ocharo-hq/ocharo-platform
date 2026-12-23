# Presentation

_Last updated: 2026-12-23_

Pages and their parts in SDK components: the product places, both designers and their canvas, the published reader, the web edition both the reader and the web designer's preview render (`common/WebEditionView.vue`), the shared result states and the frame's sidebar and phone bar.

- **Refresh**: every page uses the SDK's `RefreshButton`.
- **Releases**: `releases/ReleasesPage.vue` shows what is live, what waits and the history. `releases/components/UnpublishedSign.vue` is the one quiet sign on the pages that edit public facts, and shows nothing while all is public.
- **Focus**: a control that leaves the page with its own action hands the focus to the heading or button named in `common/UseFocusReturn.ts`; `common/UseShowAll.ts` moves it to the first row a long list adds.
- **Prepared editions**: `design/WaitingEditionsList.vue` lists those nobody published, and `design/EditionReviewModal.vue` shows the stored web page and PDF pages before the publish.
- **Stale saves**: `catalogue/RevisionConflict.vue` shows the fields that differ, with the choice between the two versions; a price sheet shows it under the product.
- **Collapsed sidebar**: its labels stay for assistive technology and show as tooltips. The phone bar is hidden from tablets up and in print.
- **Tags**: `catalogue/components/TagInput.vue` adds an entry on Enter, Tab, a comma or leaving the field.
- **Published PDF pages**: the reader shows each page's preview; print takes the original image and the download its PDF.
