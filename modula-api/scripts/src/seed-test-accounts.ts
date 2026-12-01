/**
 * Local-only test accounts: 2 clinics, each with owner (admin), doctor and secretary.
 * Idempotent. Usage: seed:test-accounts
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import {
  clinicOwnersTable, clinicsTable, doctorsTable, secretariesTable, usersTable,
} from "@workspace/db";

const PASSWORD = process.env.TEST_ACCOUNTS_PASSWORD ?? "Teste@12345";

const CLINICS = [
  { name: "Clinica Teste Alfa", slug: "alfa", color: "#16a34a", specialty: "Clinica Geral" },
  { name: "Clinica Teste Beta", slug: "beta", color: "#2563eb", specialty: "Nutricao" },
];

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const rows: string[] = [];

  async function upsertUser(email: string, name: string, role: "clinic_owner" | "profissional_saude" | "secretaria") {
    const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
    if (existing) {
      await db.update(usersTable)
        .set({ passwordHash, role, isTemporaryPassword: false, deactivatedAt: null, failedLoginCount: 0 })
        .where(eq(usersTable.id, existing.id));
      return existing.id;
    }
    const [created] = await db.insert(usersTable)
      .values({ email, name, role, passwordHash, isTemporaryPassword: false })
      .returning({ id: usersTable.id });
    return created.id;
  }

  for (const clinic of CLINICS) {
    let [row] = await db.select().from(clinicsTable).where(eq(clinicsTable.name, clinic.name)).limit(1);
    if (!row) {
      [row] = await db.insert(clinicsTable).values({ name: clinic.name, primaryColor: clinic.color }).returning();
    }

    const ownerId = await upsertUser(`admin.${clinic.slug}@clinica.test`, `Admin ${clinic.slug}`, "clinic_owner");
    const [ownerLink] = await db.select().from(clinicOwnersTable)
      .where(and(eq(clinicOwnersTable.userId, ownerId), eq(clinicOwnersTable.clinicId, row.id)));
    if (!ownerLink) await db.insert(clinicOwnersTable).values({ userId: ownerId, clinicId: row.id });

    const doctorUserId = await upsertUser(`medico.${clinic.slug}@clinica.test`, `Dr. Medico ${clinic.slug}`, "profissional_saude");
    const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, doctorUserId));
    if (!doctor) {
      await db.insert(doctorsTable).values({ userId: doctorUserId, clinicId: row.id, specialty: clinic.specialty });
    }

    const secretaryUserId = await upsertUser(`secretaria.${clinic.slug}@clinica.test`, `Secretaria ${clinic.slug}`, "secretaria");
    const [secretary] = await db.select().from(secretariesTable).where(eq(secretariesTable.userId, secretaryUserId));
    if (!secretary) await db.insert(secretariesTable).values({ userId: secretaryUserId, clinicId: row.id });

    rows.push(
      `${clinic.name.padEnd(22)} admin       admin.${clinic.slug}@clinica.test`,
      `${clinic.name.padEnd(22)} medico      medico.${clinic.slug}@clinica.test`,
      `${clinic.name.padEnd(22)} secretaria  secretaria.${clinic.slug}@clinica.test`,
    );
  }

  console.log(`\nSenha de todos: ${PASSWORD}\n`);
  console.log(rows.join("\n"));
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
