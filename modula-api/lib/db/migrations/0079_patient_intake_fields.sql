ALTER TABLE patients ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS marital_status text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS partner_info text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS skin_color text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS birthplace text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS education_level text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS profession text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS referral_source text;
