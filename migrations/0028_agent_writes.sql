-- 014 FR-1417, FR-1423, FR-1431: what an assistant's write tools need. Only a table and nullable
-- columns (NFR-1406). `via` on both tables is 0022's: 'voice', 'agent:<client name>', or NULL.
ALTER TABLE measurement ADD COLUMN agent_connection_id TEXT;  -- FR-1417: the connection that made it
ALTER TABLE custom_entry ADD COLUMN agent_connection_id TEXT;

-- FR-1423: one row per request_id a connection sent with a write, kept 24 hours. `answer` is NULL
-- while the first call is still being saved.
CREATE TABLE agent_request (
  connection_id TEXT NOT NULL REFERENCES agent_connection(id),
  request_id TEXT NOT NULL,
  answer TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (connection_id, request_id)
);
