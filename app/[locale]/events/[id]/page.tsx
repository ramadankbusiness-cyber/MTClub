import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { EventDetail } from "@/components/event-detail";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  if (locale !== "en" && locale !== "ar") return {};
  if (!process.env.DATABASE_URL) return {};
  const event = await prisma.event.findFirst({ where: { id, published: true, archivedAt: null }, select: { title: true, titleAr: true, description: true, descriptionAr: true, coverImage: true } });
  if (!event) return {};
  const title = locale === "ar" ? (event.titleAr || event.title) : event.title;
  const description = (locale === "ar" ? (event.descriptionAr || event.description) : event.description).slice(0, 160);
  return buildPageMetadata({
    locale,
    path: `/events/${id}`,
    titleTagline: { en: title, ar: title },
    description: { en: description, ar: description },
  });
}

export default async function EventDetailPage({ params }: Props) {
  const { id } = await params;
  if (!process.env.DATABASE_URL) notFound();
  const event = await prisma.event.findFirst({ where: { id, published: true, archivedAt: null } });
  if (!event) notFound();
  const now = new Date();
  const publicEvent = {
    id: event.id,
    date: event.startsAt.toISOString().slice(0, 10),
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    location: event.location,
    title: event.title,
    titleAr: event.titleAr || event.title,
    description: event.description,
    descriptionAr: event.descriptionAr || event.description,
    coverImage: event.coverImage,
    status: (event.startsAt >= now ? "Upcoming" : "Recent") as "Upcoming" | "Recent",
    statusAr: (event.startsAt >= now ? "قادم" : "حديث") as "قادم" | "حديث",
  };
  return <main id="main-content" className="inner-page"><EventDetail event={publicEvent} /></main>;
}
