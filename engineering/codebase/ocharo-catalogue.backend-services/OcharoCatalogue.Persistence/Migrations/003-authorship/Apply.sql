-- @no-transaction
-- 003-authorship: who saved each revision, and who prepared, published and withdrew each catalogue release.
-- Every column is nullable and rows from before keep null, so the release before it keeps writing beside it.
-- Each statement stands alone and holds one table for a moment; a stopped run is started again from the top.

ALTER TABLE {{schema}}.product_revisions
    ADD COLUMN IF NOT EXISTS saved_by_subject varchar(255),
    ADD COLUMN IF NOT EXISTS saved_by_name    varchar(256);

ALTER TABLE {{schema}}.catalogue_design_revisions
    ADD COLUMN IF NOT EXISTS saved_by_subject varchar(255),
    ADD COLUMN IF NOT EXISTS saved_by_name    varchar(256);

ALTER TABLE {{schema}}.collections
    ADD COLUMN IF NOT EXISTS saved_by_subject varchar(255),
    ADD COLUMN IF NOT EXISTS saved_by_name    varchar(256);

ALTER TABLE {{schema}}.settings
    ADD COLUMN IF NOT EXISTS saved_by_subject varchar(255),
    ADD COLUMN IF NOT EXISTS saved_by_name    varchar(256);

ALTER TABLE {{schema}}.catalogue_releases
    ADD COLUMN IF NOT EXISTS excluded_products_json text,
    ADD COLUMN IF NOT EXISTS prepared_by_subject    varchar(255),
    ADD COLUMN IF NOT EXISTS prepared_by_name       varchar(256),
    ADD COLUMN IF NOT EXISTS published_by_subject   varchar(255),
    ADD COLUMN IF NOT EXISTS published_by_name      varchar(256),
    ADD COLUMN IF NOT EXISTS withdrawn_by_subject   varchar(255),
    ADD COLUMN IF NOT EXISTS withdrawn_by_name      varchar(256);

-- New artifacts are kept uncompressed, so a download reads any part of one without unpacking what comes before it.
ALTER TABLE {{schema}}.catalogue_release_assets ALTER COLUMN bytes SET STORAGE EXTERNAL;
