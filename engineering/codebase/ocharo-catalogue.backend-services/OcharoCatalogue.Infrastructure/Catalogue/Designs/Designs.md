# Designs

*Last updated: 2026-12-23*

Handlers, validators and services for catalogue designs: saved layouts, revisions and archiving.

- A snapshot answers 400 for text the store cannot hold, half an emoji or a NUL, in a value or a key.
- A number may have 64 characters and an exponent up to 400 either way, which covers what a browser writes; PostgreSQL's
  `jsonb` refuses more, and the design list reads the stored snapshots with it.
- A save on an older revision, or of an archived design, is a conflict before the snapshot is judged.
- A save reads each product once to learn which of the design's images belong to one.
