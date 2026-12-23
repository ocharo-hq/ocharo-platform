-- 002-product-releases: what the public product feed serves. One row per publication with the whole feed as it was
-- approved, who published it and why, and the images it shows. The highest revision is live unless it is withdrawn.
-- It only adds tables, so the release before it keeps running; it reads and writes neither. The first row is made by
-- the host that reads them, at its first boot, with the code that makes every later one.

CREATE TABLE IF NOT EXISTS {{schema}}.product_releases (
    id                   uuid          NOT NULL,
    revision             integer       NOT NULL,
    note                 varchar(1000) NOT NULL,
    product_count        integer       NOT NULL,
    collection_count     integer       NOT NULL,
    published_at         timestamptz   NOT NULL,
    published_by_subject varchar(255),
    published_by_name    varchar(256),
    withdrawn_at         timestamptz,
    withdrawn_by_subject varchar(255),
    withdrawn_by_name    varchar(256),
    withdrawal_reason    varchar(1000),
    document             text          NOT NULL,

    CONSTRAINT pk_product_releases PRIMARY KEY (id),
    CONSTRAINT uq_product_releases_revision UNIQUE (revision),
    CONSTRAINT ck_product_releases_revision CHECK (revision >= 1),
    CONSTRAINT ck_product_releases_note CHECK (note ~ '\S'),
    CONSTRAINT ck_product_releases_counts CHECK (product_count >= 0 AND collection_count >= 0),
    CONSTRAINT ck_product_releases_withdrawal CHECK (
        (withdrawn_at IS NULL AND withdrawal_reason IS NULL
            AND withdrawn_by_subject IS NULL AND withdrawn_by_name IS NULL)
        OR (withdrawn_at IS NOT NULL AND withdrawal_reason IS NOT NULL AND withdrawal_reason ~ '\S'))
);

-- Every image a release shows. The key to `media_blobs` refuses to delete an image a release still names.
CREATE TABLE IF NOT EXISTS {{schema}}.product_release_images (
    release_id uuid        NOT NULL,
    sha256     varchar(64) NOT NULL,

    CONSTRAINT pk_product_release_images PRIMARY KEY (release_id, sha256),
    CONSTRAINT fk_product_release_images_release FOREIGN KEY (release_id)
        REFERENCES {{schema}}.product_releases (id) ON DELETE CASCADE,
    CONSTRAINT fk_product_release_images_media FOREIGN KEY (sha256)
        REFERENCES {{schema}}.media_blobs (sha256) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS ix_product_release_images_sha256 ON {{schema}}.product_release_images (sha256);
