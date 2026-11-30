import { PublicFormRenderer } from "@/components/public-form-renderer";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string; slug: string }> };

export default async function PublicFormPage({ params }: Props) {
  const { locale, slug } = await params;
  return (
    <main id="main-content" className="inner-page">
      <section className="content-section page-intro">
        <PublicFormRenderer slug={slug} locale={locale} />
      </section>
    </main>
  );
}
