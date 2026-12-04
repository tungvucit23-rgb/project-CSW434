-- Ratings are private to a trip group, just like its existing comments.
CREATE TABLE IF NOT EXISTS place_ratings (
 group_id TEXT NOT NULL REFERENCES groups(id),
 place_id TEXT NOT NULL REFERENCES places(id), user_id TEXT NOT NULL REFERENCES users(id),
 stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(group_id,place_id,user_id)
);
CREATE INDEX IF NOT EXISTS group_place_comments_page ON comments(group_id,place_id,created_at DESC,id DESC) WHERE deleted_at IS NULL;
