ALTER TABLE patient_notes ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS patient_team_messages (
  id serial PRIMARY KEY,
  patient_id integer NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  author_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_role user_role NOT NULL,
  text text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  edited_at timestamp
);
CREATE INDEX IF NOT EXISTS patient_team_messages_patient_idx ON patient_team_messages (patient_id, created_at);
