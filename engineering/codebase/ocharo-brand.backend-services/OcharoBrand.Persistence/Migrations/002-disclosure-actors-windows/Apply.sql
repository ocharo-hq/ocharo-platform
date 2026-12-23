-- 002-disclosure-actors-windows — who made each change, when an image became public, and windows that never overlap.

-- Stop before any change while scheduled appearances overlap, naming each pair.
DO $$
DECLARE
    clashes TEXT;
BEGIN
    SELECT string_agg(
        format('"%s" (%s) and "%s" (%s)',
            coalesce(a.json::jsonb ->> 'name', a.id), a.id, coalesce(b.json::jsonb ->> 'name', b.id), b.id),
        '; ' ORDER BY a.starts_at, a.id, b.id)
    INTO clashes
    FROM {{schema}}.appearances a
    JOIN {{schema}}.appearances b ON a.id < b.id AND a.starts_at < b.ends_at AND b.starts_at < a.ends_at
    WHERE a.status = 'scheduled' AND b.status = 'scheduled';

    IF clashes IS NOT NULL THEN
        RAISE EXCEPTION 'Scheduled appearances overlap: %. Cancel or move one of each pair in Brand, then migrate again.', clashes
            USING ERRCODE = 'exclusion_violation';
    END IF;
END $$;

ALTER TABLE {{schema}}.drafts
    ADD COLUMN IF NOT EXISTS updated_by_subject VARCHAR(255),
    ADD COLUMN IF NOT EXISTS updated_by_name    VARCHAR(256);

ALTER TABLE {{schema}}.draft_revisions
    ADD COLUMN IF NOT EXISTS saved_by_subject VARCHAR(255),
    ADD COLUMN IF NOT EXISTS saved_by_name    VARCHAR(256);

ALTER TABLE {{schema}}.logo_versions
    ADD COLUMN IF NOT EXISTS approved_at         TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS approved_by_subject VARCHAR(255),
    ADD COLUMN IF NOT EXISTS approved_by_name    VARCHAR(256);

ALTER TABLE {{schema}}.releases
    ADD COLUMN IF NOT EXISTS published_by_subject VARCHAR(255),
    ADD COLUMN IF NOT EXISTS published_by_name    VARCHAR(256);

ALTER TABLE {{schema}}.appearances
    ADD COLUMN IF NOT EXISTS revision             INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS scheduled_by_subject VARCHAR(255),
    ADD COLUMN IF NOT EXISTS scheduled_by_name    VARCHAR(256),
    ADD COLUMN IF NOT EXISTS updated_at           TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS updated_by_subject   VARCHAR(255),
    ADD COLUMN IF NOT EXISTS updated_by_name      VARCHAR(256);

ALTER TABLE {{schema}}.media_blobs
    ADD COLUMN IF NOT EXISTS disclosed_at TIMESTAMPTZ;

-- Every image of a published release, or of a scheduled appearance that has started, is public already.
UPDATE {{schema}}.media_blobs media
SET disclosed_at = shown.first_at
FROM (
    SELECT files.sha256, min(files.shown_at) AS first_at
    FROM (
        SELECT logo.value ->> 'sha256' AS sha256, r.published_at AS shown_at
        FROM {{schema}}.releases r
        CROSS JOIN LATERAL jsonb_each(
            CASE WHEN jsonb_typeof(r.json::jsonb -> 'logos') = 'object' THEN r.json::jsonb -> 'logos' ELSE '{}'::jsonb END) AS logo
        UNION ALL
        SELECT v.sha256, a.starts_at
        FROM {{schema}}.appearances a
        CROSS JOIN LATERAL jsonb_each_text(
            CASE WHEN jsonb_typeof(a.json::jsonb -> 'overrides') = 'object' THEN a.json::jsonb -> 'overrides' ELSE '{}'::jsonb END) AS chosen
        JOIN {{schema}}.logo_versions v ON v.id = chosen.value
        WHERE a.status = 'scheduled' AND a.starts_at <= now()
    ) files
    GROUP BY files.sha256
) shown
WHERE media.sha256 = shown.sha256 AND media.disclosed_at IS NULL;

ALTER TABLE {{schema}}.draft_revisions DROP CONSTRAINT IF EXISTS ck_draft_revisions_summary;
ALTER TABLE {{schema}}.draft_revisions ADD CONSTRAINT ck_draft_revisions_summary CHECK (char_length(summary) <= 200) NOT VALID;
ALTER TABLE {{schema}}.draft_revisions VALIDATE CONSTRAINT ck_draft_revisions_summary;

ALTER TABLE {{schema}}.logo_versions DROP CONSTRAINT IF EXISTS ck_logo_versions_slot;
ALTER TABLE {{schema}}.logo_versions ADD CONSTRAINT ck_logo_versions_slot
    CHECK (slot IN ('master', 'on-light', 'on-dark', 'avatar', 'favicon', 'social')) NOT VALID;
ALTER TABLE {{schema}}.logo_versions VALIDATE CONSTRAINT ck_logo_versions_slot;

ALTER TABLE {{schema}}.consumers DROP CONSTRAINT IF EXISTS ck_consumers_app;
ALTER TABLE {{schema}}.consumers ADD CONSTRAINT ck_consumers_app CHECK (char_length(app) <= 40) NOT VALID;
ALTER TABLE {{schema}}.consumers VALIDATE CONSTRAINT ck_consumers_app;

ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ck_appearances_revision;
ALTER TABLE {{schema}}.appearances ADD CONSTRAINT ck_appearances_revision CHECK (revision >= 1) NOT VALID;
ALTER TABLE {{schema}}.appearances VALIDATE CONSTRAINT ck_appearances_revision;

ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ck_appearances_window;
ALTER TABLE {{schema}}.appearances ADD CONSTRAINT ck_appearances_window CHECK (ends_at > starts_at) NOT VALID;
ALTER TABLE {{schema}}.appearances VALIDATE CONSTRAINT ck_appearances_window;

-- The status stays text, so the release before this one keeps reading and writing it.
ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ck_appearances_status;
ALTER TABLE {{schema}}.appearances ADD CONSTRAINT ck_appearances_status CHECK (status IN ('scheduled', 'cancelled')) NOT VALID;
ALTER TABLE {{schema}}.appearances VALIDATE CONSTRAINT ck_appearances_status;

ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ex_appearances_scheduled_window;
ALTER TABLE {{schema}}.appearances ADD CONSTRAINT ex_appearances_scheduled_window
    EXCLUDE USING gist (tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'scheduled');
