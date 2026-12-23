-- @no-transaction
-- 015-query-indexes-and-commerce-checks: indexes for four shipped queries, and the commerce bounds 005 left to code.
-- Rows that would break a new constraint are counted first, so a database holding any stops with nothing changed.
-- Public reads stay open: indexes build concurrently, constraints are added NOT VALID, and the one step that needs
-- two tables takes both at once or neither, so it never waits for a writer while it holds one.
-- The head foreign key is deferred: a publish points the profile at its release before it inserts the release.
-- Safe to run again after a stopped run: the runner first drops an invalid index that this file names.

DO $$
DECLARE
    violations text;
BEGIN
    SELECT string_agg(format('%s (%s rows)', rule, broken), '; ' ORDER BY rule) INTO violations
    FROM (
        SELECT 'commerce.profiles.current_revision below 1' AS rule, count(*) AS broken
            FROM commerce.profiles WHERE current_revision < 1
        UNION ALL
        SELECT 'commerce.profiles.public_slug not a slug of 1-100 characters', count(*)
            FROM commerce.profiles WHERE NOT (length(public_slug) <= 100 AND public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
        UNION ALL
        SELECT 'commerce.profiles.active_release_id without a release of its brand', count(*)
            FROM commerce.profiles p
            WHERE p.active_release_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM commerce.releases r
                WHERE r.organization_id = p.organization_id AND r.brand_id = p.brand_id AND r.id = p.active_release_id)
        UNION ALL
        SELECT 'commerce.revisions revision below 1 or snapshot not an object', count(*)
            FROM commerce.revisions WHERE revision < 1 OR jsonb_typeof(snapshot) <> 'object'
        UNION ALL
        SELECT 'commerce.releases revision below 1 or snapshot not an object', count(*)
            FROM commerce.releases WHERE revision < 1 OR source_revision < 1 OR jsonb_typeof(snapshot) <> 'object'
        UNION ALL
        SELECT 'commerce.releases.note not 1-1000 characters', count(*)
            FROM commerce.releases WHERE length(note) NOT BETWEEN 1 AND 1000
        UNION ALL
        SELECT 'commerce.releases withdrawal without its time, person and reason of 1-1000 characters', count(*)
            FROM commerce.releases
            WHERE NOT ((withdrawn_at IS NULL AND withdrawn_by IS NULL AND withdrawal_reason IS NULL)
                OR (withdrawn_at IS NOT NULL AND withdrawn_by IS NOT NULL AND withdrawal_reason IS NOT NULL
                    AND length(withdrawal_reason) BETWEEN 1 AND 1000))
        UNION ALL
        SELECT 'commerce.creative_imports.snapshot not an object', count(*)
            FROM commerce.creative_imports WHERE jsonb_typeof(snapshot) <> 'object'
    ) AS counted
    WHERE broken > 0;

    IF violations IS NOT NULL THEN
        RAISE EXCEPTION 'Migration 015 changed no row; fix these rows first: %', violations USING ERRCODE = '23514';
    END IF;
END;
$$;

-- The supplier gallery without a supplier, a person's routes on delete, a brand's imports, drafts of every brand,
-- and the key the head foreign key names.
CREATE INDEX CONCURRENTLY IF NOT EXISTS media_by_received
    ON sourcing.media(organization_id, received_at DESC NULLS LAST, created_at DESC, id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS contact_routes_by_person
    ON sourcing.contact_routes(organization_id, person_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS creative_imports_by_brand
    ON commerce.creative_imports(organization_id, brand_id, created_at DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS drafts_by_updated
    ON preparation.drafts(organization_id, updated_at DESC, id);
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS releases_brand_release_key
    ON commerce.releases(organization_id, brand_id, id);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'commerce.releases'::regclass AND conname = 'releases_brand_release_key') THEN
        ALTER TABLE commerce.releases
            ADD CONSTRAINT releases_brand_release_key UNIQUE USING INDEX releases_brand_release_key;
    END IF;
END;
$$;

-- Added only when missing: dropping it again would lock both tables at once.
-- A publish and a withdrawal write the two tables in opposite orders, so waiting for either could deadlock with one.
-- Up to 20 seconds of tries stay under the client's 30-second command limit; the runner then repeats the 55P03.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'commerce.profiles'::regclass AND conname = 'profiles_active_release_fk') THEN
        RETURN;
    END IF;
    FOR attempt IN 1..100 LOOP
        BEGIN
            LOCK TABLE commerce.profiles, commerce.releases IN SHARE ROW EXCLUSIVE MODE NOWAIT;
            ALTER TABLE commerce.profiles ADD CONSTRAINT profiles_active_release_fk
                FOREIGN KEY (organization_id, brand_id, active_release_id)
                REFERENCES commerce.releases(organization_id, brand_id, id) DEFERRABLE INITIALLY DEFERRED NOT VALID;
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
ALTER TABLE commerce.profiles VALIDATE CONSTRAINT profiles_active_release_fk;

ALTER TABLE commerce.profiles
    DROP CONSTRAINT IF EXISTS profiles_current_revision_check,
    ADD CONSTRAINT profiles_current_revision_check CHECK (current_revision > 0) NOT VALID,
    DROP CONSTRAINT IF EXISTS profiles_public_slug_check,
    ADD CONSTRAINT profiles_public_slug_check
        CHECK (length(public_slug) <= 100 AND public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$') NOT VALID;
ALTER TABLE commerce.profiles
    VALIDATE CONSTRAINT profiles_current_revision_check,
    VALIDATE CONSTRAINT profiles_public_slug_check;

ALTER TABLE commerce.revisions
    DROP CONSTRAINT IF EXISTS revisions_revision_check,
    ADD CONSTRAINT revisions_revision_check CHECK (revision > 0) NOT VALID,
    DROP CONSTRAINT IF EXISTS revisions_snapshot_check,
    ADD CONSTRAINT revisions_snapshot_check CHECK (jsonb_typeof(snapshot) = 'object') NOT VALID;
ALTER TABLE commerce.revisions
    VALIDATE CONSTRAINT revisions_revision_check,
    VALIDATE CONSTRAINT revisions_snapshot_check;

ALTER TABLE commerce.releases
    DROP CONSTRAINT IF EXISTS releases_revision_check,
    ADD CONSTRAINT releases_revision_check CHECK (revision > 0 AND source_revision > 0) NOT VALID,
    DROP CONSTRAINT IF EXISTS releases_snapshot_check,
    ADD CONSTRAINT releases_snapshot_check CHECK (jsonb_typeof(snapshot) = 'object') NOT VALID,
    DROP CONSTRAINT IF EXISTS releases_note_check,
    ADD CONSTRAINT releases_note_check CHECK (length(note) BETWEEN 1 AND 1000) NOT VALID,
    DROP CONSTRAINT IF EXISTS releases_withdrawal_check,
    ADD CONSTRAINT releases_withdrawal_check
        CHECK ((withdrawn_at IS NULL AND withdrawn_by IS NULL AND withdrawal_reason IS NULL)
            OR (withdrawn_at IS NOT NULL AND withdrawn_by IS NOT NULL AND withdrawal_reason IS NOT NULL
                AND length(withdrawal_reason) BETWEEN 1 AND 1000)) NOT VALID;
ALTER TABLE commerce.releases
    VALIDATE CONSTRAINT releases_revision_check,
    VALIDATE CONSTRAINT releases_snapshot_check,
    VALIDATE CONSTRAINT releases_note_check,
    VALIDATE CONSTRAINT releases_withdrawal_check;

ALTER TABLE commerce.creative_imports
    DROP CONSTRAINT IF EXISTS creative_imports_snapshot_check,
    ADD CONSTRAINT creative_imports_snapshot_check CHECK (jsonb_typeof(snapshot) = 'object') NOT VALID;
ALTER TABLE commerce.creative_imports VALIDATE CONSTRAINT creative_imports_snapshot_check;
