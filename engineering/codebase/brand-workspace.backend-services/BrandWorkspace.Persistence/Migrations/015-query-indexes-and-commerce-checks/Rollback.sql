-- Reverse 015-query-indexes-and-commerce-checks: drops the constraints and indexes it added; no row changes.
-- Idempotent: every drop is IF EXISTS.

-- Both tables are locked in the order the public read takes them, so this drop cannot deadlock with it.
DO $$
BEGIN
    LOCK TABLE commerce.releases, commerce.profiles IN ACCESS EXCLUSIVE MODE;
    ALTER TABLE commerce.profiles DROP CONSTRAINT IF EXISTS profiles_active_release_fk;
END;
$$;

ALTER TABLE commerce.creative_imports DROP CONSTRAINT IF EXISTS creative_imports_snapshot_check;

ALTER TABLE commerce.releases
    DROP CONSTRAINT IF EXISTS releases_withdrawal_check,
    DROP CONSTRAINT IF EXISTS releases_note_check,
    DROP CONSTRAINT IF EXISTS releases_snapshot_check,
    DROP CONSTRAINT IF EXISTS releases_revision_check,
    DROP CONSTRAINT IF EXISTS releases_brand_release_key;

ALTER TABLE commerce.revisions
    DROP CONSTRAINT IF EXISTS revisions_snapshot_check,
    DROP CONSTRAINT IF EXISTS revisions_revision_check;

ALTER TABLE commerce.profiles
    DROP CONSTRAINT IF EXISTS profiles_public_slug_check,
    DROP CONSTRAINT IF EXISTS profiles_current_revision_check;

-- A stopped run can leave the key's index without its constraint.
DROP INDEX CONCURRENTLY IF EXISTS commerce.releases_brand_release_key;
DROP INDEX CONCURRENTLY IF EXISTS preparation.drafts_by_updated;
DROP INDEX CONCURRENTLY IF EXISTS commerce.creative_imports_by_brand;
DROP INDEX CONCURRENTLY IF EXISTS sourcing.contact_routes_by_person;
DROP INDEX CONCURRENTLY IF EXISTS sourcing.media_by_received;
