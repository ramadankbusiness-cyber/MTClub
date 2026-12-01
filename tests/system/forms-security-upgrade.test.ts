import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state: any = {
    form: null,
    submissions: [],
    uploads: [],
    answers: [],
  };
  const prisma = {
    form: { findUnique: vi.fn(async ({ where }: any) => state.form?.id === where.id || state.form?.publicSlug === where.publicSlug ? state.form : null) },
    formSubmission: {
      count: vi.fn(async ({ where }: any) => state.submissions.filter((s: any) => (!where?.formId || s.formId === where.formId) && (!where?.respondentUserId || s.respondentUserId === where.respondentUserId) && (!where?.respondentEmail || s.respondentEmail === where.respondentEmail) && (!where?.ipHash || s.ipHash === where.ipHash)).length),
      findFirst: vi.fn(async ({ where, select }: any) => {
        const found = state.submissions.find((s: any) => (!where?.formId || s.formId === where.formId) && (!where?.respondentUserId || s.respondentUserId === where.respondentUserId) && (!where?.respondentEmail || s.respondentEmail === where.respondentEmail) && (!where?.ipHash || s.ipHash === where.ipHash)) || null;
        if (!found) return null; if (!select) return found; const out: any = {}; for (const k of Object.keys(select)) out[k]=found[k]; return out;
      }),
      findUnique: vi.fn(async ({ where }: any) => state.submissions.find((s: any) => s.publicId === where.publicId) || null),
      findMany: vi.fn(async () => state.submissions),
      create: vi.fn(async ({ data }: any) => { const row = { id: `sub_${state.submissions.length+1}`, ...data, submittedAt: new Date('2026-01-01T00:00:00Z') }; state.submissions.push(row); return row; }),
    },
    formUpload: {
      aggregate: vi.fn(async () => ({ _sum: { fileSize: 0 } })),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => ({ id: 'up1', ...data })),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    formAnswer: { findFirst: vi.fn(async () => null) },
    $transaction: vi.fn(async (fn: any) => fn(prisma)),
    $queryRaw: vi.fn(async () => []),
  };
  return { state, prisma, auth: vi.fn(), writeAuditLog: vi.fn(), deleteFormFileIfUnreferenced: vi.fn(async () => true) };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: mocks.writeAuditLog }));
vi.mock("@/lib/security", () => ({ requestIp: () => "1.2.3.4", hashIdentifier: (v: string) => "hash_" + String(v) }));
vi.mock("@/lib/form-file-storage", async () => {
  const actual = await vi.importActual<any>("@/lib/form-file-storage");
  return { ...actual, deleteFormFileIfUnreferenced: mocks.deleteFormFileIfUnreferenced };
});

function req(url: string, body?: any, headers?: Record<string,string>) {
  return new Request(url, { method: "POST", headers: { "Content-Type":"application/json", ...(headers||{}) }, body: body ? JSON.stringify(body) : undefined });
}

describe("forms security upgrade", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.state.form = {
      id: "form1", publicSlug: "slug1", title: "T", titleAr: null, description: null, descriptionAr: null,
      accessMode: "PUBLIC", status: "PUBLISHED", opensAt: null, closesAt: null, maxResponses: null,
      duplicatePolicy: "ALLOW", settings: {}, fields: [], _count: { submissions: 0 }, eventLinks: []
    };
    mocks.state.submissions = [];
  });

  it("collectEmail enabled rejects missing email", async () => {
    mocks.state.form.settings = { collectEmail: true };
    const { POST } = await import("@/app/api/public/forms/[slug]/submit/route");
    const res = await POST(req("http://x/api/public/forms/slug1/submit", { answers: [], website: "" }), { params: Promise.resolve({ slug: "slug1" }) } as any);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.code).toBe("EMAIL_REQUIRED");
  });

  it("collectEmail enabled accepts respondentEmail", async () => {
    mocks.state.form.settings = { collectEmail: true };
    const { POST } = await import("@/app/api/public/forms/[slug]/submit/route");
    const res = await POST(req("http://x/api/public/forms/slug1/submit", { answers: [], website: "", respondentEmail: "a@b.com" }), { params: Promise.resolve({ slug: "slug1" }) } as any);
    expect(res.status).toBe(201);
  });

  it("summary endpoint denies when disabled", async () => {
    mocks.state.form.settings = { showResponseSummary: false };
    mocks.state.submissions = [{ id:"s1", publicId:"pub1234567890", formId:"form1", respondentUserId:null, answers:[] }];
    const { GET } = await import("@/app/api/public/forms/[slug]/submission/[publicId]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ slug: "slug1", publicId: "pub1234567890" }) } as any);
    expect(res.status).toBe(403);
  });

  it("summary endpoint denies another authenticated user", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "u2" } });
    mocks.state.form.settings = { showResponseSummary: true };
    mocks.state.submissions = [{ id:"s1", publicId:"pub1234567890", formId:"form1", respondentUserId:"u1", answers:[] }];
    const { GET } = await import("@/app/api/public/forms/[slug]/submission/[publicId]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ slug: "slug1", publicId: "pub1234567890" }) } as any);
    expect(res.status).toBe(403);
  });
});
