-- Three additions so a Claude session can pick up where the last one stopped.

-- 1 = Claude moved this task to done over MCP and the user hasn't checked it yet.
ALTER TABLE tasks ADD COLUMN unchecked INTEGER NOT NULL DEFAULT 0;

-- "Do this after that": task_id waits on waits_on_id (same project, enforced in the worker).
CREATE TABLE task_waits (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  waits_on_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, waits_on_id)
);
CREATE INDEX idx_task_waits_on ON task_waits(waits_on_id);

-- One row per project: Claude's last message from the most recent session there, written by
-- the Claude Code Stop hook via POST /api/sessions. Overwritten every time.
CREATE TABLE project_sessions (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  stopped_at TEXT NOT NULL DEFAULT (datetime('now')),
  session_id TEXT,
  cwd TEXT
);
