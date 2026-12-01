ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_doctor_date_start_unique;
DROP INDEX IF EXISTS appointments_doctor_date_start_unique;
CREATE UNIQUE INDEX IF NOT EXISTS appointments_doctor_date_start_active_unique
  ON appointments (doctor_id, date, start_time)
  WHERE status <> 'cancelled';
