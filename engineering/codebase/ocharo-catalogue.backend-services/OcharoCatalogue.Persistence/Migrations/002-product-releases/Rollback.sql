-- Drops the product releases with their history; the release before this one serves the feed from the product rows.

DROP TABLE IF EXISTS {{schema}}.product_release_images;
DROP TABLE IF EXISTS {{schema}}.product_releases;
