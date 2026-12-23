-- @no-transaction
-- 004-release-history: which revision a name belongs to, the first publication of an edition published again, who
-- deleted a collection, and for product releases: made by the host or a person, put back from which one, made from
-- which saved revisions. A product release may lose its content and keep its row.
-- The release before it writes none of this. Each statement stands alone; a stopped run is started again from the top.

-- The release before updates the row and leaves the name, so the name counts only at the revision written beside it.
ALTER TABLE {{schema}}.collections ADD COLUMN IF NOT EXISTS saved_by_revision integer;

ALTER TABLE {{schema}}.settings ADD COLUMN IF NOT EXISTS saved_by_revision integer;

-- Set once an edition is published again; until then `published_at` is its first publication.
ALTER TABLE {{schema}}.catalogue_releases
    ADD COLUMN IF NOT EXISTS first_published_at         timestamptz,
    ADD COLUMN IF NOT EXISTS first_published_by_subject varchar(255),
    ADD COLUMN IF NOT EXISTS first_published_by_name    varchar(256);

ALTER TABLE {{schema}}.product_releases
    ADD COLUMN IF NOT EXISTS is_made_by_system boolean NOT NULL DEFAULT false
        CONSTRAINT ck_product_releases_system CHECK (NOT is_made_by_system OR published_by_subject IS NULL),
    ADD COLUMN IF NOT EXISTS source_release_id uuid
        CONSTRAINT fk_product_releases_source REFERENCES {{schema}}.product_releases (id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS sources_json text,
    ALTER COLUMN document DROP NOT NULL;

-- The collection as it was, since its own row is gone.
CREATE TABLE IF NOT EXISTS {{schema}}.collection_deletions (
    id                 uuid        NOT NULL,
    collection_id      text        NOT NULL,
    revision           integer     NOT NULL,
    saved_at           timestamptz NOT NULL,
    document           text        NOT NULL,
    deleted_at         timestamptz NOT NULL,
    deleted_by_subject varchar(255),
    deleted_by_name    varchar(256),

    CONSTRAINT pk_collection_deletions PRIMARY KEY (id)
);
