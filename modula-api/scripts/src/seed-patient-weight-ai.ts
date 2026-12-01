/**
 * Local-only: fills weight history (weekly, ~12 weeks) and AI summary history for demo patients.
 * Idempotent via the [PESO] / [DEMO-IA] markers.
 * Usage: node --env-file=..\.env .\node_modules\tsx\dist\cli.mjs .\src\seed-patient-weight-ai.ts [patientId ...]
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, like, inArray } from "drizzle-orm";
import { aiPatientSummariesTable, doctorsTable, patientsTable, weightEntriesTable } from "@workspace/db";

const IDS = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [99, 100, 101, 102, 103, 104];
const MARK = "[PESO]";
const AI_MARK = "[DEMO-IA]";

const ago = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
};
const dateStr = (days: number) => ago(days).toISOString().slice(0, 10);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

const patients = await db.select().from(patientsTable).where(inArray(patientsTable.id, IDS));
for (const p of patients) {
  const start = Number(p.startWeight ?? 80);
  const target = Number(p.targetWeight ?? start - 8);
  const weeks = 12;
  // Perda gradual com pequenas oscilações (platô e recaída leves)
  const noise = [0, 0.3, -0.2, 0.4, -0.5, 0.6, -0.3, 0.2, -0.4, 0.1, -0.2, 0];
  const total = Math.min(start - target, 8) * 0.8;

  await db.delete(weightEntriesTable).where(eq(weightEntriesTable.patientId, p.id));
  let last = start;
  for (let w = 0; w < weeks; w++) {
    const progress = w / (weeks - 1);
    const kg = Math.round((start - total * progress + (noise[w] ?? 0)) * 10) / 10;
    last = kg;
    await db.insert(weightEntriesTable).values({
      patientId: p.id,
      date: dateStr((weeks - 1 - w) * 7),
      weightKg: String(kg),
      note: `${MARK} Pesagem semanal ${w + 1}`,
    });
  }
  console.log(`Peso: paciente ${p.id} (${start} -> ${last} kg)`);
}

// Histórico de resumos com IA para o paciente principal
const mainId = IDS[0]!;
const [main] = patients.filter((p) => p.id === mainId);
if (main) {
  const [doc] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, 24));
  if (doc) {
    await db.delete(aiPatientSummariesTable).where(and(eq(aiPatientSummariesTable.patientId, mainId), like(aiPatientSummariesTable.doctorNotes, `${AI_MARK}%`)));
    const entries = [
      {
        days: 56, start: dateStr(84), end: dateStr(56),
        text: "Resumo do período (fictício): paciente iniciou o acompanhamento com boa adesão ao check-in diário (média de 5 dias por semana). Perda de peso inicial de 1,8 kg, consumo de água ainda abaixo de 1,5 L/dia. Refere dificuldade com doces à noite. Sem queixas de dor. Recomenda-se reforçar a hidratação e iniciar caminhadas leves.",
        notes: `${AI_MARK} Conferido na consulta. Ajustar meta de água para 2 L.`,
      },
      {
        days: 28, start: dateStr(56), end: dateStr(28),
        text: "Resumo do período (fictício): peso estável nas duas últimas semanas (platô), mas com melhora da composição relatada. Caminhadas 3x por semana. Ingestão de proteína em torno de 85 g/dia (meta 100 g). Sono irregular (6 h em média), possivelmente impactando a fome noturna. Sugere-se rever rotina de sono e distribuir proteína nas 5 refeições.",
        notes: `${AI_MARK} Combinar com a nutri o ajuste do plano alimentar.`,
      },
      {
        days: 3, start: dateStr(28), end: dateStr(3),
        text: "Resumo do período (fictício): retomada da perda de peso (-1,2 kg em 4 semanas), com 11 metas ativas e adesão crescente. Check-ins em 12 dos últimos 14 dias. Hidratação próxima da meta. Dois episódios de compulsão registrados nas notas de sabotagem, ambos à noite após dias de estresse. Recomenda-se acompanhamento psicológico e manter o plano atual.",
        notes: null,
      },
    ];
    for (const e of entries) {
      await db.insert(aiPatientSummariesTable).values({
        patientId: mainId,
        generatedBy: doc.userId,
        startDate: e.start,
        endDate: e.end,
        summaryText: e.text,
        doctorNotes: e.notes ?? `${AI_MARK}`,
        createdAt: ago(e.days),
      });
    }
    console.log(`Resumos IA: ${entries.length} para o paciente ${mainId}`);
  }
}
await pool.end();
