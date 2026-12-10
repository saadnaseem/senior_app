-- 001 FR-056 to FR-059 (IMP-001, D-028): which phones each member has used, and requests to let a
-- new phone in under an existing name. Only SHA-256 hashes of the phone mark are stored.
CREATE TABLE member_phone (
  member_id TEXT NOT NULL REFERENCES member(id),
  phone_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member_id, phone_hash)
);
CREATE INDEX member_phone_hash ON member_phone (phone_hash);

CREATE TABLE join_request (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES member(id),
  phone_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decision TEXT CHECK (decision IN ('approved', 'declined', 'used'))
);
