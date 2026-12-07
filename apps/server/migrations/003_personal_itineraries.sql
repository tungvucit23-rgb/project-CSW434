CREATE TABLE IF NOT EXISTS personal_itineraries (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  revision INTEGER NOT NULL,
  document JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS personal_itineraries_owner ON personal_itineraries(owner_id);
