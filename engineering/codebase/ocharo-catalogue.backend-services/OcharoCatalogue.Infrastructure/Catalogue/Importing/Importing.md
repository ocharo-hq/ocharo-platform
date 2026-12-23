# Importing

*Last updated: 2026-12-23*

Handlers, validators and services for importing the workspace catalogue.

- The folder is the host's `Catalogue:SourceRoot`; a request cannot name one.
- Each record passes the same rules as the editor, before any of its images is stored. One that fails is a warning
  naming its folder, and the import goes on. An image that is missing, too large or not an image is left out with a
  warning.
- "Update existing" takes wording, codes, prices and the record's own review questions from the record. The catalogue
  keeps status, order, tags, notes, stock, made to order, added languages, questions the operator added, a size with
  pieces on hand, and each stored image's place, role, group, alt text and switch.
- A garment type settings do not have files the product as it already is, else as `look`; without `look` the record is
  refused.
- Older records may hold price bands that a new sheet may not use; overlapping or out-of-range bands are refused.
