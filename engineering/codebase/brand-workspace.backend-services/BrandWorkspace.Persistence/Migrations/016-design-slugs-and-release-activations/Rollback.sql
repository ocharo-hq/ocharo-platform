-- Reverse 016-design-slugs-and-release-activations: drops the columns, the check and the trigger it added.
-- The record of who made a release live again goes with them; the addresses are in the snapshots still.
-- Idempotent: every drop is IF EXISTS.

DROP TRIGGER IF EXISTS document_slug_follows ON design_documents.revisions;
DROP FUNCTION IF EXISTS design_documents.follow_revision_slug();
ALTER TABLE design_documents.documents DROP COLUMN IF EXISTS slug;

ALTER TABLE commerce.releases DROP CONSTRAINT IF EXISTS releases_activation_check;
ALTER TABLE commerce.releases DROP COLUMN IF EXISTS activated_at, DROP COLUMN IF EXISTS activated_by;
