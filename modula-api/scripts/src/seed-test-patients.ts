/**
 * Local-only: adds fictitious patients (valid CPF, phone, birthdays) to the test clinics
 * and links them to the real test doctor. Idempotent. Usage: seed:test-patients
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, gte } from "drizzle-orm";
import {
  checkInsTable, doctorsTable, patientClinicsTable, patientDoctorsTable, patientsTable, usersTable,
} from "@workspace/db";

const COUNT = 20;
const FIRST = ["Ana", "Bruno", "Carla", "Daniel", "Elisa", "Felipe", "Giovana", "Henrique", "Iara", "Joao",
  "Karina", "Leonardo", "Marcela", "Nicolas", "Olivia", "Paulo", "Renata", "Samuel", "Tatiane", "Vinicius"];
const LAST = ["Silva", "Souza", "Oliveira", "Santos", "Lima", "Pereira", "Costa", "Ribeiro", "Almeida", "Carvalho"];

function makeCpf(seed: number): string {
  const d = String(100000000 + ((seed * 7919 + 12345) % 800000000)).split("").map(Number);
  if (d.every((x) => x === d[0])) d[8] = (d[8]! + 1) % 10;
  for (const len of [9, 10]) {
    const sum = d.slice(0, len).reduce((acc, n, i) => acc + n * (len + 1 - i), 0);
    const r = (sum * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join("");
}

function shiftDate(base: string, days: number): string {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (process.env.NODE_ENV === "production" || !url
    || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
    throw new Error("Este seed aceita somente banco local e ambiente nao produtivo.");
  }
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);
  const today = new Date().toISOString().slice(0, 10);

  for (const [slugIndex, slug] of ["alfa", "beta"].entries()) {
    const [doctorUser] = await db.select().from(usersTable).where(eq(usersTable.email, `medico.${slug}@clinica.test`));
    if (!doctorUser) { console.log(`[${slug}] medico nao encontrado.`); continue; }
    const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, doctorUser.id));
    if (!doctor) continue;
    const clinicId = doctor.clinicId;
    let created = 0;

    for (let i = 0; i < COUNT; i++) {
      const email = `paciente${i + 1}.${slug}@clinica.test`;
      const name = `${FIRST[i]} ${LAST[(i + slugIndex) % LAST.length]} (TESTE)`;
      const cpf = makeCpf(100 + i * 13 + slugIndex * 7);
      await db.insert(usersTable).values({ email, name, role: "patient" })
        .onConflictDoNothing({ target: usersTable.email });
      const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));
      if (!user || user.role !== "patient") continue;
      let [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, user.id));
      if (!patient) {
        const birthday = shiftDate(today, [0, 2, 5, 9, 14, 21, -2, -6, 40, 90][i % 10]!).slice(5);
        [patient] = await db.insert(patientsTable).values({
          userId: user.id, clinicId, cpf,
          phone: `11${i % 2 ? "9" : ""}${String(20000000 + i * 111111 + slugIndex * 7).slice(0, 8)}`,
          dateOfBirth: `${1960 + i * 2}-${birthday === "02-29" ? "02-28" : birthday}`,
          startWeight: String(60 + i * 2), targetWeight: String(58 + i),
          paymentType: i % 3 === 0 ? "convenio" : "particular",
          insuranceName: i % 3 === 0 ? "Convenio Teste" : null,
          dailyCalorieGoal: 2000, proteinGoalG: 100, carbGoalG: 250, fatGoalG: 65,
          mealsPerDay: 4, dailyWaterGoalMl: 2000, weightGoalStatus: "validated",
          medicalConditions: "Cadastro ficticio para testes.",
        }).onConflictDoNothing().returning();
        if (patient) created++;
      }
      if (!patient) continue;
      await db.insert(patientClinicsTable).values({ patientId: patient.id, clinicId }).onConflictDoNothing();
      const [link] = await db.select().from(patientDoctorsTable).where(and(
        eq(patientDoctorsTable.patientId, patient.id), eq(patientDoctorsTable.doctorId, doctor.id),
      ));
      if (!link) await db.insert(patientDoctorsTable).values({ patientId: patient.id, doctorId: doctor.id });
    }
    console.log(`[${slug}] ${created} pacientes novos.`);

    // Ativo = check-in na semana; os 3 ultimos pacientes de teste ficam sem check-in recente.
    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const weekStart = startOfWeek.toISOString().slice(0, 10);
    const inactiveEmails = [18, 19, 20].map((n) => `paciente${n}.${slug}@clinica.test`);
    const linked = await db.select({ patientId: patientDoctorsTable.patientId, email: usersTable.email })
      .from(patientDoctorsTable)
      .innerJoin(patientsTable, eq(patientsTable.id, patientDoctorsTable.patientId))
      .innerJoin(usersTable, eq(usersTable.id, patientsTable.userId))
      .where(eq(patientDoctorsTable.doctorId, doctor.id));
    for (const { patientId, email } of linked) {
      if (inactiveEmails.includes(email)) {
        await db.delete(checkInsTable).where(and(
          eq(checkInsTable.patientId, patientId), gte(checkInsTable.date, weekStart),
        ));
        continue;
      }
      const [recent] = await db.select({ id: checkInsTable.id }).from(checkInsTable).where(and(
        eq(checkInsTable.patientId, patientId), gte(checkInsTable.date, weekStart),
      )).limit(1);
      if (!recent) await db.insert(checkInsTable).values({
        patientId, date: today, didExercise: true, drankWater: true, ateWell: true, xpEarned: 30,
      });
    }
    console.log(`[${slug}] 3 pacientes inativos (sem check-in na semana).`);

    const formerEmails = [15, 16, 17].map((n) => `paciente${n}.${slug}@clinica.test`);
    for (const { patientId, email } of linked) {
      if (!formerEmails.includes(email)) continue;
      await db.update(patientsTable).set({
        programStatus: "former",
        programEndedAt: today,
        programEndReason: "Alta do tratamento (dado de teste)",
      }).where(eq(patientsTable.id, patientId));
    }
    console.log(`[${slug}] 3 ex-pacientes.`);
  }
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
