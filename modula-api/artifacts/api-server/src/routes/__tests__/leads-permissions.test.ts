import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  resolveCallerClinicId: vi.fn(),
  select: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: { select: mocks.select },
  leadsTable: { clinicId: "clinicId", status: { enumValues: [] }, createdAt: "createdAt" },
  usersTable: {},
  doctorsTable: {},
  staffEventsTable: {},
  patientClinicsTable: {},
  patientsTable: {},
}));

vi.mock("drizzle-orm", () => ({
  eq: (...args: unknown[]) => args,
  and: (...args: unknown[]) => args,
  desc: (value: unknown) => value,
}));

vi.mock("../../lib/auth-helpers", () => ({
  requireAuth: mocks.requireAuth,
  isError: (result: object) => "error" in result,
  resolveCallerClinicId: mocks.resolveCallerClinicId,
}));

import leadsRouter from "../leads";

const app = express();
app.use(express.json(), leadsRouter);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveCallerClinicId.mockResolvedValue(1);
  const chain = {
    from: () => chain,
    where: () => chain,
    orderBy: async () => [],
  };
  mocks.select.mockReturnValue(chain);
});

describe("clinic lead permissions", () => {
  it.each([
    ["get", "/leads"],
    ["post", "/leads"],
    ["get", "/leads/1"],
    ["patch", "/leads/1"],
    ["delete", "/leads/1"],
    ["patch", "/leads/1/stage"],
  ] as const)("denies doctors %s %s before accessing data", async (method, path) => {
    mocks.requireAuth.mockResolvedValue({ user: { id: 1, role: "profissional_saude" } });

    const response = await request(app)[method](path).send({});

    expect(response.status).toBe(403);
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it.each(["clinic_owner", "secretaria"])("allows %s to list clinic leads", async (role) => {
    mocks.requireAuth.mockResolvedValue({ user: { id: 1, role }, clinicId: 1 });

    const response = await request(app).get("/leads");

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
    expect(mocks.resolveCallerClinicId).toHaveBeenCalled();
  });
});
