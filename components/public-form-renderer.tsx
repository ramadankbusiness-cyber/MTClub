"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

type Field = { id: string; type: string; label: string; labelAr?: string|null; description?: string|null; descriptionAr?: string|null; required: boolean; options?: unknown };
type Form = { id: string; publicSlug: string; title: string; titleAr?: string|null; description?: string|null; descriptionAr?: string|null; accessMode: string; status: string; isOpen: boolean; openReason?: string|null; fields: Field[] };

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

  if (loading) return <div className="public-form-shell"><div className="public-form-card"><div className="public-form-body"><p style={{ color: "var(--muted)" }}>{t("loading")}</p></div></div></div>;
  if (authRequired) return (
    <div className="public-form-shell"><div className="public-form-card">
      <div className="public-form-hero"><p className="public-form-eyebrow">MT Club</p><h1>{t("formNotFound")}</h1><p>{t("loginRequiredForm")}</p></div>
      <div className="public-form-body"><a className="button button-primary" href={`/${locale}/login`}>{t("login")}</a></div>
    </div></div>
  );
  if (error && !form) return <div className="public-form-shell"><div className="public-form-card"><div className="public-form-body"><p className="public-form-error" role="alert">{error}</p></div></div></div>;
  if (!form) return null;
  if (submitted) return (
    <div className="public-form-shell" dir={isAr ? "rtl" : "ltr"}>
      <div className="public-form-card">
        <div className="public-form-success">
          <div className="public-form-success-icon" aria-hidden="true"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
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
          {form.fields.map((f) => {
            const label = (isAr && f.labelAr) ? f.labelAr : f.label;
            const description = (isAr && f.descriptionAr) ? f.descriptionAr : f.description;
            const v = answers[f.id];
            return (
              <div key={f.id} className="public-form-field">
                <label className="public-form-label" htmlFor={`field-${f.id}`}>
                  {label}{f.required ? <span className="req" aria-hidden="true"> *</span> : ""}
                </label>
                {description && <p className="public-form-help">{description}</p>}
                {f.type === "SHORT_ANSWER" && <input id={`field-${f.id}`} className="public-form-input" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} />}
                {f.type === "PARAGRAPH" && <textarea id={`field-${f.id}`} className="public-form-textarea" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} />}
                {f.type === "EMAIL" && <input id={`field-${f.id}`} className="public-form-input" type="email" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} />}
                {f.type === "PHONE" && <input id={`field-${f.id}`} className="public-form-input" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} />}
                {f.type === "NUMBER" && <input id={`field-${f.id}`} className="public-form-input" type="number" value={typeof v === "number" || typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value === "" ? "" : Number(e.target.value))} required={f.required} />}
                {f.type === "DATE" && <input id={`field-${f.id}`} className="public-form-input" type="date" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} />}
                {f.type === "TIME" && <input id={`field-${f.id}`} className="public-form-input" type="time" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required} />}
                {f.type === "DROPDOWN" && <select id={`field-${f.id}`} className="public-form-select" value={typeof v === "string" ? v : ""} onChange={(e) => setValue(f.id, e.target.value)} required={f.required}><option value="">{t("selectOption")}</option>{(Array.isArray(f.options)?f.options:[]).map((o: string) => <option key={o} value={o}>{o}</option>)}</select>}
                {f.type === "MULTIPLE_CHOICE" && <div className="public-form-choice-list" role="radiogroup" aria-labelledby={`field-${f.id}`}>{(Array.isArray(f.options)?f.options:[]).map((o: string) => <label key={o} className="public-form-choice"><input type="radio" name={f.id} value={o} checked={v === o} onChange={() => setValue(f.id, o)} required={f.required} /> <span>{o}</span></label>)}</div>}
                {f.type === "CHECKBOXES" && <div className="public-form-choice-list">{(Array.isArray(f.options)?f.options:[]).map((o: string) => { const arr = Array.isArray(v) ? v : []; return <label key={o} className="public-form-choice"><input type="checkbox" checked={arr.includes(o)} onChange={(e) => { const next = e.target.checked ? [...arr, o] : arr.filter((x: string) => x !== o); setValue(f.id, next); }} /> <span>{o}</span></label>; })}</div>}
                {f.type === "FILE_UPLOAD" && <div className="public-form-file"><input id={`field-${f.id}`} className="public-form-input" type="file" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadFile(f.id, file); }} />{uploading === f.id && <span className="public-form-file-meta">{t("uploading")}</span>}{typeof v === "object" && v && (v as {fileName?:string}).fileName && <span className="public-form-file-meta">{(v as {fileName?:string}).fileName}</span>}</div>}
              </div>
            );
          })}
          {error && <p className="public-form-error" role="alert">{error}</p>}
          <div className="public-form-footer">
            <button className="button button-primary" type="submit" disabled={submitting || !!uploading}>{submitting ? t("submitting") : t("submit")}</button>
            {uploading && <span className="public-form-file-meta">{t("uploading")}</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
