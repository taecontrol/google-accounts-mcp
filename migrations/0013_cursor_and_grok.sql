-- Connections can come from Cursor and Grok. SQLite cannot change a CHECK in place, so rebuild the
-- table with the same columns and a wider app list. Workers before this migration never write the
-- new values, so they keep working against the new table.
CREATE TABLE connections_next (
  id TEXT PRIMARY KEY NOT NULL,
  generation INTEGER NOT NULL,
  grant_id TEXT NOT NULL UNIQUE,
  app TEXT NOT NULL CHECK (app IN ('claude-hosted', 'claude-code', 'chatgpt', 'cursor', 'grok')),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  state TEXT NOT NULL CHECK (state IN ('active', 'revoked')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER,
  CHECK ((state = 'revoked') = (revoked_at IS NOT NULL))
) STRICT;

INSERT INTO connections_next (
  id, generation, grant_id, app, name, state, created_at, expires_at, last_used_at, revoked_at
)
SELECT id, generation, grant_id, app, name, state, created_at, expires_at, last_used_at, revoked_at
FROM connections;
DROP TABLE connections;
ALTER TABLE connections_next RENAME TO connections;
