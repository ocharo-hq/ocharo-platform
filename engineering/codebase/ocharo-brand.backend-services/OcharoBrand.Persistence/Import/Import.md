# Import

*Last updated: 2026-12-23*

The one-time copy of the retired SQLite store, its file key ring and a check of its local blobs: `LegacySqliteImport`
copies every row PostgreSQL lacks, verifies each table by row count and per-row SHA-256 digests, discloses the images
of the copied releases, and retires the file; `LegacySqliteSettings` says where the store sits; `LegacySqliteImportReport` is the `import-result` line.
