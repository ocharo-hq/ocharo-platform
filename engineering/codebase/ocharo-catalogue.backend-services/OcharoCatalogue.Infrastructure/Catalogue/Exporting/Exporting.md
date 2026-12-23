# Exporting

*Last updated: 2026-12-23*

Handlers, validators and services for JSON, CSV and workspace-schema exports.

- `catalogue.json` (`ocharo-catalogue/2`) holds settings, products, collections, designs (archived ones too) and
  prepared releases, `isCurrent` marking the published ones, and `productReleases`: every product release with who
  published it and why, and as `document` what it shows, null once that was deleted. It lists every stored image those
  documents name with its hash, size and Files id, not its bytes, and holds no earlier product or design revisions.
- It is written to a temporary file, one product release at a time, and sent from there.
