/**
 * Local-only: populates the test-account clinics (Alfa/Beta) so their real logins
 * (medico.<slug>, secretaria.<slug>) see data: availability, linked patients,
 * appointments around today, patient notes and conversations. Idempotent.
 * Usage: seed:test-clinic-data
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray, ne } from "drizzle-orm";
import {
  appointmentsTable, conversationsTable, doctorsTable, messagesTable, patientClinicsTable,
  patientDoctorsTable, patientNotesTable, patientsTable, professionalAvailabilityTable,
  professionalLunchBreaksTable, secretariesTable, usersTable, clinicsTable,
} from "@workspace/db";

const SLUGS = ["alfa", "beta"];
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"] as const;
const SLOTS = [
  { start: "09:00", end: "09:30" },
  { start: "10:30", end: "11:00" },
  { start: "15:00", end: "15:30" },
  { start: "16:30", end: "17:00" },
];
const PAYER_CPFS = ["52998224725", "11144477735"];

function shiftDate(base: string, days: number): string {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (process.env.NODE_ENV === "production" || !connectionString
    || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(connectionString).hostname)) {
    throw new Error("Este seed aceita somente banco local e ambiente nao produtivo.");
  }
  const pool = new Pool({ connectionString });
  const db = drizzle(pool);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());

  for (const slug of SLUGS) {
    const [doctorUser] = await db.select().from(usersTable).where(eq(usersTable.email, `medico.${slug}@clinica.test`));
    const [secretaryUser] = await db.select().from(usersTable).where(eq(usersTable.email, `secretaria.${slug}@clinica.test`));
    if (!doctorUser || !secretaryUser) { console.log(`[${slug}] contas de teste nao encontradas; rode seed:test-accounts.`); continue; }
    const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, doctorUser.id));
    const [secretary] = await db.select().from(secretariesTable).where(eq(secretariesTable.userId, secretaryUser.id));
    if (!doctor || !secretary) { console.log(`[${slug}] perfil de medico/secretaria ausente.`); continue; }
    const clinicId = doctor.clinicId;
    const [clinic] = await db.select().from(clinicsTable).where(eq(clinicsTable.id, clinicId));

    await db.update(doctorsTable).set({
      consultationPrice: "250.00", acceptsInsurance: true,
      bio: "Profissional de teste, sem atendimento real.",
    }).where(eq(doctorsTable.id, doctor.id));

    for (const dayOfWeek of WEEKDAYS) {
      const [window] = await db.select().from(professionalAvailabilityTable).where(and(
        eq(professionalAvailabilityTable.doctorId, doctor.id), eq(professionalAvailabilityTable.dayOfWeek, dayOfWeek),
      ));
      if (!window) await db.insert(professionalAvailabilityTable).values({
        doctorId: doctor.id, dayOfWeek, startTime: "08:00", endTime: "18:00", slotDurationMinutes: 30,
      });
      await db.insert(professionalLunchBreaksTable).values({
        doctorId: doctor.id, dayOfWeek, startTime: "12:00", endTime: "13:00",
      }).onConflictDoNothing();
    }

    const links = await db.select({ patientId: patientClinicsTable.patientId }).from(patientClinicsTable)
      .where(eq(patientClinicsTable.clinicId, clinicId));
    const patientIds = links.map((l) => l.patientId);
    if (patientIds.length === 0) { console.log(`[${slug}] sem pacientes na clinica.`); continue; }
    const patients = await db.select().from(patientsTable).where(inArray(patientsTable.id, patientIds));
    const patientUsers = await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable)
      .where(inArray(usersTable.id, patients.map((p) => p.userId)));
    const nameByUser = new Map(patientUsers.map((u) => [u.id, u.name]));

    const already = await db.select({ patientId: patientDoctorsTable.patientId }).from(patientDoctorsTable)
      .where(eq(patientDoctorsTable.doctorId, doctor.id));
    const linked = new Set(already.map((l) => l.patientId));
    for (const p of patients) {
      if (!linked.has(p.id)) await db.insert(patientDoctorsTable).values({ patientId: p.id, doctorId: doctor.id });
    }

    const from = shiftDate(today, -21);
    const to = shiftDate(today, 28);
    const existing = await db.select().from(appointmentsTable).where(eq(appointmentsTable.doctorId, doctor.id));
    const takenSlots = new Set(existing.filter((a) => a.status !== "cancelled").map((a) => `${a.date}|${a.startTime}`));
    const patientDays = new Set(existing.filter((a) => a.status !== "cancelled").map((a) => `${a.patientId}|${a.date}`));

    let created = 0;
    let counter = 0;
    for (let offset = -21; offset <= 28; offset++) {
      const date = shiftDate(today, offset);
      if (date < from || date > to) continue;
      if ([0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay())) continue;
      for (const [slotIndex, slot] of SLOTS.entries()) {
        counter++;
        if (takenSlots.has(`${date}|${slot.start}`)) continue;
        const patient = patients[(counter + slotIndex) % patients.length]!;
        if (patientDays.has(`${patient.id}|${date}`)) continue;
        const past = offset < 0;
        const cancelled = counter % 9 === 0;
        const paid = past && !cancelled && counter % 4 !== 0;
        const payer = counter % 7 === 0;
        await db.insert(appointmentsTable).values({
          clinicId, doctorId: doctor.id, patientId: patient.id, date,
          startTime: slot.start, endTime: slot.end,
          status: cancelled ? "cancelled" : past ? "completed" : "scheduled",
          modality: counter % 3 === 0 ? "teleconsulta" : "presencial",
          priceType: patient.paymentType === "convenio" ? "convenio" : "particular",
          insuranceName: patient.paymentType === "convenio" ? "Convenio Teste" : null,
          amountCharged: patient.paymentType === "convenio" ? "160.00" : "250.00",
          isPaid: paid,
          paymentMethod: paid ? (patient.paymentType === "convenio" ? "convenio" : counter % 2 ? "pix" : "cartao") : null,
          paidBy: paid && payer ? "Responsavel Financeiro" : null,
          payerCpf: paid && payer ? PAYER_CPFS[counter % PAYER_CPFS.length] : null,
          paymentRecordedAt: paid ? new Date(`${date}T15:00:00Z`) : null,
          paymentRecordedByUserId: paid ? secretaryUser.id : null,
          cancelReason: cancelled ? "TESTE: paciente avisou que nao pode comparecer." : null,
          staffNote: !past && counter % 5 === 0 ? "TESTE: ligar para confirmar presenca / trazer exames." : null,
          confirmedAt: !past && !cancelled && counter % 2 === 0 ? new Date() : null,
        }).onConflictDoNothing();
        takenSlots.add(`${date}|${slot.start}`);
        patientDays.add(`${patient.id}|${date}`);
        created++;
      }
    }

    for (const [index, patient] of patients.slice(0, 6).entries()) {
      const text = "TESTE: paciente em acompanhamento, orientado sobre rotina e hidratacao.";
      const [note] = await db.select().from(patientNotesTable).where(and(
        eq(patientNotesTable.patientId, patient.id), eq(patientNotesTable.text, text),
      ));
      if (!note) await db.insert(patientNotesTable).values({
        patientId: patient.id, authorUserId: doctorUser.id, authorRole: "profissional_saude", text,
      });
      void index;
    }

    async function conversation(a: number, b: number) {
      const participantAUserId = Math.min(a, b);
      const participantBUserId = Math.max(a, b);
      await db.insert(conversationsTable).values({ clinicId, participantAUserId, participantBUserId }).onConflictDoNothing();
      const [conv] = await db.select().from(conversationsTable).where(and(
        eq(conversationsTable.clinicId, clinicId),
        eq(conversationsTable.participantAUserId, participantAUserId),
        eq(conversationsTable.participantBUserId, participantBUserId),
      ));
      return conv!;
    }
    async function say(conversationId: number, senderId: number, content: string, minutesAgo: number) {
      const [dup] = await db.select({ id: messagesTable.id }).from(messagesTable).where(and(
        eq(messagesTable.conversationId, conversationId), eq(messagesTable.content, content),
      ));
      if (!dup) await db.insert(messagesTable).values({
        conversationId, senderId, content, createdAt: new Date(Date.now() - minutesAgo * 60_000),
      });
    }

    const staffConv = await conversation(doctorUser.id, secretaryUser.id);
    await say(staffConv.id, secretaryUser.id, "Bom dia, doutor(a)! A agenda de hoje esta cheia, posso encaixar mais alguem?", 240);
    await say(staffConv.id, doctorUser.id, "Bom dia! Pode encaixar apenas retornos curtos as 16:30.", 200);
    await say(staffConv.id, secretaryUser.id, "Combinado, aviso os pacientes.", 190);

    for (const patient of patients.slice(0, 3)) {
      const name = nameByUser.get(patient.userId) ?? "Paciente";
      const conv = await conversation(doctorUser.id, patient.userId);
      await say(conv.id, patient.userId, `Ola doutor(a), sou ${name}. Posso remarcar minha consulta?`, 120);
      await say(conv.id, doctorUser.id, "Claro! Fale com a secretaria para ver os horarios livres.", 100);
      const secConv = await conversation(secretaryUser.id, patient.userId);
      await say(secConv.id, secretaryUser.id, `Ola ${name}, confirmando sua consulta desta semana. Tudo certo?`, 60);
    }

    const total = await db.select({ id: appointmentsTable.id }).from(appointmentsTable)
      .where(and(eq(appointmentsTable.doctorId, doctor.id), ne(appointmentsTable.status, "cancelled")));
    console.log(`[${slug}] ${clinic?.name}: ${created} consultas novas (${total.length} ativas), ${patients.length} pacientes vinculados.`);
  }

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
