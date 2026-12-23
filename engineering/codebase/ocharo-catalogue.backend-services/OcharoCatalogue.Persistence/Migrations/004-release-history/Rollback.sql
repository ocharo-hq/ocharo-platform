-- Drops the record of deleted collections, first publications and what each product release was made from. A product
-- release whose content was deleted goes with its row, because the release before this one reads every content.

DROP TABLE IF EXISTS {{schema}}.collection_deletions;

ALTER TABLE {{schema}}.product_releases
    DROP COLUMN IF EXISTS sources_json,
    DROP COLUMN IF EXISTS source_release_id,
    DROP COLUMN IF EXISTS is_made_by_system;

DELETE FROM {{schema}}.product_releases WHERE document IS NULL;

ALTER TABLE {{schema}}.product_releases ALTER COLUMN document SET NOT NULL;

ALTER TABLE {{schema}}.catalogue_releases
    DROP COLUMN IF EXISTS first_published_by_name,
    DROP COLUMN IF EXISTS first_published_by_subject,
    DROP COLUMN IF EXISTS first_published_at;

ALTER TABLE {{schema}}.settings DROP COLUMN IF EXISTS saved_by_revision;

ALTER TABLE {{schema}}.collections DROP COLUMN IF EXISTS saved_by_revision;
