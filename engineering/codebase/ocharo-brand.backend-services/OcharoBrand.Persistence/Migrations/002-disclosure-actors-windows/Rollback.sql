-- 002-disclosure-actors-windows — drops the constraints and columns; actors, revisions and disclosure instants are lost.

ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ex_appearances_scheduled_window;
ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ck_appearances_status;
ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ck_appearances_window;
ALTER TABLE {{schema}}.appearances DROP CONSTRAINT IF EXISTS ck_appearances_revision;
ALTER TABLE {{schema}}.consumers DROP CONSTRAINT IF EXISTS ck_consumers_app;
ALTER TABLE {{schema}}.logo_versions DROP CONSTRAINT IF EXISTS ck_logo_versions_slot;
ALTER TABLE {{schema}}.draft_revisions DROP CONSTRAINT IF EXISTS ck_draft_revisions_summary;

ALTER TABLE {{schema}}.media_blobs DROP COLUMN IF EXISTS disclosed_at;

ALTER TABLE {{schema}}.appearances
    DROP COLUMN IF EXISTS updated_by_name,
    DROP COLUMN IF EXISTS updated_by_subject,
    DROP COLUMN IF EXISTS updated_at,
    DROP COLUMN IF EXISTS scheduled_by_name,
    DROP COLUMN IF EXISTS scheduled_by_subject,
    DROP COLUMN IF EXISTS revision;

ALTER TABLE {{schema}}.releases
    DROP COLUMN IF EXISTS published_by_name,
    DROP COLUMN IF EXISTS published_by_subject;

ALTER TABLE {{schema}}.logo_versions
    DROP COLUMN IF EXISTS approved_by_name,
    DROP COLUMN IF EXISTS approved_by_subject,
    DROP COLUMN IF EXISTS approved_at;

ALTER TABLE {{schema}}.draft_revisions
    DROP COLUMN IF EXISTS saved_by_name,
    DROP COLUMN IF EXISTS saved_by_subject;

ALTER TABLE {{schema}}.drafts
    DROP COLUMN IF EXISTS updated_by_name,
    DROP COLUMN IF EXISTS updated_by_subject;
