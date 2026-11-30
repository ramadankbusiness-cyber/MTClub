import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { canManageForm, FORM_INCLUDE_MANAGE } from "@/lib/forms";
import { writeAuditLog } from "@/lib/audit";
import { ImageUploadError, uploadFormBannerImage } from "@/lib/image-storage";

type RouteContext = { params: Promise<{ id: string }> };

async function getManagedForm(id: string) {
  return prisma.form.findUnique({
    where: { id },
    include: {
      ...FORM_INCLUDE_MANAGE,
      eventLinks: { include: { event: { select: { id: true, title: true, titleAr: true, committeeId: true, startsAt: true } } } },
    },
  });
}

async function POSTInternal(request: Request, context: RouteContext) {
  const access = await requirePermission("forms.update");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const existing = await getManagedForm(id);
  if (!existing) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!canManageForm(existing, access.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Banner image is required" }, { status: 400 });

  let bannerUrl: string;
  try {
    bannerUrl = await uploadFormBannerImage(file, id);
  } catch (error) {
    if (error instanceof ImageUploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }

  const form = await prisma.form.update({
    where: { id },
    data: { bannerUrl, updatedById: access.user.id },
    include: FORM_INCLUDE_MANAGE,
  });

  await writeAuditLog({ actorId: access.user.id, action: "form.banner.update", targetType: "Form", targetId: id, details: { bannerUrl } });
  return NextResponse.json({ form, bannerUrl });
}

async function DELETEInternal(_request: Request, context: RouteContext) {
  const access = await requirePermission("forms.update");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const existing = await getManagedForm(id);
  if (!existing) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (!canManageForm(existing, access.user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const form = await prisma.form.update({
    where: { id },
    data: { bannerUrl: null, updatedById: access.user.id },
    include: FORM_INCLUDE_MANAGE,
  });

  await writeAuditLog({ actorId: access.user.id, action: "form.banner.remove", targetType: "Form", targetId: id });
  return NextResponse.json({ form });
}

export const POST = withApiErrorHandling(POSTInternal, "/api/forms/[id]/banner");
export const DELETE = withApiErrorHandling(DELETEInternal, "/api/forms/[id]/banner");
