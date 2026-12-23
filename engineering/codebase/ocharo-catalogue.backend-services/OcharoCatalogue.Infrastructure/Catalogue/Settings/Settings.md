# Settings

*Last updated: 2026-12-23*

Handlers, validators and services for catalogue settings: brand name, garment types, size preset, contact lines and
price note.

- A save trims text and drops blank lines and repeated sizes; a garment key stays as sent and must be a slug.
- Text or a count over its `CatalogueBounds` value, or a null list entry, refuses the whole save and names the field.
- The repository refuses a save that leaves out a garment type a product still has.
- A save on another revision than the saved one is a conflict, before its content is judged.
