-- @no-transaction
-- @lock-timeout 2
-- 016-design-slugs-and-release-activations: a document's public address beside its head, so a search opens no snapshot,
-- and who made an earlier release live again, and when.
-- Runs beside the serving release: every step holds one table or 100 designs for a moment, new columns start empty, and
-- the trigger keeps the address of what that release still saves. An activation made by that release stays unrecorded.
-- Safe to run again after a stopped run: the fill goes on after the last batch it committed.

-- Public reads open the releases, so this step takes the table at once or tries again, and never makes a read queue.
-- Up to 20 seconds of tries stay under the client's 30-second command limit; the runner then repeats the 55P03.
DO $$
BEGIN
    FOR attempt IN 1..100 LOOP
        BEGIN
            LOCK TABLE commerce.releases IN ACCESS EXCLUSIVE MODE NOWAIT;
            ALTER TABLE commerce.releases
                ADD COLUMN IF NOT EXISTS activated_at timestamptz,
                ADD COLUMN IF NOT EXISTS activated_by text,
                DROP CONSTRAINT IF EXISTS releases_activation_check;
            ALTER TABLE commerce.releases ADD CONSTRAINT releases_activation_check
                CHECK ((activated_at IS NULL) = (activated_by IS NULL)) NOT VALID;
            RETURN;
        EXCEPTION WHEN lock_not_available THEN
            IF attempt = 100 THEN
                RAISE;
            END IF;
            PERFORM pg_sleep(0.2);
        END;
    END LOOP;
END;
$$;
ALTER TABLE commerce.releases VALIDATE CONSTRAINT releases_activation_check;

ALTER TABLE design_documents.documents ADD COLUMN IF NOT EXISTS slug text;

CREATE OR REPLACE FUNCTION design_documents.follow_revision_slug() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    saved text := NEW.snapshot->'catalogue'->>'slug';
BEGIN
    UPDATE design_documents.documents SET slug = saved
    WHERE organization_id = NEW.organization_id AND id = NEW.document_id AND slug IS DISTINCT FROM saved;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER document_slug_follows AFTER INSERT ON design_documents.revisions
    FOR EACH ROW EXECUTE FUNCTION design_documents.follow_revision_slug();

-- The last catalogue the fill is done with; made after the trigger, which keeps every filled address right from there.
CREATE TABLE IF NOT EXISTS design_documents.slug_fill(organization_id uuid NOT NULL, document_id uuid NOT NULL);

-- Reads 100 catalogues without a lock, writes their addresses at once and commits. A design saved in between no longer
-- matches the revision read, and keeps its newer address. One a save holds is waited for with nothing held, up to 20
-- seconds; the runner then repeats the 55P03. The client's 30-second limit counts from the last message, so each batch
-- sends one.
DO $$
DECLARE
    after_organization uuid;
    after_document uuid;
    organizations uuid[];
    documents uuid[];
    revisions int[];
    slugs text[];
    held int;
    seen int := 0;
BEGIN
    SELECT organization_id, document_id INTO after_organization, after_document FROM design_documents.slug_fill;
    IF NOT FOUND THEN
        after_organization := '00000000-0000-0000-0000-000000000000';
        after_document := after_organization;
        INSERT INTO design_documents.slug_fill VALUES (after_organization, after_document);
        COMMIT;
    END IF;
    LOOP
        SELECT array_agg(d.organization_id ORDER BY d.organization_id, d.id),
            array_agg(d.id ORDER BY d.organization_id, d.id),
            array_agg(d.current_revision ORDER BY d.organization_id, d.id),
            array_agg(r.snapshot->'catalogue'->>'slug' ORDER BY d.organization_id, d.id)
        INTO organizations, documents, revisions, slugs
        FROM (
            SELECT organization_id, id, current_revision FROM design_documents.documents
            WHERE kind = 'catalogue' AND (organization_id, id) > (after_organization, after_document)
            ORDER BY organization_id, id LIMIT 100
        ) d
        LEFT JOIN design_documents.revisions r
            ON r.organization_id = d.organization_id AND r.document_id = d.id AND r.revision = d.current_revision;
        EXIT WHEN documents IS NULL;

        FOR attempt IN 1..200 LOOP
            WITH free AS (
                SELECT d.organization_id, d.id, b.slug
                FROM unnest(organizations, documents, revisions, slugs) AS b(organization_id, id, revision, slug)
                JOIN design_documents.documents d ON d.organization_id = b.organization_id AND d.id = b.id
                    AND d.current_revision = b.revision AND d.slug IS DISTINCT FROM b.slug
                FOR NO KEY UPDATE OF d SKIP LOCKED
            )
            UPDATE design_documents.documents d SET slug = free.slug
            FROM free WHERE d.organization_id = free.organization_id AND d.id = free.id;

            SELECT count(*) INTO held
            FROM unnest(organizations, documents, revisions, slugs) AS b(organization_id, id, revision, slug)
            JOIN design_documents.documents d ON d.organization_id = b.organization_id AND d.id = b.id
                AND d.current_revision = b.revision AND d.slug IS DISTINCT FROM b.slug;
            EXIT WHEN held = 0;
            COMMIT;
            IF attempt = 200 THEN
                RAISE EXCEPTION 'A save held % designs for 20 seconds; the next run goes on from them.', held
                    USING ERRCODE = 'lock_not_available';
            END IF;
            RAISE INFO 'Waiting for % designs a save holds.', held;
            PERFORM pg_sleep(0.1);
        END LOOP;

        seen := seen + cardinality(documents);
        after_organization := organizations[cardinality(organizations)];
        after_document := documents[cardinality(documents)];
        UPDATE design_documents.slug_fill SET organization_id = after_organization, document_id = after_document;
        COMMIT;
        RAISE INFO 'Addresses of % catalogues are filled.', seen;
    END LOOP;
END;
$$;
DROP TABLE IF EXISTS design_documents.slug_fill;
