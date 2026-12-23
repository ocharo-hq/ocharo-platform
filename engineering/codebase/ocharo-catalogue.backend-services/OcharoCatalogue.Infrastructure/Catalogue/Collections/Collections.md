# Collections

*Last updated: 2026-12-23*

Handlers, validators and services for named product collections.

- Text or a count over its `CatalogueBounds` value refuses the whole save and names the field.
- An update and a delete both name the revision the caller saw; a stale one is a conflict.
