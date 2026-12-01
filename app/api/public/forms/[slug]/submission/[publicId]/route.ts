import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { requestIp, hashIdentifier } from "@/lib/security";

type RouteContext = { params: Promise<{ slug: string; publicId: string }> };

async function GETInternal(request: Request, context: RouteContext) {
  const { slug, publicId } = await context.params;
  if (!publicId || publicId.length < 10 || publicId.length > 64) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const ip = requestIp(request);
  const ipKey = hashIdentifier(ip || "unknown-ip");
  const rl = checkRateLimit(`form-summary:${slug}:${ipKey}`, 30, 60_000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const form = await prisma.form.findUnique({
    where: { publicSlug: slug },
    include: { fields: { where: { isArchived: false }, orderBy: { order: "asc" } } },
  });
  if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const settings = form.settings && typeof form.settings === "object" && !Array.isArray(form.settings) ? (form.settings as Record<string, unknown>) : {};
  if (settings.showResponseSummary !== true) return NextResponse.json({ error: "Not available" }, { status: 403 });

  const submission = await prisma.formSubmission.findUnique({
    where: { publicId },
    include: { answers: true },
  });
  if (!submission || submission.formId !== form.id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // For authenticated submissions, require the same user. For anonymous, possession of unguessable publicId acts as capability token.
  if (submission.respondentUserId) {
    const session = await auth();
    if (!session?.user?.id || session.user.id !== submission.respondentUserId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  return NextResponse.json({
    submission: {
      publicId: submission.publicId,
      submittedAt: submission.submittedAt,
      answers: submission.answers.map((a) => ({ fieldId: a.fieldId, value: a.value, fileName: a.fileName, hasFile: !!a.fileKey })),
    },
    fields: form.fields.map((f) => ({ id: f.id, label: f.label, labelAr: f.labelAr, type: f.type, options: f.options, required: f.required })),
  });
}

export const GET = withApiErrorHandling(GETInternal, "/api/public/forms/[slug]/submission/[publicId]");
