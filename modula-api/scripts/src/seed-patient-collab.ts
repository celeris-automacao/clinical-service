/**
 * Local-only: fills one patient (default 99) with exchanged info between 3 professionals
 * (goals, shared/private notes, team chat, materials, weight). Idempotent via the [TROCA] marker.
 * Usage: node --env-file=..\.env .\node_modules\tsx\dist\cli.mjs .\src\seed-patient-collab.ts [patientId]
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, like, inArray, gte } from "drizzle-orm";
import {
  calorieEntriesTable, checkInsTable, exerciseEntriesTable, goalProgressTable, sabotageNotesTable, waterEntriesTable,
  doctorsTable, goalsTable, patientDoctorsTable, patientMaterialsTable, patientNotesTable,
  patientTeamMessagesTable, patientsTable, usersTable, weightEntriesTable,
} from "@workspace/db";

const PATIENT_ID = Number(process.argv[2] ?? 99);
const DOCTOR_IDS = [24, 29, 30];
const MARK = "[TROCA]";

const ago = (days: number, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const dateStr = (days: number) => ago(days).toISOString().slice(0, 10);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.id, PATIENT_ID));
if (!patient) throw new Error(`Paciente ${PATIENT_ID} não encontrado`);

const docs = await db.select({
  id: doctorsTable.id, userId: doctorsTable.userId, clinicId: doctorsTable.clinicId, name: usersTable.name,
}).from(doctorsTable).innerJoin(usersTable, eq(usersTable.id, doctorsTable.userId))
  .where(inArray(doctorsTable.id, DOCTOR_IDS));
if (docs.length < 3) throw new Error("Médicos 24, 29 e 30 não encontrados");
const [d1, d2, d3] = DOCTOR_IDS.map((id) => docs.find((d) => d.id === id)!);
const clinicId = d1!.clinicId;

for (const d of [d1!, d2!, d3!]) {
  const [link] = await db.select().from(patientDoctorsTable)
    .where(and(eq(patientDoctorsTable.patientId, PATIENT_ID), eq(patientDoctorsTable.doctorId, d.id)));
  if (!link) await db.insert(patientDoctorsTable).values({ patientId: PATIENT_ID, doctorId: d.id });
}

// Cleanup of previous runs
await db.delete(goalsTable).where(and(eq(goalsTable.patientId, PATIENT_ID), like(goalsTable.title, `${MARK}%`)));
await db.delete(patientNotesTable).where(and(eq(patientNotesTable.patientId, PATIENT_ID), like(patientNotesTable.text, `${MARK}%`)));
await db.delete(patientTeamMessagesTable).where(and(eq(patientTeamMessagesTable.patientId, PATIENT_ID), like(patientTeamMessagesTable.text, `${MARK}%`)));
await db.delete(patientMaterialsTable).where(and(eq(patientMaterialsTable.patientId, PATIENT_ID), like(patientMaterialsTable.title, `${MARK}%`)));
await db.delete(weightEntriesTable).where(and(eq(weightEntriesTable.patientId, PATIENT_ID), like(weightEntriesTable.note, `${MARK}%`)));

await db.insert(goalsTable).values([
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d1!.id, title: `${MARK} Perder 6 kg em 3 meses`, description: "Meta de peso acordada na primeira consulta.", targetValue: "70", unit: "kg", dueDate: dateStr(-80), createdAt: ago(20) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d2!.id, title: `${MARK} Caminhar 30 min, 4x por semana`, description: "Atividade leve para começar, sem impacto nos joelhos.", targetValue: "4", unit: "x/semana", dueDate: dateStr(-45), createdAt: ago(14) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d3!.id, title: `${MARK} Beber 2 L de água por dia`, description: "Hidratação ajuda no controle da fome.", targetValue: "2000", unit: "ml", dueDate: dateStr(-30), createdAt: ago(9) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d1!.id, title: `${MARK} Reduzir doces à noite`, description: "Trocar sobremesa por fruta em 5 dias da semana.", dueDate: dateStr(-15), createdAt: ago(5) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d3!.id, title: `${MARK} Consumir 100 g de proteína por dia`, description: "Distribuir ao longo das 5 refeições.", targetValue: "100", unit: "g", dueDate: dateStr(-40), createdAt: ago(8) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d3!.id, title: `${MARK} Comer 5 porções de frutas e verduras`, description: "Registrar no check-in diário.", targetValue: "5", unit: "porções", dueDate: dateStr(-40), createdAt: ago(8) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d3!.id, title: `${MARK} Limitar ultraprocessados a 2x por semana`, description: "Substituir por refeições caseiras.", targetValue: "2", unit: "x/semana", dueDate: dateStr(-25), createdAt: ago(6) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d2!.id, title: `${MARK} Musculação 2x por semana`, description: "Treino de força leve, após liberação do joelho.", targetValue: "2", unit: "x/semana", dueDate: dateStr(-60), createdAt: ago(4) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d2!.id, title: `${MARK} Dormir 7 h por noite`, description: "Rotina de sono ajuda no controle do apetite.", targetValue: "7", unit: "h", dueDate: dateStr(-30), createdAt: ago(3) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d1!.id, title: `${MARK} Check-in diário sem falhas por 2 semanas`, description: "Constância no registro de refeições e peso.", dueDate: dateStr(-14), createdAt: ago(2) },
  { patientId: PATIENT_ID, clinicId, createdByDoctorId: d1!.id, title: `${MARK} Exame de glicemia em jejum`, description: "Meta concluída: exame entregue e dentro do esperado.", status: "completed", dueDate: dateStr(5), createdAt: ago(19) },
]);

// Metas nutricionais (colunas do paciente; não guardam autor, por isso o nome entra nas observações)
await db.update(patientsTable).set({
  dailyCalorieGoal: 1800,
  proteinGoalG: 110,
  carbGoalG: 190,
  fatGoalG: 55,
  mealsPerDay: 5,
  dietaryRestrictions: "Reduzir açúcar refinado e ultraprocessados",
  nutritionNotes: `Metas nutricionais definidas por ${d3!.name}: déficit calórico moderado, priorizar proteína e fibras, 5 refeições por dia.`,
}).where(eq(patientsTable.id, PATIENT_ID));

const notes: Array<{ doc: typeof d1; text: string; priv: boolean; days: number }> = [
  { doc: d1, text: `${MARK} Paciente relata ansiedade alimentar à noite. Vale alinhar com a psicologia.`, priv: false, days: 18 },
  { doc: d2, text: `${MARK} Liberada para caminhada leve. Evitar corrida por enquanto (dor no joelho direito).`, priv: false, days: 13 },
  { doc: d3, text: `${MARK} Hidratação baixa nos check-ins; ajustei a meta de água para 2 L.`, priv: false, days: 8 },
  { doc: d1, text: `${MARK} PRIVADA: hipótese diagnóstica ainda em investigação, não compartilhar.`, priv: true, days: 7 },
  { doc: d2, text: `${MARK} PRIVADA: paciente comentou questão familiar delicada, uso interno.`, priv: true, days: 4 },
  { doc: d3, text: `${MARK} Boa evolução: adesão de 80% às metas na última semana.`, priv: false, days: 1 },
];
for (const n of notes) {
  await db.insert(patientNotesTable).values({
    patientId: PATIENT_ID, authorUserId: n.doc!.userId, authorRole: "profissional_saude",
    text: n.text, isPrivate: n.priv, createdAt: ago(n.days, 14), updatedAt: ago(n.days, 14),
  });
}

const chat: Array<{ doc: typeof d1; text: string; days: number; hour: number }> = [
  { doc: d1, text: `${MARK} Pessoal, a paciente começou o acompanhamento comigo. Peso inicial 78 kg, meta 70 kg.`, days: 20, hour: 9 },
  { doc: d2, text: `${MARK} Obrigada, Dr. Vou montar um plano de atividade leve. Alguma restrição que eu deva saber?`, days: 19, hour: 11 },
  { doc: d1, text: `${MARK} Dor no joelho direito e hipertensão controlada. Evitar impacto.`, days: 19, hour: 15 },
  { doc: d3, text: `${MARK} Nos check-ins ela bebe pouca água. Ajustei a meta de hidratação para 2 L.`, days: 9, hour: 10 },
  { doc: d2, text: `${MARK} Combinado. Ela está caminhando 3x por semana, já subimos para 4x.`, days: 6, hour: 16 },
  { doc: d1, text: `${MARK} Ótimo! Perdeu 1,5 kg nas últimas 3 semanas. Vamos manter o plano.`, days: 2, hour: 9 },
  { doc: d3, text: `${MARK} Concordo. Na próxima consulta reforço a ingestão de proteína.`, days: 1, hour: 13 },
];
for (const m of chat) {
  await db.insert(patientTeamMessagesTable).values({
    patientId: PATIENT_ID, authorUserId: m.doc!.userId, authorRole: "profissional_saude",
    text: m.text, createdAt: ago(m.days, m.hour),
  });
}

await db.insert(patientMaterialsTable).values([
  { patientId: PATIENT_ID, senderId: d1!.userId, type: "prescription", title: `${MARK} Receita: vitamina D 2000 UI`, description: "1 cápsula ao dia, após o almoço, por 90 dias.", createdAt: ago(18) },
  { patientId: PATIENT_ID, senderId: d3!.userId, type: "meal_plan", title: `${MARK} Plano alimentar semanal`, description: "Cardápio com 5 refeições, foco em proteína e fibras.", externalUrl: "https://example.com/plano-alimentar", createdAt: ago(9) },
  { patientId: PATIENT_ID, senderId: d2!.userId, type: "video", title: `${MARK} Vídeo: alongamento pós-caminhada`, description: "10 minutos, seguro para o joelho.", externalUrl: "https://example.com/alongamento", createdAt: ago(12) },
]);

const weights = [78, 77.4, 77, 76.5, 76.2];
for (let i = 0; i < weights.length; i++) {
  await db.insert(weightEntriesTable).values({
    patientId: PATIENT_ID, date: dateStr(20 - i * 5), weightKg: String(weights[i]), note: `${MARK} Pesagem ${i + 1}`,
  });
}

// Perfil completo (CPF só se ainda estiver vazio, por causa do índice único por clínica)
const profile: Partial<typeof patientsTable.$inferInsert> = {
  phone: "11987654321",
  paymentType: "particular",
  targetWeight: "70",
  dateOfBirth: patient.dateOfBirth ?? "1986-12-01",
  rg: patient.rg ?? "12.345.678-9",
  addressStreet: "Rua das Acácias",
  addressNumber: "245",
  addressComplement: "Apto 52",
  addressNeighborhood: "Jardim Paulista",
  addressCity: "São Paulo",
  addressState: "SP",
  addressZip: "01415-000",
  hasAllergies: true,
  allergies: "Amendoim e frutos do mar",
  hasDietaryRestrictions: true,
  medicalConditions: "Hipertensão controlada, hipotireoidismo (em tratamento) e dor no joelho direito",
  psychologyNotes: "Ansiedade alimentar à noite; gatilhos: estresse no trabalho e sono irregular.",
  physicalActivityNotes: "Sedentária há 2 anos. Liberada para caminhada leve; evitar impacto no joelho direito.",
  endocrinologyNotes: "TSH em faixa adequada com levotiroxina 50 mcg. Repetir exames em 3 meses.",
  dailyWaterGoalMl: 2000,
  dailyExerciseCalorieGoal: 300,
};
if (!patient.cpf) profile.cpf = "52998224725";
await db.update(patientsTable).set(profile).where(eq(patientsTable.id, PATIENT_ID));

// Registros diários dos últimos 14 dias
await db.delete(checkInsTable).where(and(eq(checkInsTable.patientId, PATIENT_ID), like(checkInsTable.note, `${MARK}%`)));
await db.delete(waterEntriesTable).where(and(eq(waterEntriesTable.patientId, PATIENT_ID), gte(waterEntriesTable.date, dateStr(14)), eq(waterEntriesTable.amountMl, 250)));
await db.delete(exerciseEntriesTable).where(and(eq(exerciseEntriesTable.patientId, PATIENT_ID), like(exerciseEntriesTable.description, `${MARK}%`)));
await db.delete(calorieEntriesTable).where(and(eq(calorieEntriesTable.patientId, PATIENT_ID), like(calorieEntriesTable.aiDescription, `${MARK}%`)));
await db.delete(sabotageNotesTable).where(and(eq(sabotageNotesTable.patientId, PATIENT_ID), like(sabotageNotesTable.reason, `${MARK}%`)));

const existingCheckIns = new Set(
  (await db.select({ date: checkInsTable.date }).from(checkInsTable).where(eq(checkInsTable.patientId, PATIENT_ID))).map((r) => String(r.date)),
);
const checkInNotes = ["Dia tranquilo, segui o plano.", "Almocei fora, escolhi grelhados.", "Cansada, mas caminhei.", "Bebi bastante água hoje.", "Jantar leve, sem doces."];
const meals: Array<[string, string, number, number, number, number]> = [
  ["breakfast", "Omelete com 2 ovos, pão integral e café sem açúcar", 380, 24, 28, 18],
  ["lunch", "Frango grelhado, arroz integral, feijão e salada", 620, 42, 70, 16],
  ["snack", "Iogurte natural com frutas vermelhas", 160, 9, 22, 3],
  ["dinner", "Sopa de legumes com peito de frango desfiado", 340, 30, 30, 8],
];
for (let i = 0; i < 14; i++) {
  const day = dateStr(i);
  const adherence = i % 5 !== 3; // alguns dias "ruins" para variar
  if (!existingCheckIns.has(day)) {
    await db.insert(checkInsTable).values({
      patientId: PATIENT_ID, date: day, didExercise: i % 2 === 0, drankWater: adherence, ateWell: adherence,
      note: `${MARK} ${checkInNotes[i % checkInNotes.length]}`,
      foodCalorieEstimate: adherence ? 1750 : 2300,
      exerciseDescription: i % 2 === 0 ? "Caminhada leve" : null,
      exerciseCalorieEstimate: i % 2 === 0 ? 180 : null,
      xpEarned: adherence ? 30 : 10,
    });
  }
  for (const ml of adherence ? [250, 250, 250, 250, 250, 250, 250, 250] : [250, 250, 250, 250]) {
    await db.insert(waterEntriesTable).values({ patientId: PATIENT_ID, date: day, amountMl: ml });
  }
  if (i % 2 === 0) {
    await db.insert(exerciseEntriesTable).values({
      patientId: PATIENT_ID, date: day, description: `${MARK} ${i % 4 === 0 ? "Caminhada na orla" : "Caminhada no parque + alongamento"}`,
      durationMin: 30 + (i % 3) * 10, calorieEstimate: 150 + (i % 3) * 40,
    });
  }
  for (const [label, desc, kcal, p, c, f] of meals) {
    await db.insert(calorieEntriesTable).values({
      patientId: PATIENT_ID, date: day, mealLabel: label as "breakfast", calories: kcal + (adherence ? 0 : 120),
      aiDescription: `${MARK} ${desc}`, proteinG: p, carbG: c, fatG: f,
    });
  }
}

await db.insert(sabotageNotesTable).values([
  { patientId: PATIENT_ID, date: dateStr(10), reason: `${MARK} Estresse no trabalho`, whatHappened: "Comi chocolate e salgadinho à noite depois de uma reunião difícil." },
  { patientId: PATIENT_ID, date: dateStr(3), reason: `${MARK} Aniversário de amiga`, whatHappened: "Exagerei no bolo e no refrigerante, mas voltei ao plano no dia seguinte." },
]);

// Progresso diário nas metas numéricas criadas pelo seed
const seededGoals = await db.select().from(goalsTable).where(and(eq(goalsTable.patientId, PATIENT_ID), like(goalsTable.title, `${MARK}%`)));
for (const g of seededGoals) {
  if (g.targetValue == null || g.status !== "active") continue;
  const target = Number(g.targetValue);
  for (let i = 0; i < 7; i++) {
    const value = Math.round(target * (0.6 + ((i * 7 + g.id) % 5) * 0.1) * 100) / 100;
    await db.insert(goalProgressTable).values({ goalId: g.id, date: dateStr(i), value: String(value), done: value >= target })
      .onConflictDoNothing();
  }
}

console.log(`OK: paciente ${PATIENT_ID} populado com 3 profissionais:`, [d1, d2, d3].map((d) => d!.name).join(", "));
await pool.end();
