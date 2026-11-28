import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  isClubCommitteeId: vi.fn(),
  writeAuditLog: vi.fn(async () => undefined),
  prisma: {
    teamMember: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    committee: { findUnique: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn(async (ops: any[]) => Promise.all(ops)),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth-guards", () => ({ requirePermission: mocks.requirePermission, getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/committees", () => ({ isClubCommitteeId: mocks.isClubCommitteeId }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: mocks.writeAuditLog }));
vi.mock("@/lib/api-error-handler", () => ({ withApiErrorHandling: (fn: unknown) => fn }));

import { GET, POST, PATCH } from "@/app/api/team/route";
import { PATCH as PATCH_ID, DELETE as DELETE_ID } from "@/app/api/team/[id]/route";

function req(url: string, init?: RequestInit) { return new Request(url, init); }
function ctx(id: string) { return { params: Promise.resolve({ id }) }; }

const validMember = {
  name: "Test User",
  title: "Team Leader",
  titleAr: null,
  position: "LEADER",
  isMTC: false,
  committeeId: "c1",
  bio: null,
  bioAr: null,
  socialLinks: null,
  photoUrl: null,
  visible: true,
};

describe("team management API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ user: { id: "admin1", role: "ADMIN" } });
    mocks.isClubCommitteeId.mockResolvedValue(true);
    mocks.prisma.committee.findUnique.mockResolvedValue({ key: "technical" });
    mocks.prisma.teamMember.count.mockResolvedValue(0);
  });

  it("creates a team member successfully", async () => {
    const created = { id: "m1", ...validMember, order: 0, userId: null, committee: { id: "c1", key: "technical", name: "Technical", nameAr: "تقنية" } };
    mocks.prisma.teamMember.create.mockResolvedValue(created);

    const res = await (POST as any)(req("http://localhost/api/team", { method: "POST", body: JSON.stringify(validMember) }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.member.id).toBe("m1");
    expect(mocks.prisma.teamMember.create).toHaveBeenCalled();
    expect(mocks.writeAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "team.create", targetId: "m1" }));
  });

  it("updates a team member successfully", async () => {
    const updated = { id: "m1", ...validMember, order: 0, userId: null, committee: { id: "c1", key: "technical", name: "Technical", nameAr: "تقنية" } };
    mocks.prisma.teamMember.update.mockResolvedValue(updated);

    const res = await (PATCH_ID as any)(req("http://localhost/api/team/m1", { method: "PATCH", body: JSON.stringify(validMember) }), ctx("m1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.member.id).toBe("m1");
    expect(mocks.writeAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "team.update", targetId: "m1" }));
  });

  it("returns 409 on duplicate/conflict (P2002)", async () => {
    mocks.prisma.teamMember.create.mockRejectedValue({ code: "P2002", message: "Unique constraint failed" });
    const res = await (POST as any)(req("http://localhost/api/team", { method: "POST", body: JSON.stringify(validMember) }));
    expect(res.status).toBe(409);
  });

  it("returns 503 with safe message on schema mismatch (P2022)", async () => {
    mocks.prisma.teamMember.create.mockRejectedValue({ code: "P2022", message: "Column does not exist" });
    const res = await (POST as any)(req("http://localhost/api/team", { method: "POST", body: JSON.stringify(validMember) }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toMatch(/database setup issue/i);
    expect(body.error).not.toMatch(/Column/);
  });

  it("returns 503 on schema mismatch for update (P2022) instead of masking as 404", async () => {
    mocks.prisma.teamMember.update.mockRejectedValue({ code: "P2022", message: "Column does not exist" });
    const res = await (PATCH_ID as any)(req("http://localhost/api/team/m1", { method: "PATCH", body: JSON.stringify(validMember) }), ctx("m1"));
    expect(res.status).toBe(503);
  });

  it("prevents unauthorized creation", async () => {
    mocks.requirePermission.mockResolvedValue({ error: "Forbidden", status: 403 });
    const res = await (POST as any)(req("http://localhost/api/team", { method: "POST", body: JSON.stringify(validMember) }));
    expect(res.status).toBe(403);
    expect(mocks.prisma.teamMember.create).not.toHaveBeenCalled();
  });

  it("rejects invalid committee", async () => {
    mocks.isClubCommitteeId.mockResolvedValue(false);
    const res = await (POST as any)(req("http://localhost/api/team", { method: "POST", body: JSON.stringify(validMember) }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/committee/i);
  });

  it("public GET returns only visible members for non-admin", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.prisma.teamMember.findMany.mockResolvedValue([]);
    const res = await (GET as any)(req("http://localhost/api/team"));
    expect(res.status).toBe(200);
    expect(mocks.prisma.teamMember.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { visible: true } }));
  });

  it("delete returns 404 for missing record (P2025), not for schema errors", async () => {
    mocks.prisma.teamMember.delete.mockRejectedValue({ code: "P2025", message: "Not found" });
    const res = await (DELETE_ID as any)(req("http://localhost/api/team/m1", { method: "DELETE" }), ctx("m1"));
    expect(res.status).toBe(404);

    mocks.prisma.teamMember.delete.mockRejectedValue({ code: "P2022", message: "Column does not exist" });
    const res2 = await (DELETE_ID as any)(req("http://localhost/api/team/m1", { method: "DELETE" }), ctx("m1"));
    expect(res2.status).toBe(503);
  });
});
