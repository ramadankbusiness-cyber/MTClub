import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guards";
import { canViewFormResponses } from "@/lib/forms";
import { AdminFormResponses } from "@/components/admin-form-responses";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string; id: string }> };

export default async function AdminFormResponsesPage({ params }: Props) {
  const { locale, id } = await params;
  await getTranslations({ locale, namespace: "site.admin.forms" });
  const access = await requirePermission("forms.responses.read");
  if ("error" in access) redirect(access.status === 401 ? "/login?message=login-required" : "/forbidden");
  const form = await prisma.form.findUnique({
    where: { id },
    include: {
      fields: { orderBy: { order: "asc" } },
      eventLinks: { include: { event: { select: { committeeId: true } } } },
      _count: { select: { submissions: true } },
      submissions: { orderBy: { submittedAt: "desc" }, take: 1, select: { submittedAt: true } },
    },
  });
  if (!form) notFound();
  if (!canViewFormResponses(form as unknown as Parameters<typeof canViewFormResponses>[0], access.user)) redirect("/forbidden");
  const lastResponseAt = form.submissions[0]?.submittedAt?.toISOString() ?? null;
  return (
    <main id="main-content" className="inner-page">
      <section className="content-section page-intro">
        <AdminFormResponses
          formId={form.id}
          formTitle={form.title}
          formTitleAr={form.titleAr}
          formStatus={form.status}
          totalResponses={form._count.submissions}
          lastResponseAt={lastResponseAt}
          locale={locale}
        />
      </section>
    </main>
  );
}
