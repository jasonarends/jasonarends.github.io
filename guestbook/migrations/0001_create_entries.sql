CREATE TABLE entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  ip_hash TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT ''
);

CREATE INDEX entries_ip_hash_created_at ON entries (ip_hash, created_at);
CREATE INDEX entries_status_created_at ON entries (status, created_at);
CREATE INDEX entries_created_at ON entries (created_at);
