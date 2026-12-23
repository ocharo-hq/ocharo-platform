# Exporting

*Last updated: 2026-12-23*

Handlers, validators and services for JSON, CSV and workspace-schema exports.

- `catalogue.json` (`ocharo-catalogue/2`) holds settings, products, collections, designs (archived ones too) and
  prepared releases, `isCurrent` marking the published ones. It lists every stored image those documents name with its
  hash, size and Files id, not its bytes, and holds no earlier product or design revisions.
