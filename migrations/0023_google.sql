-- 018 (D-037): Google sign-in for admins. Only adds; no existing row changes (NFR-1805).
CREATE TABLE app_user (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE, -- FR-1811: the only thing a Google account is known by
  email TEXT NOT NULL,             -- for display only
  display_name TEXT NOT NULL,      -- for display only
  created_at TEXT NOT NULL,
  last_sign_in_at TEXT NOT NULL
);

ALTER TABLE member ADD COLUMN user_id TEXT REFERENCES app_user(id);
-- FR-1812: one Google account, one active member of a circle.
CREATE UNIQUE INDEX member_active_user ON member (circle_id, user_id)
  WHERE user_id IS NOT NULL AND removed_at IS NULL;

-- FR-1823: how the session was started. FR-1830: when its member last confirmed with Google.
ALTER TABLE session ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'pin'
  CHECK (auth_method IN ('pin', 'google'));
ALTER TABLE session ADD COLUMN google_confirmed_at TEXT;
