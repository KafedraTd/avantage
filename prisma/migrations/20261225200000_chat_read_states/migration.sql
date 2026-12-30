CREATE TABLE chat_read_states (
  chat_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_key, user_id)
);
CREATE INDEX chat_read_states_user_idx ON chat_read_states(user_id);
