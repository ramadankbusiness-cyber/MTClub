"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import type { ClubEvent } from "@/data/events";
import { useSite } from "./site-provider";

function FallbackCover() {
  return (
    <div className="event-cover-fallback" aria-hidden="true">
      <div className="event-cover-fallback-glow" />
      <div className="event-cover-fallback-grid" />
      <div className="event-cover-fallback-mark">
        <span className="event-cover-fallback-kicker">MT Club</span>
        <CalendarDays size={28} strokeWidth={1.6} />
      </div>
    </div>
  );
}

function EventCover({ event, alt }: { event: ClubEvent; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (event.coverImage && !failed) {
    return <img src={event.coverImage} alt={alt} loading="lazy" decoding="async" className="event-cover-image" onError={() => setFailed(true)} />;
  }
  return <FallbackCover />;
}

export function EventCard({ event }: { event: ClubEvent }) {
  const { language, text } = useSite();
  const eventDate = new Date(event.startsAt || `${event.date}T12:00:00`);
  const day = new Intl.DateTimeFormat(language, { day: "2-digit" }).format(eventDate);
  const month = new Intl.DateTimeFormat(language, { month: "short" }).format(eventDate);
  const year = new Intl.DateTimeFormat(language, { year: "numeric" }).format(eventDate);
  const title = language === "ar" ? event.titleAr : event.title;
  const description = language === "ar" ? event.descriptionAr : event.description;
  const status = event.status === "Upcoming" ? text.events.upcoming : text.events.recent;
  const href = event.id ? `/events/${event.id}` : "/events";

  const content = (
    <>
      <div className="event-cover">
        <EventCover event={event} alt={title} />
        <div className="event-cover-overlay" />
        <div className="event-cover-topline">
          <span className={`event-status-pill ${event.status === "Upcoming" ? "is-upcoming" : "is-recent"}`}>
            <span className="status-dot" />
            {status}
          </span>
          <span className="event-date-chip">
            <span className="event-date-chip-day">{day}</span>
            <span className="event-date-chip-month">{month}</span>
            <span className="event-date-chip-year">{year}</span>
          </span>
        </div>
      </div>
      <div className="event-copy">
        <h2 className="event-title">{title}</h2>
        <p className="event-description">{description}</p>
        <div className="event-meta-row">
          {event.location ? (
            <span className="event-meta-item"><MapPin size={14} aria-hidden="true" /><span>{event.location}</span></span>
          ) : null}
          <span className="event-meta-item"><CalendarDays size={14} aria-hidden="true" /><span>{eventDate.toLocaleDateString(language, { dateStyle: "medium" })}</span></span>
        </div>
        <span className="event-card-cta">
          {(text.events as Record<string, string>).viewDetails ?? (language === "ar" ? "عرض التفاصيل" : "View details")}
          <ArrowUpRight size={15} aria-hidden="true" />
        </span>
      </div>
    </>
  );

  if (event.id) {
    return <article className="event-card"><Link href={href} className="event-card-link">{content}</Link></article>;
  }
  return <article className="event-card"><div className="event-card-link">{content}</div></article>;
}
