"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
import { useRouter } from "@/i18n/navigation";

type Field = {
  id?: string; type: string; label: string; labelAr?: string | null; description?: string | null; descriptionAr?: string | null;
  required: boolean; order: number; options?: string[] | null; validation?: Record<string, unknown> | null; isArchived?: boolean;
};
type EventLink = { eventId: string; kind: string; event?: { id: string; title: string; titleAr?: string | null } };
type FormData = {
  id: string; publicSlug: string; title: string; titleAr?: string | null; description?: string | null; descriptionAr?: string | null; bannerUrl?: string | null;
  accessMode: string; status: string; opensAt?: string | null; closesAt?: string | null; maxResponses?: number | null; duplicatePolicy: string;
  fields: Field[]; eventLinks: EventLink[];
};

const TYPES = ["SHORT_ANSWER","PARAGRAPH","MULTIPLE_CHOICE","CHECKBOXES","DROPDOWN","NUMBER","DATE","TIME","EMAIL","PHONE","FILE_UPLOAD"] as const;
const choiceTypes = new Set(["MULTIPLE_CHOICE","CHECKBOXES","DROPDOWN"]);
const TYPE_LABELS: Record<string, string> = {
  SHORT_ANSWER: "Short answer", PARAGRAPH: "Paragraph", MULTIPLE_CHOICE: "Multiple choice", CHECKBOXES: "Checkboxes",
  DROPDOWN: "Dropdown", NUMBER: "Number", DATE: "Date", TIME: "Time", EMAIL: "Email", PHONE: "Phone", FILE_UPLOAD: "File upload",
};

function emptyField(order: number): Field { return { type: "SHORT_ANSWER", label: "", labelAr: "", description: "", descriptionAr: "", required: false, order, options: [], isArchived: false }; }

export function AdminFormBuilder({ initialForm, events }: { initialForm: FormData; events: { id: string; title: string }[] }) {
  const t = useTranslations("site.admin.forms");
  const router = useRouter();
  const [form, setForm] = useState<FormData>({
    ...initialForm,
    bannerUrl: initialForm.bannerUrl ?? null,
    fields: (initialForm.fields || []).map((f, i) => ({ ...f, options: Array.isArray(f.options) ? f.options : [], order: i })),
    eventLinks: initialForm.eventLinks || [],
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [bannerBusy, setBannerBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDoc = (e: MouseEvent) => { if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [moreOpen]);

  function updateField(idx: number, patch: Partial<Field>) {
    setForm((cur) => { const fields = [...cur.fields]; fields[idx] = { ...fields[idx], ...patch }; return { ...cur, fields }; });
  }
  function addField() { setForm((cur) => ({ ...cur, fields: [...cur.fields, emptyField(cur.fields.length)] })); }
  function removeField(idx: number) { setForm((cur) => ({ ...cur, fields: cur.fields.filter((_, i) => i !== idx).map((f, i) => ({ ...f, order: i })) })); }
  function moveField(idx: number, dir: -1 | 1) {
    setForm((cur) => {
      const fields = [...cur.fields]; const j = idx + dir; if (j < 0 || j >= fields.length) return cur;
      [fields[idx], fields[j]] = [fields[j], fields[idx]];
      return { ...cur, fields: fields.map((f, i) => ({ ...f, order: i })) };
    });
  }
  function onDragStart(idx: number) { setDragIndex(idx); }
  function onDragOver(e: React.DragEvent<HTMLDivElement>) { e.preventDefault(); }
  function onDrop(idx: number) {
    setForm((cur) => {
      if (dragIndex === null || dragIndex === idx) return cur;
      const fields = [...cur.fields];
      const [moved] = fields.splice(dragIndex, 1);
      fields.splice(idx, 0, moved);
      return { ...cur, fields: fields.map((f, i) => ({ ...f, order: i })) };
    });
    setDragIndex(null);
  }

  async function uploadBanner(file: File) {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) { setError(t("bannerTypeError")); return; }
    if (file.size > 5 * 1024 * 1024) { setError(t("bannerSizeError")); return; }
    setBannerBusy(true); setMessage(""); setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/forms/${form.id}/banner`, { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || t("bannerError"));
      setForm((cur) => ({ ...cur, bannerUrl: data.bannerUrl ?? data.form?.bannerUrl ?? null }));
      setMessage(t("bannerUpdated"));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t("bannerError"));
    } finally {
      setBannerBusy(false);
    }
  }

  async function removeBanner() {
    setBannerBusy(true); setMessage(""); setError("");
    try {
      const res = await fetch(`/api/forms/${form.id}/banner`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || t("bannerError"));
      setForm((cur) => ({ ...cur, bannerUrl: data.form?.bannerUrl ?? null }));
      setMessage(t("bannerRemoved"));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t("bannerError"));
    } finally {
      setBannerBusy(false);
    }
  }

  async function save(status?: string) {
    setBusy(status || "save"); setMessage(""); setError("");
    try {
      const payload = {
        title: form.title, titleAr: form.titleAr || null, description: form.description || null, descriptionAr: form.descriptionAr || null, bannerUrl: form.bannerUrl || null,
        accessMode: form.accessMode, status: status || form.status,
        opensAt: form.opensAt || null, closesAt: form.closesAt || null, maxResponses: form.maxResponses || null, duplicatePolicy: form.duplicatePolicy,
        fields: form.fields.map((f, i) => ({ id: f.id, type: f.type, label: f.label, labelAr: f.labelAr || null, description: f.description || null, descriptionAr: f.descriptionAr || null, required: !!f.required, order: i, options: choiceTypes.has(f.type) ? (f.options || []).filter(Boolean) : undefined, validation: f.validation || undefined, isArchived: !!f.isArchived })),
        eventLinks: form.eventLinks.map((l) => ({ eventId: l.eventId, kind: l.kind || "GENERAL" })),
      };
      const res = await fetch(`/api/forms/${form.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("saveError"));
      setForm((cur) => ({ ...cur, ...data.form, fields: (data.form.fields as Field[]).map((f, i) => ({ ...f, options: Array.isArray(f.options) ? f.options : [], order: i })), eventLinks: (data.form.eventLinks as Array<{ event: { id: string; title: string; titleAr?: string | null }; kind: string }>).map((l) => ({ eventId: l.event.id, kind: l.kind, event: l.event })) }));
      setMessage(t("saved"));
    } catch (e: unknown) { setError(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  async function duplicate() {
    setBusy("duplicate"); setError(""); setMessage("");
    try {
      const res = await fetch(`/api/forms/${form.id}/duplicate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("saveError"));
      router.push(`/admin/forms/${data.form.id}`);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return `/forms/${form.publicSlug}`;
    return `${window.location.origin}/forms/${form.publicSlug}`;
  }, [form.publicSlug]);

  const statusClass = form.status === "PUBLISHED" ? "is-published" : form.status === "CLOSED" ? "is-closed" : form.status === "ARCHIVED" ? "is-archived" : "is-draft";

  return (
    <div className="form-builder">
      <div className="form-builder-topbar">
        <div className="form-builder-topbar-left">
          <span className={`forms-status ${statusClass}`}>{t(form.status as never) || form.status}</span>
          <span className={`form-builder-status ${error ? "is-error" : message ? "is-saved" : ""}`} role={error ? "alert" : "status"}>
            {busy ? t("saving") : error || message || ""}
          </span>
        </div>
        <div className="form-builder-topbar-right">
          <button className="button button-secondary" type="button" onClick={() => setPreview((p) => !p)}>{preview ? t("exitPreview") : t("previewMode")}</button>
          <button className="button button-primary" type="button" onClick={() => void save()} disabled={!!busy}>{busy === "save" ? t("saving") : t("saveDraft")}</button>
          <div className="form-builder-actions-desktop">
            <a className="button button-secondary" href={`/admin/forms/${form.id}/responses`}>{t("responsesTitle")}</a>
            <button className="button button-secondary" type="button" onClick={() => void duplicate()} disabled={!!busy}>{t("duplicate")}</button>
            <button className="button button-secondary" type="button" onClick={() => void save("CLOSED")} disabled={!!busy}>{t("close")}</button>
            <button className="button button-secondary" type="button" onClick={() => void save("PUBLISHED")} disabled={!!busy}>{t("publish")}</button>
          </div>
          <div className="form-builder-more" ref={moreRef}>
            <button className="button button-secondary form-builder-more-btn" type="button" aria-expanded={moreOpen} aria-haspopup="menu" onClick={() => setMoreOpen((v) => !v)}>⋯</button>
            {moreOpen && (
              <div className="form-builder-more-menu" role="menu">
                <a role="menuitem" className="form-builder-more-item" href={`/admin/forms/${form.id}/responses`} onClick={() => setMoreOpen(false)}>{t("responsesTitle")}</a>
                <button role="menuitem" type="button" className="form-builder-more-item" onClick={() => { setMoreOpen(false); void duplicate(); }} disabled={!!busy}>{t("duplicate")}</button>
                <button role="menuitem" type="button" className="form-builder-more-item" onClick={() => { setMoreOpen(false); void save("CLOSED"); }} disabled={!!busy}>{t("close")}</button>
                <button role="menuitem" type="button" className="form-builder-more-item" onClick={() => { setMoreOpen(false); void save("PUBLISHED"); }} disabled={!!busy}>{t("publish")}</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {!preview ? (
        <div className="form-builder-grid">
          <div className="form-builder-main">
            <section className="form-card">
              <div className="form-card-head"><h2>{t("banner")}</h2></div>
              <div className="form-card-body">
                <div className="form-banner-editor">
                  <div className={`form-banner-preview${form.bannerUrl ? " has-image" : ""}`}>
                    {form.bannerUrl ? (
                      <img src={form.bannerUrl} alt="" onError={(e) => { (e.currentTarget.parentElement as HTMLElement | null)?.remove(); }} />
                    ) : (
                      <div className="form-banner-preview-empty" aria-hidden="true">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                        <span>{t("bannerHint")}</span>
                      </div>
                    )}
                  </div>
                  <div className="form-banner-actions">
                    <label className={`button button-secondary${bannerBusy ? " is-disabled" : ""}`}>
                      {bannerBusy ? t("bannerUploading") : (form.bannerUrl ? t("changeBanner") : t("uploadBanner"))}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={bannerBusy}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void uploadBanner(file);
                        }}
                      />
                    </label>
                    {form.bannerUrl && (
                      <button className="button button-secondary" type="button" onClick={() => void removeBanner()} disabled={bannerBusy}>{t("removeBanner")}</button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className="form-card">
              <div className="form-card-head"><h2>{t("settings")}</h2></div>
              <div className="form-card-body">
                <div className="form-field-grid">
                  <label className="form-label">{t("formTitle")}<input className="form-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
                  <label className="form-label">{t("formTitleAr")}<input className="form-input" dir="rtl" value={form.titleAr || ""} onChange={(e) => setForm({ ...form, titleAr: e.target.value })} /></label>
                  <label className="form-label full">{t("description")}<textarea className="form-textarea" value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                  <label className="form-label full">{t("descriptionAr")}<textarea className="form-textarea" dir="rtl" value={form.descriptionAr || ""} onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })} /></label>
                </div>
              </div>
            </section>

            <section className="form-card">
              <div className="form-card-head"><h2>{t("questions")}</h2><span style={{ color: "var(--muted)", fontSize: 13 }}>{form.fields.length}</span></div>
              <div className="form-card-body">
                {form.fields.length === 0 ? (
                  <div className="form-builder-empty">
                    <strong>{t("addQuestion")}</strong>
                    <span>{t("builderEmptyHint")}</span>
                  </div>
                ) : form.fields.map((field, idx) => (
                  <div key={field.id || idx} className={`form-question-card ${dragIndex === idx ? "is-dragging" : ""} ${field.isArchived ? "is-archived" : ""}`} draggable onDragStart={() => onDragStart(idx)} onDragOver={onDragOver} onDrop={() => onDrop(idx)}>
                    <div className="form-question-head">
                      <span className="form-question-drag" aria-hidden="true" title="Drag">⋮⋮</span>
                      <span className="form-question-num">#{idx + 1}</span>
                      <strong style={{ fontSize: 14 }}>{field.label || t("question")}</strong>
                      <span className="form-question-type">{TYPE_LABELS[field.type] || field.type}</span>
                      {field.required && <span className="forms-required-badge">{t("required")}</span>}
                    </div>
                    <div className="form-question-body">
                      <div className="form-field-grid">
                        <label className="form-label">{t("question")}<input className="form-input" value={field.label} onChange={(e) => updateField(idx, { label: e.target.value })} /></label>
                        <label className="form-label">{t("questionAr")}<input className="form-input" dir="rtl" value={field.labelAr || ""} onChange={(e) => updateField(idx, { labelAr: e.target.value })} /></label>
                        <label className="form-label">{t("type")}
                          <select className="form-select" value={field.type} onChange={(e) => { const type = e.target.value; updateField(idx, { type, options: choiceTypes.has(type) ? (field.options?.length ? field.options : ["Option 1"]) : [] }); }}>
                            {TYPES.map((tp) => <option key={tp} value={tp}>{TYPE_LABELS[tp] || tp}</option>)}
                          </select>
                        </label>
                        <label className="form-toggle" style={{ alignSelf: "end", minHeight: 44 }}><input type="checkbox" checked={!!field.required} onChange={(e) => updateField(idx, { required: e.target.checked })} /> {t("required")}</label>
                        <label className="form-label full">{t("description")}<input className="form-input" value={field.description || ""} onChange={(e) => updateField(idx, { description: e.target.value })} /></label>
                      </div>
                      {choiceTypes.has(field.type) && (
                        <div className="form-options">
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{t("options")}</div>
                          {(field.options || []).map((opt, oi) => (
                            <div key={oi} className="form-option-row">
                              <input className="form-input" value={opt} onChange={(e) => { const next=[...(field.options||[])]; next[oi]=e.target.value; updateField(idx, { options: next }); }} />
                              <button className="form-option-remove" type="button" aria-label={t("remove")} onClick={() => updateField(idx, { options: (field.options || []).filter((_, i) => i !== oi) })}>×</button>
                            </div>
                          ))}
                          <div><button className="button button-secondary" type="button" onClick={() => updateField(idx, { options: [...(field.options || []), `Option ${(field.options?.length || 0) + 1}`] })}>{t("addOption")}</button></div>
                        </div>
                      )}
                      {field.isArchived && <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{t("archivedFieldHint")}</p>}
                    </div>
                    <div className="form-question-actions">
                      <div className="form-question-actions-group">
                        <button className="button button-secondary" type="button" onClick={() => moveField(idx, -1)} aria-label={t("moveUp")}>↑</button>
                        <button className="button button-secondary" type="button" onClick={() => moveField(idx, 1)} aria-label={t("moveDown")}>↓</button>
                      </div>
                      <div className="form-question-actions-group">
                        <button className="button button-secondary" type="button" onClick={() => updateField(idx, { isArchived: !field.isArchived, required: field.isArchived ? field.required : false })}>{field.isArchived ? t("restore") : t("archiveField")}</button>
                        <button className="button button-secondary" type="button" onClick={() => { if (field.id) { window.alert(t("archiveInstead")); return; } removeField(idx); }}>{t("remove")}</button>
                      </div>
                    </div>
                  </div>
                ))}
                <button className="form-add-question" type="button" onClick={addField}>+ {t("addQuestion")}</button>
              </div>
            </section>
          </div>

          <aside className="form-builder-side">
            <section className="form-card">
              <div className="form-card-head"><h3>{t("settings")}</h3></div>
              <div className="form-card-body">
                <label className="form-label">{t("access")}<select className="form-select" value={form.accessMode} onChange={(e) => setForm({ ...form, accessMode: e.target.value })}><option value="MEMBERS_ONLY">{t("MEMBERS_ONLY")}</option><option value="AUTHENTICATED_USERS">{t("AUTHENTICATED_USERS")}</option><option value="PUBLIC">{t("PUBLIC")}</option></select></label>
                <label className="form-label">{t("duplicatePolicy")}<select className="form-select" value={form.duplicatePolicy} onChange={(e) => setForm({ ...form, duplicatePolicy: e.target.value })}><option value="ALLOW">{t("allowDuplicates")}</option><option value="ONE_PER_USER">{t("onePerUser")}</option><option value="ONE_PER_EMAIL">{t("onePerEmail")}</option><option value="ONE_PER_IP">{t("onePerIp")}</option></select></label>
                <label className="form-label">{t("status")}<select className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="DRAFT">{t("DRAFT")}</option><option value="PUBLISHED">{t("PUBLISHED")}</option><option value="CLOSED">{t("CLOSED")}</option><option value="ARCHIVED">{t("ARCHIVED")}</option></select></label>
                <label className="form-label">{t("openAt")}<input className="form-input" type="datetime-local" value={form.opensAt ? form.opensAt.slice(0,16) : ""} onChange={(e) => setForm({ ...form, opensAt: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
                <label className="form-label">{t("closeAt")}<input className="form-input" type="datetime-local" value={form.closesAt ? form.closesAt.slice(0,16) : ""} onChange={(e) => setForm({ ...form, closesAt: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
                <label className="form-label">{t("maxResponses")}<input className="form-input" type="number" min={1} value={form.maxResponses ?? ""} onChange={(e) => setForm({ ...form, maxResponses: e.target.value ? Number(e.target.value) : null })} /></label>
              </div>
            </section>

            <section className="form-card">
              <div className="form-card-head"><h3>{t("publicLink")}</h3></div>
              <div className="form-card-body">
                <a href={shareUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13, wordBreak: "break-all", color: "var(--accent-strong)" }}>{shareUrl}</a>
                {form.status === "PUBLISHED" && form.accessMode === "PUBLIC" && (
                  <div style={{ padding: 12, background: "#fff", borderRadius: 12, width: "fit-content" }}><QRCodeSVG value={shareUrl} size={132} includeMargin /></div>
                )}
              </div>
            </section>

            <section className="form-card">
              <div className="form-card-head"><h3>{t("eventLinks")}</h3></div>
              <div className="form-card-body">
                {form.eventLinks.map((l, idx) => (
                  <div key={`${l.eventId}-${idx}`} style={{ display: "grid", gap: 8 }}>
                    <select className="form-select" value={l.eventId} onChange={(e) => { const next=[...form.eventLinks]; next[idx]={...next[idx], eventId: e.target.value}; setForm({...form, eventLinks: next}); }}>
                      <option value="">{t("selectEvent")}</option>
                      {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                    </select>
                    <div style={{ display: "flex", gap: 8 }}>
                      <select className="form-select" value={l.kind} onChange={(e) => { const next=[...form.eventLinks]; next[idx]={...next[idx], kind: e.target.value}; setForm({...form, eventLinks: next}); }}>
                        <option value="REGISTRATION">{t("REGISTRATION")}</option><option value="FEEDBACK">{t("FEEDBACK")}</option><option value="GENERAL">{t("GENERAL")}</option>
                      </select>
                      <button className="button button-secondary" type="button" onClick={() => setForm({ ...form, eventLinks: form.eventLinks.filter((_, i) => i !== idx) })}>{t("remove")}</button>
                    </div>
                  </div>
                ))}
                <button className="button button-secondary" type="button" onClick={() => setForm({ ...form, eventLinks: [...form.eventLinks, { eventId: events[0]?.id || "", kind: "GENERAL" }] })}>{t("addEvent")}</button>
              </div>
            </section>
          </aside>
        </div>
      ) : (
        <section className="form-card">
          <div className="form-card-head"><h2>{t("previewMode")}</h2></div>
          <div className="form-card-body">
            <div className="public-form-card" style={{ boxShadow: "none" }}>
              {form.bannerUrl ? <div className="public-form-banner"><img src={form.bannerUrl} alt="" onError={(e) => { (e.currentTarget.parentElement as HTMLElement | null)?.remove(); }} /></div> : null}
              <div className="public-form-hero">
                <p className="public-form-eyebrow">{t("previewEyebrow")}</p>
                <h1 style={{ margin: 0 }}>{form.title || t("formTitle")}</h1>
                {form.description && <p>{form.description}</p>}
              </div>
              <div className="public-form-body">
                {form.fields.filter((f) => !f.isArchived).map((f, i) => (
                  <div key={f.id || i} className="public-form-field">
                    <label className="public-form-label">{f.label || t("question")}{f.required ? <span className="req"> *</span> : ""}</label>
                    {f.description && <p className="public-form-help">{f.description}</p>}
                    {f.type === "SHORT_ANSWER" && <input className="public-form-input" disabled />}
                    {f.type === "PARAGRAPH" && <textarea className="public-form-textarea" disabled />}
                    {f.type === "EMAIL" && <input className="public-form-input" type="email" disabled />}
                    {f.type === "PHONE" && <input className="public-form-input" disabled />}
                    {f.type === "NUMBER" && <input className="public-form-input" type="number" disabled />}
                    {f.type === "DATE" && <input className="public-form-input" type="date" disabled />}
                    {f.type === "TIME" && <input className="public-form-input" type="time" disabled />}
                    {f.type === "FILE_UPLOAD" && <input className="public-form-input" type="file" disabled />}
                    {(f.type === "MULTIPLE_CHOICE" || f.type === "CHECKBOXES") && <div className="public-form-choice-list">{(f.options || []).map((o, oi) => <label key={oi} className="public-form-choice"><input type={f.type === "CHECKBOXES" ? "checkbox" : "radio"} disabled /> <span>{o}</span></label>)}</div>}
                    {f.type === "DROPDOWN" && <select className="public-form-select" disabled><option>{t("selectOption")}</option>{(f.options||[]).map((o, oi)=><option key={oi}>{o}</option>)}</select>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
