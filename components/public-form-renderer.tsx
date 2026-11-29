"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

type Field = { id: string; type: string; label: string; labelAr?: string | null; description?: string | null; descriptionAr?: string | null; required: boolean; options?: unknown };
type Form = { id: string; publicSlug: string; title: string; titleAr?: string | null; description?: string | null; descriptionAr?: string | null; accessMode: string; status: string; isOpen: boolean; openReason?: string | null; fields: Field[] };

export function PublicFormRenderer({ slug, locale }: { slug: string; locale: string }) {
  const t = useTranslations("site.admin.forms");
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const res = await fetch(`/api/public/forms/${slug}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!alive) return;
      if (res.status === 401) { setAuthRequired(true); setLoading(false); return; }
      if (!res.ok) { setError(data?.error || t("formNotFound")); setLoading(false); return; }
      setForm(data.form); setLoading(false);
    })();
    return () => { alive = false; };
  }, [slug, t]);

  const isAr = locale === "ar";
  const title = useMemo(() => (isAr && form?.titleAr) ? form.titleAr : form?.title, [form, isAr]);
  const desc = useMemo(() => (isAr && form?.descriptionAr) ? form.descriptionAr : form?.description, [form, isAr]);

  function setValue(fieldId: string, value: unknown) { setAnswers((cur) => ({ ...cur, [fieldId]: value })); }

  async function uploadFile(fieldId: string, file: File) {
    setUploading(fieldId); setError("");
    try {
      const fd = new FormData(); fd.append("fieldId", fieldId); fd.append("file", file);
      const res = await fetch(`/api/public/forms/${slug}/upload`, { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || t("saveError"));
      setValue(fieldId, data.file);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : t("saveError")); }
    finally { setUploading(null); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSubmitting(true); setError("");
    try {
      const payload = { answers: form.fields.map((f) => ({ fieldId: f.id, value: answers[f.id] })), website: "" };
      const res = await fetch(`/api/public/forms/${slug}/submit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || t("saveError"));
      setSubmitted(true);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : t("saveError")); }
    finally { setSubmitting(false); }
  }

  if (loading) return (
    <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}><div className="public-form-card"><div className="public-form-body">
      <p className="public-form-loading" aria-live="polite">{t("loading")}</p>
    </div></div></div>
  );

  if (authRequired) return (
    <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}><div className="public-form-card">
      <div className="public-form-hero"><p className="public-form-eyebrow">MT Club</p><h1>{t("formNotFound")}</h1><p>{t("loginRequiredForm")}</p></div>
      <div className="public-form-body"><div className="public-form-footer"><a className="button button-primary public-form-submit" href={`/${locale}/login`}>{t("login")}</a></div></div>
    </div></div>
  );

  if (error && !form) return <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}><div className="public-form-card"><div className="public-form-body"><p className="public-form-error" role="alert">{error}</p></div></div></div>;
  if (!form) return null;

  if (submitted) return (
    <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}>
      <div className="public-form-card">
        <div className="public-form-success">
          <div className="public-form-success-icon" aria-hidden="true"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
          <p className="public-form-eyebrow">{t("publicFormEyebrow")}</p>
          <h2>{title}</h2>
          <p role="status">{t("submitSuccess")}</p>
        </div>
      </div>
    </div>
  );

  if (!form.isOpen) return (
    <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}>
      <div className="public-form-card">
        <div className="public-form-hero"><p className="public-form-eyebrow">MT Club</p><h1>{title}</h1><p>{t("closedMsg")}</p></div>
      </div>
    </div>
  );

  return (
    <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}>
      <form className="public-form-card" onSubmit={submit} noValidate={false}>
        <div className="public-form-hero">
          <p className="public-form-eyebrow">{t("publicFormEyebrow")}</p>
          <h1>{title}</h1>
          {desc && <p>{desc}</p>}
        </div>
        <div className="public-form-body">
          {form.fields.map((f, idx) => {
            const label = (isAr && f.labelAr) ? f.labelAr : f.label;
            const description = (isAr && f.descriptionAr) ? f.descriptionAr : f.description;
            const v = answers[f.id];
            const fieldId = `field-${f.id}`;
            const helpId = description ? `${fieldId}-help` : undefined;
            return (
              <div key={f.id} className="public-form-field">
                <div className="public-form-label-row">
                  <span className="public-form-qnum" aria-hidden="true">{String(idx + 1).padStart(2, "0")}</span>
                  <label className="public-form-label" htmlFor={fieldId}>
                    {label}
                    {f.required ? <span className="req" aria-hidden="true"> *</span> : <span className="public-form-optional">{isAr ? "اختياري" : "Optional"}</span>}
                  </label>
                </div>
                {description && <p className="public-form-help" id={helpId}>{description}</p>}
                {f.type === "SHORT_ANSWER" && <input id={fieldId} className="public-form-input" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId} autoComplete="off" />}
                {f.type === "PARAGRAPH" && <textarea id={fieldId} className="public-form-textarea" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId} />}
                {f.type === "EMAIL" && <input id={fieldId} className="public-form-input" type="email" inputMode="email" autoComplete="email" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId} />}
                {f.type === "PHONE" && <input id={fieldId} className="public-form-input" type="tel" inputMode="tel" autoComplete="tel" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId} />}
                {f.type === "NUMBER" && <input id={fieldId} className="public-form-input" type="number" inputMode="numeric" value={typeof v === "number" || typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value === "" ? "" : Number(e.target.value))} required={f.required} aria-describedby={helpId} />}
                {f.type === "DATE" && <input id={fieldId} className="public-form-input" type="date" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId} />}
                {f.type === "TIME" && <input id={fieldId} className="public-form-input" type="time" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId} />}
                {f.type === "DROPDOWN" && <select id={fieldId} className="public-form-select" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} aria-describedby={helpId}><option value="">{t("selectOption")}</option>{(Array.isArray(f.options) ? f.options : []).map((o: string) => <option key={o} value={o}>{o}</option>)}</select>}
                {f.type === "MULTIPLE_CHOICE" && <div className="public-form-choice-list" role="radiogroup" aria-labelledby={fieldId} aria-describedby={helpId}>{(Array.isArray(f.options) ? f.options : []).map((o: string) => <label key={o} className="public-form-choice"><input type="radio" name={f.id} value={o} checked={v === o} onChange={() => setValue(f.id, o)} required={f.required} /> <span>{o}</span></label>)}</div>}
                {f.type === "CHECKBOXES" && <div className="public-form-choice-list" role="group" aria-labelledby={fieldId} aria-describedby={helpId}>{(Array.isArray(f.options) ? f.options : []).map((o: string) => { const arr = Array.isArray(v) ? v : []; return <label key={o} className="public-form-choice"><input type="checkbox" checked={arr.includes(o)} onChange={(e) => { const next = e.target.checked ? [...arr, o] : arr.filter((x: string) => x !== o); setValue(f.id, next); }} /> <span>{o}</span></label>; })}</div>}
                {f.type === "FILE_UPLOAD" && <div className="public-form-file"><label className="public-form-file-control"><input id={fieldId} className="public-form-file-input" type="file" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadFile(f.id, file); }} aria-describedby={helpId} /><span className="public-form-file-btn">{t("uploadFile")}</span><span className="public-form-file-name">{typeof v === "object" && v && (v as { fileName?: string }).fileName ? (v as { fileName?: string }).fileName : (isAr ? "لم يتم اختيار ملف" : "No file selected")}</span></label>{uploading === f.id && <span className="public-form-file-meta" aria-live="polite">{t("uploading")}</span>}</div>}
              </div>
            );
          })}
          {error && <p className="public-form-error" role="alert">{error}</p>}
          <div className="public-form-footer">
            <button className="button button-primary public-form-submit" type="submit" disabled={submitting || !!uploading}>{submitting ? t("submitting") : t("submit")}</button>
            {uploading && <span className="public-form-file-meta" aria-live="polite">{t("uploading")}</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
