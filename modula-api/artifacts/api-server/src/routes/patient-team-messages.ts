import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { db, patientTeamMessagesTable, usersTable } from "@workspace/db";
import { requireAuth, isError, ensurePatientAccess } from "../lib/auth-helpers";

const router = Router();

// Clinical discussion: only health professionals and the clinic owner. The secretary
// and the patient never see it.
const TEAM_ROLES = new Set(["clinic_owner", "profissional_saude"]);

const MessageBody = z.object({ text: z.string().trim().min(1).max(4000) });

type Row = typeof patientTeamMessagesTable.$inferSelect;

function serialize(row: Row, authorName: string, viewerId: number) {
  return {
    id: row.id,
    patientId: row.patientId,
    authorUserId: row.authorUserId,
    authorRole: row.authorRole,
    authorName,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    isMine: row.authorUserId === viewerId,
  };
}

async function authorize(req: Parameters<typeof requireAuth>[0], patientId: number) {
  const authResult = await requireAuth(req);
  if (isError(authResult)) return { status: authResult.status, error: authResult.error } as const;
  const { user } = authResult;
  if (!TEAM_ROLES.has(user.role) || !Number.isInteger(patientId)) {
    return { status: 403, error: "Acesso negado" } as const;
  }
  const allowed = await ensurePatientAccess(user, patientId, authResult.clinicId);
  if (!allowed) return { status: 403, error: "Acesso negado" } as const;
  return { user } as const;
}

router.get("/patients/:patientId/team-messages", async (req, res): Promise<void> => {
  const patientId = Number(req.params.patientId);
  const auth = await authorize(req, patientId);
  if ("error" in auth) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }

  const rows = await db
    .select({ message: patientTeamMessagesTable, authorName: usersTable.name })
    .from(patientTeamMessagesTable)
    .innerJoin(usersTable, eq(usersTable.id, patientTeamMessagesTable.authorUserId))
    .where(eq(patientTeamMessagesTable.patientId, patientId))
    .orderBy(asc(patientTeamMessagesTable.createdAt));

  res.json(rows.map(({ message, authorName }) => serialize(message, authorName, auth.user.id)));
});

router.post("/patients/:patientId/team-messages", async (req, res): Promise<void> => {
  const patientId = Number(req.params.patientId);
  const auth = await authorize(req, patientId);
  if ("error" in auth) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  const parsed = MessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Mensagem inválida" });
    return;
  }

  const [inserted] = await db
    .insert(patientTeamMessagesTable)
    .values({ patientId, authorUserId: auth.user.id, authorRole: auth.user.role, text: parsed.data.text })
    .returning();

  res.status(201).json(serialize(inserted, auth.user.name, auth.user.id));
});

async function loadOwnMessage(req: Parameters<typeof requireAuth>[0]) {
  const messageId = Number(req.params.messageId);
  const [row] = await db
    .select()
    .from(patientTeamMessagesTable)
    .where(eq(patientTeamMessagesTable.id, messageId))
    .limit(1);
  if (!row) return { status: 404, error: "Mensagem não encontrada" } as const;
  const auth = await authorize(req, row.patientId);
  if ("error" in auth) return auth;
  if (row.authorUserId !== auth.user.id) {
    return { status: 403, error: "Só o autor pode alterar a mensagem" } as const;
  }
  return { row, user: auth.user } as const;
}

router.patch("/team-messages/:messageId", async (req, res): Promise<void> => {
  const own = await loadOwnMessage(req);
  if ("error" in own) {
    res.status(own.status).json({ error: own.error });
    return;
  }
  const parsed = MessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Mensagem inválida" });
    return;
  }
  const [updated] = await db
    .update(patientTeamMessagesTable)
    .set({ text: parsed.data.text, editedAt: new Date() })
    .where(and(eq(patientTeamMessagesTable.id, own.row.id)))
    .returning();
  res.json(serialize(updated, own.user.name, own.user.id));
});

router.delete("/team-messages/:messageId", async (req, res): Promise<void> => {
  const own = await loadOwnMessage(req);
  if ("error" in own) {
    res.status(own.status).json({ error: own.error });
    return;
  }
  await db.delete(patientTeamMessagesTable).where(eq(patientTeamMessagesTable.id, own.row.id));
  res.status(204).send();
});

export default router;
