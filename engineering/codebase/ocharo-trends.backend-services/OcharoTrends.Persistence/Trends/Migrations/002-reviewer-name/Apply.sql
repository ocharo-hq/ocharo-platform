ALTER TABLE {{schema}}.video_reviews ADD COLUMN IF NOT EXISTS reviewer_name TEXT;
