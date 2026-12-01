import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { canViewFormResponses } from "@/lib/forms";

type RouteContext = { params: Promise<{ id: string }> };

async function GETInternal(request: Request, context: RouteContext) {
  const access = await requirePermission("forms.responses.read");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const form = await prisma.form.findUnique({
    where: { id },
    include: { fields: { orderBy: { order: "asc" } }, eventLinks: { include: { event: { select: { committeeId: true } } } } },
  });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!canViewFormResponses(form, access.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim();
  const take = Math.min(100, Math.max(1, Number(url.searchParams.get("take") || 50)));
  const cursor = url.searchParams.get("cursor") || undefined;

  const where: Prisma.FormSubmissionWhereInput = { formId: id };
  if (q) {
    const ql = q.toLowerCase();
    const answerMatches = await prisma.$queryRaw<Array<{ submissionId: string }>>`
      SELECT DISTINCT "submissionId" FROM "FormAnswer"
      WHERE "submissionId" IN (SELECT "id" FROM "FormSubmission" WHERE "formId" = ${id})
      AND LOWER(COALESCE("value"::text,'')) LIKE ${'%' + ql + '%'}
    `;
    const insensitive = { contains: q, mode: "insensitive" as const };
    where.AND = [{
      OR: [
        { respondentName: insensitive } as Prisma.FormSubmissionWhereInput,
        { respondentEmail: insensitive } as Prisma.FormSubmissionWhereInput,
        { publicId: insensitive } as Prisma.FormSubmissionWhereInput,
        { respondentUser: { is: { name: insensitive } } } as Prisma.FormSubmissionWhereInput,
        { respondentUser: { is: { email: insensitive } } } as Prisma.FormSubmissionWhereInput,
        { answers: { some: { fileName: insensitive } } } as Prisma.FormSubmissionWhereInput,
        { id: { in: answerMatches.map((r) => r.submissionId) } },
      ],
    }];
  }

  const submissions = await prisma.formSubmission.findMany({
    where,
    include: { answers: true, respondentUser: { select: { id: true, name: true, email: true } } },
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = submissions.length > take;
  const pageItems = hasMore ? submissions.slice(0, take) : submissions;
  const nextCursor = hasMore ? pageItems[pageItems.length - 1]?.id : null;

  const total = await prisma.formSubmission.count({ where: { formId: id } });

  const last = pageItems[0]?.submittedAt ?? (await prisma.formSubmission.findFirst({ where: { formId: id }, orderBy: { submittedAt: "desc" }, select: { submittedAt: true } }))?.submittedAt ?? null;
  return NextResponse.json({
    form: { id: form.id, title: form.title, titleAr: form.titleAr, publicSlug: form.publicSlug, status: form.status, settings: form.settings ?? null, lastResponseAt: last },
    fields: form.fields.map((f) => ({ id: f.id, label: f.label, labelAr: f.labelAr, type: f.type, options: f.options, required: f.required })),
    total,
    submissions: pageItems.map((s) => ({
      id: s.id,
      publicId: s.publicId,
      submittedAt: s.submittedAt,
      respondentName: s.respondentUser?.name ?? s.respondentName,
      respondentEmail: s.respondentUser?.email ?? s.respondentEmail,
      respondentUserId: s.respondentUserId,
      answers: s.answers.map((a) => ({ fieldId: a.fieldId, value: a.value, fileName: a.fileName, hasFile: !!a.fileKey, fileSize: a.fileSize, fileMime: a.fileMime })),
    })),
    nextCursor,
  });
}

export const GET = withApiErrorHandling(GETInternal, "/api/forms/[id]/responses");
