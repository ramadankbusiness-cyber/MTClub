import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { canAccessCommittee } from "@/lib/permissions";
import { isClubCommitteeId } from "@/lib/committees";
import { writeAuditLog } from "@/lib/audit";
import { ImageUploadError, uploadEventCoverImage } from "@/lib/image-storage";

type RouteContext = { params: Promise<{ id: string }> };

async function POSTInternal(request: Request, context: RouteContext) {
  const access = await requirePermission("events.update");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true, committeeId: true } });
  if (!existing) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (existing.committeeId && !(await isClubCommitteeId(existing.committeeId))) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!canAccessCommittee(access.user, existing.committeeId)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }
  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Cover image is required" }, { status: 400 });

  let coverImage: string;
  try {
    coverImage = await uploadEventCoverImage(file, id);
  } catch (error) {
    if (error instanceof ImageUploadError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }

  const event = await prisma.event.update({ where: { id }, data: { coverImage } });
  await writeAuditLog({ actorId: access.user.id, action: "event.cover.update", targetType: "Event", targetId: id, details: { coverImage } });
  return NextResponse.json({ event, coverImage });
}

async function DELETEInternal(_request: Request, context: RouteContext) {
  const access = await requirePermission("events.update");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  const existing = await prisma.event.findUnique({ where: { id }, select: { id: true, committeeId: true } });
  if (!existing) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (existing.committeeId && !(await isClubCommitteeId(existing.committeeId))) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (!canAccessCommittee(access.user, existing.committeeId)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const event = await prisma.event.update({ where: { id }, data: { coverImage: null } });
  await writeAuditLog({ actorId: access.user.id, action: "event.cover.remove", targetType: "Event", targetId: id });
  return NextResponse.json({ event });
}

export const POST = withApiErrorHandling(POSTInternal, "/api/events/[id]/cover");
export const DELETE = withApiErrorHandling(DELETEInternal, "/api/events/[id]/cover");
