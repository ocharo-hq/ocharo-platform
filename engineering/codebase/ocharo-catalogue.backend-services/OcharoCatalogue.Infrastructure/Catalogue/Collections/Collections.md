# Collections

*Last updated: 2026-12-23*

Handlers, validators and services for named product collections.

- Text or a count over its `CatalogueBounds` value refuses the whole save and names the field.
- A delete keeps the collection as it was, with who deleted it and when (`GET deleted-collections`), since its id may
  be taken again.
- An update and a delete both name the revision the caller saw; a stale one is a conflict, before the content is judged.
