import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { patientsTable } from "./patients";
import { usersTable, roleEnum } from "./users";

// Private discussion between the professionals caring for a patient (never visible to the patient).
export const patientTeamMessagesTable = pgTable(
  "patient_team_messages",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id").notNull().references(() => patientsTable.id, { onDelete: "cascade" }),
    authorUserId: integer("author_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    authorRole: roleEnum("author_role").notNull(),
    text: text("text").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    editedAt: timestamp("edited_at"),
  },
  (t) => [index("patient_team_messages_patient_idx").on(t.patientId, t.createdAt)],
);

export type PatientTeamMessage = typeof patientTeamMessagesTable.$inferSelect;
