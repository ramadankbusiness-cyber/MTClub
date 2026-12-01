import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { canViewFormResponses } from "@/lib/forms";

type RouteContext = { params: Promise<{ id: string }> };

async function GETInternal(_request: Request, context: RouteContext) {
  const access = await requirePermission("forms.responses.read");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const form = await prisma.form.findUnique({
    where: { id },
    include: { fields: { orderBy: { order: "asc" } }, eventLinks: { include: { event: { select: { committeeId: true } } } } },
  });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!canViewFormResponses(form, access.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const total = await prisma.formSubmission.count({ where: { formId: id } });
  const last = await prisma.formSubmission.findFirst({ where: { formId: id }, orderBy: { submittedAt: "desc" }, select: { submittedAt: true } });

  const timelineRows = await prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
    SELECT date_trunc('day', "submittedAt") AS day, COUNT(*)::bigint AS count
    FROM "FormSubmission"
    WHERE "formId" = ${id}
    GROUP BY 1
    ORDER BY 1 ASC
  `;
  const timeline = timelineRows.map((r) => ({ day: r.day.toISOString().slice(0, 10), count: Number(r.count) }));

  const perField: Record<string, { type: string; counts?: { value: string; count: number }[]; fileCount?: number; totalSize?: number; answeredCount?: number }> = {};
  for (const field of form.fields) {
    if (["MULTIPLE_CHOICE", "DROPDOWN"].includes(field.type)) {
      const rows = await prisma.$queryRaw<Array<{ value: string | null; count: bigint }>>`
        SELECT ("value" #>> '{}')::text AS value, COUNT(*)::bigint AS count
        FROM "FormAnswer"
        WHERE "fieldId" = ${field.id}
        AND "value" IS NOT NULL
        GROUP BY 1
        ORDER BY count DESC
      `;
      perField[field.id] = { type: field.type, counts: rows.map((r) => ({ value: r.value ?? "", count: Number(r.count) })) };
    } else if (field.type === "CHECKBOXES") {
      const rows = await prisma.$queryRaw<Array<{ value: string | null; count: bigint }>>`
        SELECT elem::text AS value, COUNT(*)::bigint AS count
        FROM "FormAnswer", LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof("value"::jsonb) = 'array' THEN "value"::jsonb ELSE '[]'::jsonb END) AS elem
        WHERE "fieldId" = ${field.id}
        GROUP BY 1
        ORDER BY count DESC
      `;
      perField[field.id] = { type: field.type, counts: rows.map((r) => ({ value: String(r.value ?? "").replace(/^"|"$/g, ""), count: Number(r.count) })) };
    } else if (field.type === "FILE_UPLOAD") {
      const rows = await prisma.$queryRaw<Array<{ count: bigint; total_size: bigint | null }>>`
        SELECT COUNT(*)::bigint AS count, COALESCE(SUM("fileSize"),0)::bigint AS total_size
        FROM "FormAnswer"
        WHERE "fieldId" = ${field.id} AND "fileKey" IS NOT NULL
      `;
      const r = rows[0];
      perField[field.id] = { type: field.type, fileCount: Number(r?.count ?? 0), totalSize: Number(r?.total_size ?? 0) };
    } else {
      const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count
        FROM "FormAnswer"
        WHERE "fieldId" = ${field.id} AND "value" IS NOT NULL
      `;
      perField[field.id] = { type: field.type, answeredCount: Number(rows[0]?.count ?? 0) };
    }
  }

  return NextResponse.json({
    form: { id: form.id, status: form.status, settings: form.settings ?? null },
    total,
    lastResponseAt: last?.submittedAt ?? null,
    timeline,
    perField,
  });
}

export const GET = withApiErrorHandling(GETInternal, "/api/forms/[id]/analytics");
