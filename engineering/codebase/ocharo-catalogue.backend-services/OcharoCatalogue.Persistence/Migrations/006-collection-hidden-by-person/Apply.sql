-- 006-collection-hidden-by-person: whether the save a collection's name belongs to left it unpublished. An earlier build
-- saves over the document, which then no longer says whether a person or that build took the collection off the site.
-- Rows from before keep null, and the releases before it leave it as it is.

ALTER TABLE {{schema}}.collections ADD COLUMN IF NOT EXISTS is_hidden_by_person boolean;
