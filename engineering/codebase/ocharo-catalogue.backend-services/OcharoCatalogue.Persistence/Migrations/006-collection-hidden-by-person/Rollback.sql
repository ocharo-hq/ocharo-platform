-- Drops whether a collection's named save left it unpublished; the name, its revision and its time stay.

ALTER TABLE {{schema}}.collections DROP COLUMN IF EXISTS is_hidden_by_person;
