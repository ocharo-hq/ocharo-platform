-- Drops the people and the reasons a release left products out; both are lost. Artifacts stored meanwhile stay as
-- they are, readable either way.

ALTER TABLE {{schema}}.catalogue_release_assets ALTER COLUMN bytes SET STORAGE EXTENDED;

ALTER TABLE {{schema}}.catalogue_releases
    DROP COLUMN IF EXISTS withdrawn_by_name,
    DROP COLUMN IF EXISTS withdrawn_by_subject,
    DROP COLUMN IF EXISTS published_by_name,
    DROP COLUMN IF EXISTS published_by_subject,
    DROP COLUMN IF EXISTS prepared_by_name,
    DROP COLUMN IF EXISTS prepared_by_subject,
    DROP COLUMN IF EXISTS excluded_products_json;

ALTER TABLE {{schema}}.settings
    DROP COLUMN IF EXISTS saved_by_name,
    DROP COLUMN IF EXISTS saved_by_subject;

ALTER TABLE {{schema}}.collections
    DROP COLUMN IF EXISTS saved_by_name,
    DROP COLUMN IF EXISTS saved_by_subject;

ALTER TABLE {{schema}}.catalogue_design_revisions
    DROP COLUMN IF EXISTS saved_by_name,
    DROP COLUMN IF EXISTS saved_by_subject;

ALTER TABLE {{schema}}.product_revisions
    DROP COLUMN IF EXISTS saved_by_name,
    DROP COLUMN IF EXISTS saved_by_subject;
