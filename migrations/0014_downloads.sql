-- downloads holds single-use links to one attachment file for one live connection until expires_at.
-- A link works while the connection may still download from account_id: approved links need the
-- permission row, and the others also need it to allow without asking.
-- link_hash is the SHA-256 of the link's secret, so a read of this table cannot use a link.
-- file is a sealed reference to encrypted bytes. The GET that uses a link deletes its row.
-- calls.link_used_at records the last use of a link for the call: the get_attachment call, also
-- for links that get_approval gives for that call's approved file.
CREATE TABLE downloads (
  link_hash TEXT PRIMARY KEY NOT NULL,
  generation INTEGER NOT NULL,
  connection_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  approved INTEGER NOT NULL CHECK (approved IN (0, 1)),
  call_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  file TEXT NOT NULL
) STRICT;
CREATE INDEX downloads_expiry ON downloads(expires_at);
ALTER TABLE calls ADD COLUMN link_used_at INTEGER;
