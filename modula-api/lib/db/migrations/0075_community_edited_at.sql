ALTER TABLE community_posts
  ADD COLUMN IF NOT EXISTS edited_at timestamp with time zone;
ALTER TABLE community_comments
  ADD COLUMN IF NOT EXISTS edited_at timestamp with time zone;
