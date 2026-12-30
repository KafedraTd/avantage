CREATE TABLE task_column_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  column_id uuid NOT NULL,
  column_title text NOT NULL DEFAULT '',
  entered_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_column_moves_task_idx ON task_column_moves (task_id, entered_at);

CREATE TABLE task_milestone_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  move_id uuid NOT NULL REFERENCES task_column_moves(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  list_kind text NOT NULL DEFAULT 'custom',
  list_name text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  cost bigint NOT NULL DEFAULT 0,
  created_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_milestone_marks_task_idx ON task_milestone_marks (task_id);
CREATE INDEX task_milestone_marks_move_idx ON task_milestone_marks (move_id);

-- Backfill initial move rows from current task state
INSERT INTO task_column_moves (task_id, column_id, column_title, entered_at)
SELECT t.id, t.column_id, COALESCE(c.title, ''), COALESCE(t.column_entered_at, t.created_at)
FROM tasks t LEFT JOIN columns c ON c.id = t.column_id;

ALTER TABLE projects ADD COLUMN custom_lists jsonb NOT NULL DEFAULT '[]';
