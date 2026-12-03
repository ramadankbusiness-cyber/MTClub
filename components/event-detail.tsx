"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { ArrowLeft, ArrowRight, CalendarDays, Clock3, MapPin } from "lucide-react";
import type { ClubEvent } from "@/data/events";
import { useSite } from "./site-provider";

function FallbackCover() {
  return (
    <div className="event-cover-fallback" aria-hidden="true">
      <div className="event-cover-fallback-glow" />
      <div className="event-cover-fallback-grid" />
      <div className="event-cover-fallback-mark">
        <span className="event-cover-fallback-kicker">MT Club</span>
        <CalendarDays size={36} strokeWidth={1.5} />
      </div>
    </div>
  );
}

function Cover({ event, alt }: { event: ClubEvent; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (event.coverImage && !failed) {
    return <img src={event.coverImage} alt={alt} loading="eager" decoding="async" className="event-detail-cover-image" onError={() => setFailed(true)} />;
  }
  return <FallbackCover />;
}

export function EventDetail({ event }: { event: ClubEvent }) {
  const { language, text } = useSite();
  const t = text.events as Record<string, string>;
  const isAr = language === "ar";
  const title = isAr ? event.titleAr : event.title;
  const description = isAr ? event.descriptionAr : event.description;
  const date = new Date(event.startsAt || `${event.date}T12:00:00`);
  const status = event.status === "Upcoming" ? text.events.upcoming : text.events.recent;
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const dateStr = date.toLocaleDateString(language, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const timeStr = event.startsAt ? date.toLocaleTimeString(language, { hour: "numeric", minute: "2-digit" }) : null;

  return (
    <section className="content-section page-intro event-detail-page">
      <div className="event-detail-back">
        <Link href="/events" className="button button-secondary event-detail-back-link">
          <BackIcon size={16} aria-hidden="true" />
          {t.backToEvents ?? (isAr ? "العودة للفعاليات" : "Back to events")}
        </Link>
      </div>

      <article className="event-detail">
        <div className="event-detail-cover">
          <Cover event={event} alt={title} />
          <div className="event-cover-overlay" />
          <div className="event-detail-cover-content">
            <span className={`event-status-pill ${event.status === "Upcoming" ? "is-upcoming" : "is-recent"}`}>
              <span className="status-dot" />
              {status}
            </span>
            <h1 className="event-detail-title">{title}</h1>
          </div>
        </div>

        <div className="event-detail-body">
          <div className="event-detail-main">
            <p className="event-detail-eyebrow">{t.aboutEvent ?? (isAr ? "عن الفعالية" : "About this event")}</p>
            <div className="event-detail-description">{description}</div>
          </div>
          <aside className="event-detail-aside" aria-label={t.eventDetails ?? "Event details"}>
            <div className="event-detail-info-card">
              <div className="event-detail-info-item">
                <div className="event-detail-info-icon"><CalendarDays size={18} aria-hidden="true" /></div>
                <div>
                  <p className="event-detail-info-label">{t.when ?? (isAr ? "الموعد" : "When")}</p>
                  <p className="event-detail-info-value">{dateStr}</p>
                  {timeStr ? <p className="event-detail-info-sub"><Clock3 size={13} aria-hidden="true" /> {timeStr}</p> : null}
                </div>
              </div>
              <div className="event-detail-info-item">
                <div className="event-detail-info-icon"><MapPin size={18} aria-hidden="true" /></div>
                <div>
                  <p className="event-detail-info-label">{t.where ?? (isAr ? "المكان" : "Where")}</p>
                  <p className="event-detail-info-value">{event.location || t.noLocation || (isAr ? "سيتم الإعلان عن المكان" : "Location to be announced")}</p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </article>
    </section>
  );
}
