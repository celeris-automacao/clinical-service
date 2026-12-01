ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS payer_cpf text;
