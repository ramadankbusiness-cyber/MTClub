import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { canViewFormResponses } from "@/lib/forms";
import { writeFormResponsesXlsx } from "@/lib/form-export";

type RouteContext = { params: Promise<{ id: string }> };

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") {
    const v = value as { fileName?: string };
    if (v.fileName) return String(v.fileName);
    return JSON.stringify(value);
  }
  return String(value);
}

async function GETInternal(request: Request, context: RouteContext) {
  const access = await requirePermission("forms.responses.export");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const form = await prisma.form.findUnique({
    where: { id },
    include: { fields: { orderBy: { order: "asc" } }, eventLinks: { include: { event: { select: { committeeId: true } } } } },
  });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!canViewFormResponses(form, access.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(request.url);
  const format = (url.searchParams.get("format") || "csv").toLowerCase();
  const locale = url.searchParams.get("locale") === "ar" ? "ar" : "en";
  const submissions = await prisma.formSubmission.findMany({
    where: { formId: id },
    include: { answers: true, respondentUser: { select: { name: true, email: true } } },
    orderBy: { submittedAt: "desc" },
    take: 5000,
  });

  const safeTitle = form.title.replace(/[^a-zA-Z0-9-_ ]+/g, "").trim().slice(0, 50) || "form-responses";

  if (format === "xlsx" || format === "excel") {
    const buf = writeFormResponsesXlsx({
      form: {
        title: form.title,
        titleAr: form.titleAr,
        status: form.status,
        accessMode: form.accessMode,
        createdAt: form.createdAt,
      },
      fields: form.fields.map((f) => ({ id: f.id, label: f.label, labelAr: f.labelAr })),
      submissions: submissions.map((s) => ({
        submittedAt: s.submittedAt,
        respondentName: s.respondentName,
        respondentEmail: s.respondentEmail,
        respondentUser: s.respondentUser,
        answers: s.answers.map((a) => ({ fieldId: a.fieldId, value: a.value, fileName: a.fileName })),
      })),
      locale,
      generatedAt: new Date(),
    });
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeTitle}.xlsx"`,
      },
    });
  }

  // CSV path preserved exactly as before (format/content/headers unchanged)
  const headers = ["Submitted At", "Respondent Name", "Respondent Email", ...form.fields.map((f) => f.label)];
  const rows = submissions.map((s) => {
    const byField = new Map(s.answers.map((a) => [a.fieldId, a.value]));
    return [
      s.submittedAt.toISOString(),
      s.respondentUser?.name ?? s.respondentName ?? "",
      s.respondentUser?.email ?? s.respondentEmail ?? "",
      ...form.fields.map((f) => formatValue(byField.get(f.id))),
    ];
  });
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const csv = XLSX.utils.sheet_to_csv(ws);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeTitle}.csv"`,
    },
  });
}

export const GET = withApiErrorHandling(GETInternal, "/api/forms/[id]/responses/export");
