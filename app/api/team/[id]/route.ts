import { withApiErrorHandling } from "@/lib/api-error-handler";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { teamMemberSchema } from "@/lib/schemas";
import { writeAuditLog } from "@/lib/audit";
import { isClubCommitteeId } from "@/lib/committees";

type RouteContext = { params: Promise<{ id: string }> };

async function PATCHInternal(request: Request, context: RouteContext) {
  const access = await requirePermission("team.manage");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const body: unknown = await request.json().catch(() => null);
  const parsed = teamMemberSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Check the team member details." }, { status: 400 });
  if (parsed.data.committeeId && !(await isClubCommitteeId(parsed.data.committeeId, { includeMTC: true }))) {
    return NextResponse.json({ error: "Choose an existing committee." }, { status: 400 });
  }
  const selectedCommittee = parsed.data.committeeId
    ? await prisma.committee.findUnique({ where: { id: parsed.data.committeeId }, select: { key: true } })
    : null;
  const isMTC = parsed.data.isMTC || selectedCommittee?.key === "mtc";
  const { id } = await context.params;
  let member;
  try {
    member = await prisma.teamMember.update({
      where: { id },
      data: {
        name: parsed.data.name,
        title: parsed.data.title,
        titleAr: parsed.data.titleAr || null,
        position: parsed.data.position,
        isMTC,
        committeeId: parsed.data.committeeId ?? null,
        bio: parsed.data.bio || null,
        bioAr: parsed.data.bioAr || null,
        socialLinks: parsed.data.socialLinks ?? undefined,
        photoUrl: parsed.data.photoUrl || null,
        order: parsed.data.order,
        visible: parsed.data.visible,
        userId: parsed.data.userId || null,
      },
      include: { committee: { select: { id: true, key: true, name: true, nameAr: true } } },
    });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "";
    if (code === "P2025") return NextResponse.json({ error: "Team entry not found." }, { status: 404 });
    if (code === "P2002") return NextResponse.json({ error: "This team member conflicts with an existing record. Check linked account or duplicate data." }, { status: 409 });
    if (code === "P2003") return NextResponse.json({ error: "The selected committee or linked account is invalid." }, { status: 400 });
    if (code === "P2021" || code === "P2022") {
      console.error("[team.update] database schema mismatch", { code, message: error instanceof Error ? error.message : "unknown" });
      return NextResponse.json({ error: "Team data is temporarily unavailable due to a database setup issue. Please contact an administrator." }, { status: 503 });
    }
    throw error;
  }
  await writeAuditLog({ actorId: access.user.id, action: "team.update", targetType: "TeamMember", targetId: id });
  return NextResponse.json({ member });
}

async function DELETEInternal(_request: Request, context: RouteContext) {
  const access = await requirePermission("team.manage");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await context.params;
  try {
    await prisma.teamMember.delete({ where: { id } });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "";
    if (code === "P2025") return NextResponse.json({ error: "Team entry not found." }, { status: 404 });
    if (code === "P2021" || code === "P2022") {
      console.error("[team.delete] database schema mismatch", { code, message: error instanceof Error ? error.message : "unknown" });
      return NextResponse.json({ error: "Team data is temporarily unavailable due to a database setup issue. Please contact an administrator." }, { status: 503 });
    }
    throw error;
  }
  await writeAuditLog({ actorId: access.user.id, action: "team.delete", targetType: "TeamMember", targetId: id });
  return NextResponse.json({ ok: true });
}

export const PATCH = withApiErrorHandling(PATCHInternal, "/api/team/[id]");
export const DELETE = withApiErrorHandling(DELETEInternal, "/api/team/[id]");
