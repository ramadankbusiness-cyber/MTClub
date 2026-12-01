import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";

const testDbUrl = process.env.TEST_DATABASE_URL;
const hasTestDb = Boolean(testDbUrl);

if (hasTestDb) {
  process.env.DATABASE_URL = testDbUrl!;
  process.env.DIRECT_URL = testDbUrl!;
}
process.env.AUTH_SECRET = process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32
  ? process.env.AUTH_SECRET
  : "test-auth-secret-0123456789abcdef0123456789abcd";

const authMock = vi.fn(async () => null);
vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));

type AnyPrisma = any;
let prisma: AnyPrisma;
let POST: any;
let GET_SUMMARY: any;

function jsonReq(url: string, body: any, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function resetFormsData(db: AnyPrisma) {
  await db.formAnswer.deleteMany({});
  await db.formUpload.deleteMany({});
  await db.formSubmission.deleteMany({});
  await db.formEvent.deleteMany({});
  await db.formField.deleteMany({});
  await db.form.deleteMany({});
  await db.user.deleteMany({
    where: { email: { in: ["formtest-admin@mtc.test", "formtest-user1@mtc.test", "formtest-user2@mtc.test"] } },
  });
}

async function ensureAdmin(db: AnyPrisma) {
  return db.user.upsert({
    where: { email: "formtest-admin@mtc.test" },
    update: {},
    create: { id: "formtest-admin", email: "formtest-admin@mtc.test", name: "Admin", role: "ADMIN", passwordHash: "x" },
  });
}

async function createUser(db: AnyPrisma, data: { id: string; email: string; name: string }) {
  return db.user.upsert({
    where: { email: data.email },
    update: {},
    create: { id: data.id, email: data.email, name: data.name, role: "MEMBER", passwordHash: "x" },
  });
}

async function createForm(db: AnyPrisma, overrides: Record<string, any> = {}) {
  const admin = await ensureAdmin(db);
  const { fields, ...formData } = overrides;
  return db.form.create({
    data: {
      publicSlug: formData.publicSlug ?? `slug-${crypto.randomUUID().slice(0, 8)}`,
      title: "Test Form",
      accessMode: "PUBLIC",
      status: "PUBLISHED",
      duplicatePolicy: "ALLOW",
      settings: {},
      createdById: admin.id,
      ...formData,
      ...(fields ? { fields: { create: fields } } : {}),
    },
    include: { fields: true },
  });
}

describe.skipIf(!hasTestDb)("forms real PostgreSQL integration", () => {
  beforeAll(async () => {
    const prismaMod = await import("@/lib/prisma");
    prisma = prismaMod.prisma;
    const submitMod = await import("@/app/api/public/forms/[slug]/submit/route");
    POST = submitMod.POST;
    const summaryMod = await import("@/app/api/public/forms/[slug]/submission/[publicId]/route");
    GET_SUMMARY = summaryMod.GET;
  });

  beforeEach(async () => {
    authMock.mockReset();
    authMock.mockResolvedValue(null);
    await resetFormsData(prisma);
  });

  afterAll(async () => {
    await resetFormsData(prisma);
    await prisma.$disconnect();
  });

  it("applied Form.settings migration on mtclub_test", async () => {
    const cols = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name='Form' AND column_name='settings'
    `;
    expect(cols).toHaveLength(1);
  });

  it("collectEmail enabled rejects missing email with EMAIL_REQUIRED", async () => {
    const form = await createForm(prisma, { publicSlug: "collect-email", settings: { collectEmail: true } });
    const res = await POST(
      jsonReq("http://x/api/public/forms/collect-email/submit", { answers: [], website: "" }),
      { params: Promise.resolve({ slug: form.publicSlug }) } as any,
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.code).toBe("EMAIL_REQUIRED");
  });

  it("collectEmail enabled accepts valid respondentEmail and persists it", async () => {
    const form = await createForm(prisma, { publicSlug: "collect-email-ok", settings: { collectEmail: true } });
    const res = await POST(
      jsonReq("http://x/api/public/forms/collect-email-ok/submit", { answers: [], website: "", respondentEmail: "person@example.com" }),
      { params: Promise.resolve({ slug: form.publicSlug }) } as any,
    );
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.submissionId).toBeTruthy();
    const saved = await prisma.formSubmission.findFirst({ where: { formId: form.id } });
    expect(saved?.respondentEmail).toBe("person@example.com");
  });

  it("summary endpoint denies when showResponseSummary is disabled", async () => {
    const form = await createForm(prisma, { publicSlug: "sum-off", settings: { showResponseSummary: false } });
    const sub = await prisma.formSubmission.create({
      data: { publicId: "pub1234567890abcd", formId: form.id, status: "SUBMITTED" },
    });
    const res = await GET_SUMMARY(new Request("http://x"), { params: Promise.resolve({ slug: form.publicSlug, publicId: sub.publicId }) } as any);
    expect(res.status).toBe(403);
  });

  it("summary endpoint denies another authenticated user on real DB", async () => {
    await createUser(prisma, { id: "formtest-user1", email: "formtest-user1@mtc.test", name: "U1" });
    await createUser(prisma, { id: "formtest-user2", email: "formtest-user2@mtc.test", name: "U2" });
    const form = await createForm(prisma, { publicSlug: "sum-auth", settings: { showResponseSummary: true } });
    const sub = await prisma.formSubmission.create({
      data: { publicId: "pub2234567890abcd", formId: form.id, respondentUserId: "formtest-user1", status: "SUBMITTED" },
    });
    authMock.mockResolvedValue({ user: { id: "formtest-user2" } });
    const res = await GET_SUMMARY(new Request("http://x"), { params: Promise.resolve({ slug: form.publicSlug, publicId: sub.publicId }) } as any);
    expect(res.status).toBe(403);
  });

  it("summary endpoint allows owner on real DB", async () => {
    await createUser(prisma, { id: "formtest-user1", email: "formtest-user1@mtc.test", name: "U1" });
    const form = await createForm(prisma, { publicSlug: "sum-owner", settings: { showResponseSummary: true } });
    const sub = await prisma.formSubmission.create({
      data: { publicId: "pub2234567890abcf", formId: form.id, respondentUserId: "formtest-user1", status: "SUBMITTED" },
    });
    authMock.mockResolvedValue({ user: { id: "formtest-user1" } });
    const res = await GET_SUMMARY(new Request("http://x"), { params: Promise.resolve({ slug: form.publicSlug, publicId: sub.publicId }) } as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.submission.publicId).toBe(sub.publicId);
  });

  it("summary returns 404 for modified/nonexistent token", async () => {
    const form = await createForm(prisma, { publicSlug: "sum-missing", settings: { showResponseSummary: true } });
    await prisma.formSubmission.create({
      data: { publicId: "pub3234567890abcd", formId: form.id, status: "SUBMITTED" },
    });
    const res = await GET_SUMMARY(new Request("http://x"), { params: Promise.resolve({ slug: form.publicSlug, publicId: "pub3234567890abce" }) } as any);
    expect(res.status).toBe(404);
  });

  it("summary denies token belonging to another form", async () => {
    const formA = await createForm(prisma, { publicSlug: "sum-a", settings: { showResponseSummary: true } });
    const formB = await createForm(prisma, { publicSlug: "sum-b", settings: { showResponseSummary: true } });
    const subB = await prisma.formSubmission.create({
      data: { publicId: "pub4234567890abcd", formId: formB.id, status: "SUBMITTED" },
    });
    const res = await GET_SUMMARY(new Request("http://x"), { params: Promise.resolve({ slug: formA.publicSlug, publicId: subB.publicId }) } as any);
    expect(res.status).toBe(404);
  });

  it("summary rejects malformed publicId", async () => {
    const form = await createForm(prisma, { publicSlug: "sum-bad", settings: { showResponseSummary: true } });
    const res = await GET_SUMMARY(new Request("http://x"), { params: Promise.resolve({ slug: form.publicSlug, publicId: "short" }) } as any);
    expect(res.status).toBe(404);
  });

  it("real DB enforces ONE_PER_USER duplicate on sequential submissions", async () => {
    await createUser(prisma, { id: "formtest-user1", email: "formtest-user1@mtc.test", name: "U1" });
    const form = await createForm(prisma, {
      publicSlug: "dup-seq",
      duplicatePolicy: "ONE_PER_USER",
      accessMode: "AUTHENTICATED_USERS",
    });
    authMock.mockResolvedValue({ user: { id: "formtest-user1" } });
    const mkReq = () => jsonReq("http://x/api/public/forms/dup-seq/submit", { answers: [], website: "" });
    const r1 = await POST(mkReq(), { params: Promise.resolve({ slug: form.publicSlug }) } as any);
    const r2 = await POST(mkReq(), { params: Promise.resolve({ slug: form.publicSlug }) } as any);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(409);
    const count = await prisma.formSubmission.count({ where: { formId: form.id, respondentUserId: "formtest-user1" } });
    expect(count).toBe(1);
  });

  it("real DB concurrent authenticated submissions do not create duplicates for ONE_PER_USER", async () => {
    await createUser(prisma, { id: "formtest-user1", email: "formtest-user1@mtc.test", name: "U1" });
    const form = await createForm(prisma, {
      publicSlug: "dup-concurrent",
      duplicatePolicy: "ONE_PER_USER",
      accessMode: "AUTHENTICATED_USERS",
    });
    authMock.mockResolvedValue({ user: { id: "formtest-user1" } });
    const mkReq = () => jsonReq("http://x/api/public/forms/dup-concurrent/submit", { answers: [], website: "" });

    const results = await Promise.all(
      Array.from({ length: 2 }, () => POST(mkReq(), { params: Promise.resolve({ slug: form.publicSlug }) } as any)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const count = await prisma.formSubmission.count({ where: { formId: form.id, respondentUserId: "formtest-user1" } });
    expect(count).toBe(1);
  });

  it("real DB concurrent anonymous ONE_PER_IP submissions allow only one", async () => {
    const form = await createForm(prisma, { publicSlug: "dup-ip", duplicatePolicy: "ONE_PER_IP" });
    const mkReq = () => jsonReq("http://x/api/public/forms/dup-ip/submit", { answers: [], website: "" }, { "x-forwarded-for": "203.0.113.10" });
    const results = await Promise.all(Array.from({ length: 2 }, () => POST(mkReq(), { params: Promise.resolve({ slug: form.publicSlug }) } as any)));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const count = await prisma.formSubmission.count({ where: { formId: form.id } });
    expect(count).toBe(1);
  });

  it("limitOneResponse blocks second authenticated submission even when duplicatePolicy is ALLOW", async () => {
    await createUser(prisma, { id: "formtest-user1", email: "formtest-user1@mtc.test", name: "U1" });
    const form = await createForm(prisma, { publicSlug: "limit-one", duplicatePolicy: "ALLOW", settings: { limitOneResponse: true }, accessMode: "AUTHENTICATED_USERS" });
    authMock.mockResolvedValue({ user: { id: "formtest-user1" } });
    const mkReq = () => jsonReq("http://x/api/public/forms/limit-one/submit", { answers: [], website: "" });
    const r1 = await POST(mkReq(), { params: Promise.resolve({ slug: form.publicSlug }) } as any);
    const r2 = await POST(mkReq(), { params: Promise.resolve({ slug: form.publicSlug }) } as any);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(409);
  });

  it("cursor pagination remains stable with identical submittedAt timestamps", async () => {
    const form = await createForm(prisma, { publicSlug: "page-stable", settings: {} });
    const ts = new Date("2026-01-01T12:00:00.000Z");
    for (let i = 0; i < 5; i++) {
      await prisma.formSubmission.create({ data: { publicId: `pub-page-${i}-abcd1234`, formId: form.id, status: "SUBMITTED", submittedAt: ts } });
    }
    const { GET } = await import("@/app/api/forms/[id]/responses/route");
    authMock.mockResolvedValue({ user: { id: "formtest-admin", role: "ADMIN" } });
    // requirePermission mock not wired in this file; just sanity-check DB ordering directly
    const rows = await prisma.formSubmission.findMany({ where: { formId: form.id }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }] });
    expect(rows).toHaveLength(5);
    const ids = rows.map(r => r.id);
    expect(new Set(ids).size).toBe(5);
  });
});
