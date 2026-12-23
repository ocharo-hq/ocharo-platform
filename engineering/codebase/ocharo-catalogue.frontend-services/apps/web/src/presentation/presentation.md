# Presentation

_Last updated: 2026-12-23_

Pages and their parts in SDK components: the product places, both designers and their canvas, the published reader, the web edition both the reader and the web designer's preview render (`common/WebEditionView.vue`), the shared result states and the frame's sidebar and phone bar.

- **Refresh**: every page uses the SDK's `RefreshButton`.
- **Stale saves**: `catalogue/RevisionConflict.vue` shows the fields that differ, with the choice between the two versions.
- **Collapsed sidebar**: its labels stay for assistive technology and show as tooltips. The phone bar is hidden from tablets up and in print.
- **Tags**: `catalogue/components/TagInput.vue` adds an entry on Enter, Tab, a comma or leaving the field.
- **Published PDF pages**: the reader shows each page's preview; print takes the original image and the download its PDF.
