ALTER TABLE patients ADD COLUMN IF NOT EXISTS program_status text NOT NULL DEFAULT 'active';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS program_ended_at date;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS program_end_reason text;
