import { describe, expect, it, vi, beforeEach } from "vitest";
import * as XLSX from "xlsx-js-style";
import zlib from "node:zlib";

function sheetXml(buf: Buffer, name: string) {
  // quick zip read
  const EOCD=0x06054b50, CD=0x02014b50;
  let eocd=-1; for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--){ if(buf.readUInt32LE(i)===EOCD){eocd=i;break;} }
  const cdOff=buf.readUInt32LE(eocd+16); const cdSize=buf.readUInt32LE(eocd+12);
  let p=cdOff; while(p<cdOff+cdSize){ if(buf.readUInt32LE(p)!==CD) break; const method=buf.readUInt16LE(p+10); const compSize=buf.readUInt32LE(p+20); const nameLen=buf.readUInt16LE(p+28); const extraLen=buf.readUInt16LE(p+30); const cLen=buf.readUInt16LE(p+32); const localOff=buf.readUInt32LE(p+42); const n=buf.slice(p+46,p+46+nameLen).toString("utf8"); if(n===name){ const lhName=buf.readUInt16LE(localOff+26); const lhExtra=buf.readUInt16LE(localOff+28); const data=buf.slice(localOff+30+lhName+lhExtra, localOff+30+lhName+lhExtra+compSize); const raw=method===8?zlib.inflateRawSync(data):data; return raw.toString("utf8"); } p+=46+nameLen+extraLen+cLen; }
  return "";
}

const h = vi.hoisted(() => {
  const state: any = { form: null, submissions: [] as any[] };
  return {
    state,
    requirePermission: vi.fn(async () => ({ user: { id: "u1", role: "ADMIN", admin: { permissions: [] } } })),
    canViewFormResponses: vi.fn(() => true),
    prisma: {
      form: { findUnique: vi.fn(async () => state.form) },
      formSubmission: { findMany: vi.fn(async () => state.submissions) },
    },
  };
});

vi.mock("@/lib/auth-guards", () => ({ requirePermission: h.requirePermission }));
vi.mock("@/lib/forms", () => ({ canViewFormResponses: h.canViewFormResponses }));
vi.mock("@/lib/prisma", () => ({ prisma: h.prisma }));

function mkReq(url: string) { return new Request(url); }
function ctx(id = "f1") { return { params: Promise.resolve({ id }) }; }

describe("forms export", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    h.requirePermission.mockResolvedValue({ user: { id: "u1", role: "ADMIN" } });
    h.canViewFormResponses.mockReturnValue(true);
    h.state.form = {
      id: "f1", title: "Event Feedback", titleAr: "ملاحظات الفعالية", status: "PUBLISHED", accessMode: "PUBLIC", createdAt: new Date("2026-01-01T00:00:00Z"),
      fields: [
        { id: "q1", label: "Name", labelAr: "الاسم", order: 1 },
        { id: "q2", label: "Comment", labelAr: "تعليق", order: 2 },
      ],
      eventLinks: [],
    };
    h.state.submissions = [
      {
        id: "s1", submittedAt: new Date("2026-02-01T10:00:00Z"),
        respondentName: "Alice", respondentEmail: "alice@example.com", respondentUser: null,
        answers: [
          { fieldId: "q1", value: "Alice" },
          { fieldId: "q2", value: "Hello" },
        ],
      },
    ];
  });

  it("generates xlsx workbook with overview and responses sheets", async () => {
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=en"), ctx() as any);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml");
    const buf = Buffer.from(await res.arrayBuffer());
    const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
    expect(wb.SheetNames.length).toBe(2);
    expect(wb.SheetNames[0].toLowerCase()).toContain("overview");
    expect(wb.SheetNames[1].toLowerCase()).toContain("response");
  });

  it("preserves response rows and answers in English export", async () => {
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=en"), ctx() as any);
    const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[1]];
    expect(ws["A1"]?.v).toBe("Submitted at");
    expect(ws["B1"]?.v).toBe("Respondent name");
    expect(ws["D1"]?.v).toBe("Name");
    expect(ws["E1"]?.v).toBe("Comment");
    expect(ws["B2"]?.v).toBe("Alice");
    expect(ws["C2"]?.v).toBe("alice@example.com");
    expect(ws["D2"]?.v).toBe("Alice");
    expect(ws["E2"]?.v).toBe("Hello");
  });

  it("localizes Arabic export headers and sets RTL", async () => {
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=ar"), ctx() as any);
    const buf = Buffer.from(await res.arrayBuffer());
    const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
    expect(wb.Workbook?.Views?.[0]?.RTL).toBe(true);
    const ws = wb.Sheets[wb.SheetNames[1]] as any;
    expect(ws["A1"]?.v).toBe("وقت الإرسال");
    expect(ws["D1"]?.v).toBe("الاسم");
    expect(ws["E1"]?.v).toBe("تعليق");
    const xml = sheetXml(buf, "xl/worksheets/sheet2.xml");
    expect(xml).toContain('rightToLeft="1"');
  });

  it("configures freeze panes and autofilter on responses sheet", async () => {
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=en"), ctx() as any);
    const buf = Buffer.from(await res.arrayBuffer());
    const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[1]] as any;
    expect(ws["!autofilter"]?.ref).toBeTruthy();
    const xml = sheetXml(buf, "xl/worksheets/sheet2.xml");
    expect(xml).toContain('state="frozen"');
    expect(xml).toContain('ySplit="1"');
    expect(xml).toContain('<autoFilter');
  });

  it("handles empty dataset", async () => {
    h.state.submissions = [];
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=en"), ctx() as any);
    expect(res.status).toBe(200);
    const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[1]];
    expect(ws["A1"]?.v).toBe("Submitted at");
    // no response data row values except no-responses message
    expect(String(ws["A2"]?.v || "")).toMatch(/No responses/);
  });

  it("preserves long and unicode/Arabic answers", async () => {
    const long = "A".repeat(5000);
    const arabic = "هذا نص عربي طويل مع رموز 😀";
    h.state.submissions[0].answers = [
      { fieldId: "q1", value: arabic },
      { fieldId: "q2", value: long },
    ];
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=ar"), ctx() as any);
    const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[1]];
    expect(ws["D2"]?.v).toBe(arabic);
    expect(ws["E2"]?.v).toBe(long);
  });

  it("protects against formula injection in xlsx cells", async () => {
    h.state.submissions[0].answers = [
      { fieldId: "q1", value: "=SUM(A1:A2)" },
      { fieldId: "q2", value: "+CMD()" },
    ];
    h.state.submissions[0].respondentName = "-danger";
    h.state.submissions[0].respondentEmail = "@bad";
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=en"), ctx() as any);
    const wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[1]];
    expect(String(ws["B2"]?.v)).toMatch(/^'/);
    expect(String(ws["C2"]?.v)).toMatch(/^'/);
    expect(String(ws["D2"]?.v)).toMatch(/^'/);
    expect(String(ws["E2"]?.v)).toMatch(/^'/);
  });

  it("keeps CSV export unchanged", async () => {
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=csv&locale=ar"), ctx() as any);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    const text = await res.text();
    const firstLine = text.split(/\r?\n/)[0];
    expect(firstLine).toBe("Submitted At,Respondent Name,Respondent Email,Name,Comment");
    expect(text).toContain("Alice,alice@example.com,Alice,Hello");
  });

  it("preserves authorization behavior", async () => {
    h.requirePermission.mockResolvedValue({ error: "Forbidden", status: 403 });
    const { GET } = await import("@/app/api/forms/[id]/responses/export/route");
    const res = await GET(mkReq("http://x/api/forms/f1/responses/export?format=xlsx&locale=en"), ctx() as any);
    expect(res.status).toBe(403);
  });
});
