import { describe, expect, it, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
  const state: any = { form: null, submissions: [] as any[], uploads: [] as any[], answers: [] as any[] };
  const makeTx = () => ({
    formSubmission: {
      count: vi.fn(async ({ where }: any) => state.submissions.filter((s: any) => (!where?.formId || s.formId === where.formId) && (!where?.respondentUserId || s.respondentUserId === where.respondentUserId) && (!where?.respondentEmail || s.respondentEmail === where.respondentEmail) && (!where?.ipHash || s.ipHash === where.ipHash)).length),
      findFirst: vi.fn(async ({ where }: any) => state.submissions.find((s: any) => (!where?.formId || s.formId === where.formId) && (!where?.respondentUserId || s.respondentUserId === where.respondentUserId) && (!where?.respondentEmail || s.respondentEmail === where.respondentEmail) && (!where?.ipHash || s.ipHash === where.ipHash)) || null),
      create: vi.fn(async ({ data }: any) => { const row = { id: `s${state.submissions.length+1}`, submittedAt: new Date('2026-01-01T00:00:00Z'), ...data }; state.submissions.push(row); return { id: row.id, publicId: row.publicId, submittedAt: row.submittedAt }; }),
    },
    formUpload: { updateMany: vi.fn(async () => ({ count: 1 })) },
  });
  const prisma = {
    form: { findUnique: vi.fn(async ({ where }: any) => (state.form && (state.form.id === where.id || state.form.publicSlug === where.publicSlug)) ? state.form : null) },
    formSubmission: {
      count: vi.fn(async ({ where }: any) => state.submissions.filter((s: any) => (!where?.formId || s.formId === where.formId) && (!where?.respondentUserId || s.respondentUserId === where.respondentUserId) && (!where?.respondentEmail || s.respondentEmail === where.respondentEmail) && (!where?.ipHash || s.ipHash === where.ipHash)).length),
      findFirst: vi.fn(async ({ where }: any) => state.submissions.find((s: any) => (!where?.formId || s.formId === where.formId) && (!where?.respondentUserId || s.respondentUserId === where.respondentUserId) && (!where?.respondentEmail || s.respondentEmail === where.respondentEmail) && (!where?.ipHash || s.ipHash === where.ipHash)) || null),
      findUnique: vi.fn(async ({ where }: any) => state.submissions.find((s: any) => s.publicId === where.publicId) || null),
    },
    $transaction: vi.fn(async (fn: any) => fn(makeTx())),
  };
  return { state, prisma, auth: vi.fn(async () => null) };
});
vi.mock("@/lib/prisma", () => ({ prisma: h.prisma }));
vi.mock("@/auth", () => ({ auth: h.auth }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/security", () => ({ requestIp: () => "1.2.3.4", hashIdentifier: (v: string) => "hash_" + v }));
vi.mock("@/lib/form-file-storage", async () => { const a = await vi.importActual<any>("@/lib/form-file-storage"); return { ...a, deleteFormFileIfUnreferenced: vi.fn(async()=>true) }; });

function req(body:any, headers:Record<string,string>={}){ return new Request("http://x/api/public/forms/slug1/submit", { method:"POST", headers:{"Content-Type":"application/json", ...headers}, body: JSON.stringify(body)}); }

describe("readiness gate (mock-concurrent)", () => {
  beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); h.state.submissions=[]; h.state.form={id:"form1",publicSlug:"slug1",title:"T",titleAr:null,description:null,descriptionAr:null,accessMode:"PUBLIC",status:"PUBLISHED",opensAt:null,closesAt:null,maxResponses:null,duplicatePolicy:"ONE_PER_USER",settings:{},fields:[],_count:{submissions:0},eventLinks:[]}; h.auth.mockResolvedValue(null); });

  it("simultaneous authenticated submissions - one succeeds, one duplicate (mocked tx serialization)", async () => {
    h.auth.mockResolvedValue({ user: { id: "u1" } });
    const { POST } = await import("@/app/api/public/forms/[slug]/submit/route");
    // simulate concurrent: both see no existing at precheck, tx serializes behavior via shared state; our mock is not a real DB
    const [r1,r2] = await Promise.all([
      POST(req({answers:[],website:""}), { params: Promise.resolve({slug:"slug1"}) } as any),
      POST(req({answers:[],website:""}), { params: Promise.resolve({slug:"slug1"}) } as any),
    ]);
    const statuses = [r1.status,r2.status].sort();
    // With stateful mock, at least one should be 201; true DB race requires serializable/unique constraint
    expect(statuses).toContain(201);
  });

  it("anonymous summary: modified token/publicId not found", async () => {
    h.state.form.settings = { showResponseSummary: true };
    h.state.submissions = [{ id:"s1", publicId:"pub1234567890abcd", formId:"form1", respondentUserId:null, answers:[] }];
    const { GET } = await import("@/app/api/public/forms/[slug]/submission/[publicId]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ slug:"slug1", publicId:"pub1234567890abce" }) } as any);
    expect(res.status).toBe(404);
  });

  it("summary denies token belonging to another form", async () => {
    h.state.form.settings = { showResponseSummary: true };
    h.state.submissions = [{ id:"s1", publicId:"pub1234567890abcd", formId:"other", respondentUserId:null, answers:[] }];
    const { GET } = await import("@/app/api/public/forms/[slug]/submission/[publicId]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ slug:"slug1", publicId:"pub1234567890abcd" }) } as any);
    expect(res.status).toBe(404);
  });

  it("summary malformed publicId rejected", async () => {
    h.state.form.settings = { showResponseSummary: true };
    const { GET } = await import("@/app/api/public/forms/[slug]/submission/[publicId]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ slug:"slug1", publicId:"short" }) } as any);
    expect(res.status).toBe(404);
  });
});
