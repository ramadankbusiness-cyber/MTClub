import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  writeAuditLog: vi.fn(async () => undefined),
  dispatchPushNotification: vi.fn(async () => undefined),
  isClubCommitteeId: vi.fn(async () => true),
  listClubCommittees: vi.fn(async () => []),
  prisma: {
    user: {
      findMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    committee: { findUnique: vi.fn() },
    notification: { create: vi.fn(async () => ({ id: "n1" })) },
    passwordResetToken: { deleteMany: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth-guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: mocks.writeAuditLog }));
vi.mock("@/lib/notification-delivery", () => ({ dispatchPushNotification: mocks.dispatchPushNotification }));
vi.mock("@/lib/committees", () => ({ isClubCommitteeId: mocks.isClubCommitteeId, listClubCommittees: mocks.listClubCommittees }));
vi.mock("@/lib/api-error-handler", () => ({ withApiErrorHandling: (fn: unknown) => fn }));

import { POST as CREATE_USER } from "@/app/api/admin/users/route";
import { PATCH as UPDATE_USER } from "@/app/api/admin/users/[id]/route";

function req(url: string, body: unknown) {
  return new Request(url, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
}
function patchReq(url: string, body: unknown) {
  return new Request(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
function ctx(id: string) { return { params: Promise.resolve({ id }) }; }

describe("admin user committee assignment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ user: { id: "admin-actor", role: "ADMIN", committeeId: null } });
    mocks.isClubCommitteeId.mockResolvedValue(true);
    mocks.prisma.committee.findUnique.mockResolvedValue({ key: "media" });
  });

  it("creates an ADMIN account with selected committee", async () => {
    mocks.prisma.user.create.mockResolvedValue({
      id: "u-admin", name: "Admin User", email: "admin@example.com", role: "ADMIN", position: "HEAD",
      isMTC: false, committeeId: "c1", phone: null, academicNumber: null, clubId: null,
    });

    const res = await (CREATE_USER as any)(req("http://localhost/api/admin/users", {
      name: "Admin User", email: "admin@example.com", role: "ADMIN", position: "HEAD", isMTC: false, committeeId: "c1",
    }));
    expect(res.status).toBe(201);
    expect(mocks.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ role: "ADMIN", committeeId: "c1" }),
    }));
  });

  it("creates an ADMIN account with no committee when intentionally omitted", async () => {
    mocks.prisma.user.create.mockResolvedValue({
      id: "u-admin2", name: "Admin Two", email: "admin2@example.com", role: "ADMIN", position: "LEADER",
      isMTC: false, committeeId: null, phone: null, academicNumber: null, clubId: null,
    });

    const res = await (CREATE_USER as any)(req("http://localhost/api/admin/users", {
      name: "Admin Two", email: "admin2@example.com", role: "ADMIN", position: "LEADER", isMTC: false, committeeId: null,
    }));
    expect(res.status).toBe(201);
    expect(mocks.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ role: "ADMIN", committeeId: null }),
    }));
  });

  it("updates an existing ADMIN account committee", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ id: "u1", role: "ADMIN", committeeId: null, position: "HEAD", isMTC: false });
    mocks.prisma.user.update.mockResolvedValue({
      id: "u1", name: "Admin User", email: "admin@example.com", role: "ADMIN", position: "HEAD",
      isMTC: false, committeeId: "c2", phone: null, academicNumber: null, clubId: null, isActive: true, mustChangePassword: false,
    });

    const res = await (UPDATE_USER as any)(patchReq("http://localhost/api/admin/users/u1", { committeeId: "c2" }), ctx("u1"));
    expect(res.status).toBe(200);
    expect(mocks.prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ committeeId: "c2" }),
    }));
  });

  it("allows clearing ADMIN committee to no committee", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ id: "u1", role: "ADMIN", committeeId: "c1", position: "HEAD", isMTC: false });
    mocks.prisma.committee.findUnique.mockResolvedValue(null);
    mocks.prisma.user.update.mockResolvedValue({
      id: "u1", name: "Admin User", email: "admin@example.com", role: "ADMIN", position: "HEAD",
      isMTC: false, committeeId: null, phone: null, academicNumber: null, clubId: null, isActive: true, mustChangePassword: false,
    });

    const res = await (UPDATE_USER as any)(patchReq("http://localhost/api/admin/users/u1", { committeeId: null }), ctx("u1"));
    expect(res.status).toBe(200);
    expect(mocks.prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ committeeId: null }),
    }));
  });

  it("rejects unauthorized committee update", async () => {
    mocks.requirePermission.mockResolvedValue({ error: "Forbidden", status: 403 });
    const res = await (UPDATE_USER as any)(patchReq("http://localhost/api/admin/users/u1", { committeeId: "c2" }), ctx("u1"));
    expect(res.status).toBe(403);
    expect(mocks.prisma.user.update).not.toHaveBeenCalled();
  });

  it("still requires committee for non-admin, non-MTC members", async () => {
    mocks.prisma.committee.findUnique.mockResolvedValue(null);
    const res = await (CREATE_USER as any)(req("http://localhost/api/admin/users", {
      name: "Member User", email: "member@example.com", role: "MEMBER", position: "LEADER", isMTC: false, committeeId: null,
    }));
    expect(res.status).toBe(400);
    expect(mocks.prisma.user.create).not.toHaveBeenCalled();
  });
});

import fs from "node:fs";
import path from "node:path";

describe("admin account management translations", () => {
  const keys = ["edit", "close", "cancel", "phone", "academicNumber", "clubId"];
  for (const locale of ["en", "ar"]) {
    it(`has required user management keys in ${locale}`, () => {
      const p = path.join(process.cwd(), "messages", `${locale}.json`);
      const json = JSON.parse(fs.readFileSync(p, "utf8"));
      const users = json?.site?.adminPages?.users ?? {};
      for (const key of keys) {
        expect(typeof users[key], `${locale}.site.adminPages.users.${key}`).toBe("string");
        expect(users[key].length).toBeGreaterThan(0);
      }
    });
  }
});
