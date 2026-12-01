/**
 * Local-only: fills the intake ("check-in online") fields for every patient that still has none.
 * Idempotent. Usage: node --env-file=..\.env .\node_modules\tsx\dist\cli.mjs .\src\seed-patient-intake.ts
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, isNull } from "drizzle-orm";
import { patientsTable } from "@workspace/db";

const GENDERS = ["Feminino", "Masculino", "Feminino", "Outro"];
const MARITAL = ["Solteiro(a)", "Casado(a)", "Divorciado(a)", "Viúvo(a)", "Casado(a)"];
const SKIN = ["Branca", "Parda", "Negra", "Amarela", "Parda"];
const EDU = ["Ensino médio", "Superior completo", "Superior incompleto", "Ensino básico", "Superior completo"];
const PLACES = ["São Paulo - SP", "Recife - PE", "Belo Horizonte - MG", "Curitiba - PR", "Salvador - BA", "Porto Alegre - RS"];
const JOBS = ["Professora", "Engenheiro", "Advogada", "Comerciante", "Enfermeira", "Designer", "Contador", "Autônoma"];
const REFERRALS = ["Indicação de amiga", "Instagram", "Google", "Indicação da Dra. Marina", "Indicação de familiar", "Panfleto na clínica"];
const PARTNERS = ["Carlos Souza, 41 anos", "Marina Lima, 36 anos", "Roberto Alves, 45 anos", "Paula Costa, 39 anos"];

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

const rows = await db.select({ id: patientsTable.id }).from(patientsTable).where(isNull(patientsTable.gender));
for (const { id } of rows) {
  const marital = MARITAL[id % MARITAL.length]!;
  await db.update(patientsTable).set({
    gender: GENDERS[id % GENDERS.length],
    maritalStatus: marital,
    partnerInfo: marital === "Casado(a)" ? PARTNERS[id % PARTNERS.length] : null,
    skinColor: SKIN[(id * 3) % SKIN.length],
    birthplace: PLACES[id % PLACES.length],
    educationLevel: EDU[(id * 7) % EDU.length],
    profession: JOBS[id % JOBS.length],
    referralSource: REFERRALS[(id * 5) % REFERRALS.length],
  }).where(eq(patientsTable.id, id));
}
console.log(`OK: ${rows.length} pacientes atualizados`);
await pool.end();
