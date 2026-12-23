-- @no-transaction
-- @lock-timeout 2
-- 016-design-slugs-and-release-activations: a document's public address beside its head, so a search opens no snapshot,
-- and who made an earlier release live again, and when.
-- Runs beside the serving release: every step holds one table for a moment, new columns start empty, and the trigger
-- keeps the address of what that release still saves. An activation made by that release stays unrecorded.
-- Safe to run again after a stopped run.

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

-- After the trigger: a document saved meanwhile no longer matches the revision read here, and keeps its newer address.
UPDATE design_documents.documents d SET slug = r.snapshot->'catalogue'->>'slug'
FROM design_documents.revisions r
WHERE d.slug IS NULL AND d.kind = 'catalogue'
    AND r.organization_id = d.organization_id AND r.document_id = d.id AND r.revision = d.current_revision
    AND r.snapshot->'catalogue'->>'slug' IS NOT NULL;
