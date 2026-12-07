ALTER TABLE groups ADD COLUMN IF NOT EXISTS dissolved_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS group_invitations (
  group_id TEXT NOT NULL REFERENCES groups(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY(group_id,user_id)
);
CREATE INDEX IF NOT EXISTS invitations_recipient ON group_invitations(user_id);
