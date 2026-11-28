"use client";

import React, { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "@/i18n/navigation";

type FormRow = {
  id: string; publicSlug: string; title: string; titleAr?: string | null; status: string; accessMode: string; updatedAt: string;
  description?: string | null;
  _count?: { submissions: number };
};

const TEMPLATES = ["event-registration","member-application","event-feedback","attendance-confirmation","committee-application"];

function statusClass(status: string) {
  if (status === "PUBLISHED") return "is-published";
  if (status === "CLOSED") return "is-closed";
  if (status === "ARCHIVED") return "is-archived";
  return "is-draft";
}

export function AdminFormManager({
  initialForms,
  locale,
  canCreate = true,
  canUpdate = true,
  canDelete = false,
}: {
  initialForms: FormRow[];
  locale: string;
  canCreate?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
}) {
  const t = useTranslations("site.admin.forms");
  const router = useRouter();
  const [forms, setForms] = useState<FormRow[]>(initialForms);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return forms;
    return forms.filter((f) => [f.title, f.titleAr, f.status, f.accessMode, f.description].filter(Boolean).join(" ").toLowerCase().includes(s));
  }, [forms, q]);

  const stats = useMemo(() => ({
    total: forms.length,
    published: forms.filter((f) => f.status === "PUBLISHED").length,
    draft: forms.filter((f) => f.status === "DRAFT").length,
    responses: forms.reduce((sum, f) => sum + (f._count?.submissions ?? 0), 0),
  }), [forms]);

  async function refresh() {
    const res = await fetch("/api/forms", { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (res.ok && Array.isArray(data?.forms)) setForms(data.forms);
  }

  async function createBlank() {
    setBusy("create");
    setMessage("");
    try {
      const res = await fetch("/api/forms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: locale === "ar" ? "نموذج بدون عنوان" : "Untitled form", accessMode: "MEMBERS_ONLY", duplicatePolicy: "ALLOW", fields: [] }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("saveError"));
      await refresh();
      router.push(`/admin/forms/${data.form.id}`);
    } catch (e: unknown) { setMessage(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  async function createFromTemplate(templateKey: string) {
    setBusy(`tpl:${templateKey}`);
    setMessage("");
    try {
      const res = await fetch("/api/forms/templates/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateKey }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("saveError"));
      await refresh();
      router.push(`/admin/forms/${data.form.id}`);
    } catch (e: unknown) { setMessage(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  async function duplicate(id: string) {
    if (!window.confirm(t("duplicateConfirm"))) return;
    setBusy(`dup:${id}`);
    try {
      const res = await fetch(`/api/forms/${id}/duplicate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("saveError"));
      await refresh();
    } catch (e: unknown) { setMessage(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  async function remove(id: string) {
    if (!window.confirm(t("deleteConfirm"))) return;
    setBusy(`del:${id}`);
    try {
      const res = await fetch(`/api/forms/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("saveError"));
      setForms((cur) => cur.filter((f) => f.id !== id));
    } catch (e: unknown) { setMessage(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  async function quickStatus(id: string, status: string) {
    setBusy(`status:${id}`);
    setMessage("");
    try {
      const getRes = await fetch(`/api/forms/${id}`, { cache: "no-store" });
      const getData = await getRes.json();
      if (!getRes.ok) throw new Error(getData.error || t("saveError"));
      const f = getData.form;
      const res = await fetch(`/api/forms/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: f.title, titleAr: f.titleAr, description: f.description, descriptionAr: f.descriptionAr,
          accessMode: f.accessMode, status, opensAt: f.opensAt, closesAt: f.closesAt, maxResponses: f.maxResponses, duplicatePolicy: f.duplicatePolicy,
          fields: (f.fields ?? []).map((x: Record<string, unknown>) => ({ id: x.id, type: x.type, label: x.label, labelAr: x.labelAr, description: x.description, descriptionAr: x.descriptionAr, required: x.required, order: x.order, options: x.options, validation: x.validation })),
          eventLinks: (f.eventLinks ?? []).map((l: { event: { id: string }; kind: string }) => ({ eventId: l.event.id, kind: l.kind })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("saveError"));
      await refresh();
    } catch (e: unknown) { setMessage(e instanceof Error ? e.message : t("saveError")); }
    finally { setBusy(null); }
  }

  function statusLabel(s: string) { return t(s as never) || s; }

  return (
    <div className="forms-shell">
      <div className="forms-kpi-row">
        <div className="forms-kpi"><div className="forms-kpi-label">{t("all")}</div><div className="forms-kpi-value">{stats.total}</div></div>
        <div className="forms-kpi"><div className="forms-kpi-label">{t("PUBLISHED")}</div><div className="forms-kpi-value">{stats.published}</div></div>
        <div className="forms-kpi"><div className="forms-kpi-label">{t("DRAFT")}</div><div className="forms-kpi-value">{stats.draft}</div></div>
        <div className="forms-kpi"><div className="forms-kpi-label">{t("responses")}</div><div className="forms-kpi-value">{stats.responses}</div></div>
      </div>

      <div className="forms-panel">
        <div className="forms-panel-head">
          <div className="forms-toolbar" style={{ flex: 1 }}>
            {canCreate && (
              <button className="button button-primary" type="button" onClick={createBlank} disabled={busy === "create"} data-testid="create-form-btn">
                {busy === "create" ? t("saving") : t("create")}
              </button>
            )}
            {canCreate && (
              <select className="input" aria-label={t("templates")} defaultValue="" onChange={(e) => { if (e.target.value) { void createFromTemplate(e.target.value); e.target.value = ""; } }} style={{ maxWidth: 240 }}>
                <option value="">{t("createFromTemplate")}</option>
                {TEMPLATES.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            )}
            <input className="input forms-toolbar-search" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>

        {message && <div style={{ padding: "0 20px" }}><p className="form-error" role="alert">{message}</p></div>}

        {filtered.length === 0 ? (
          <div className="forms-empty">
            <div className="forms-empty-icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h6"/></svg>
            </div>
            <h3>{t("noForms")}</h3>
            <p>{t("lead")}</p>
            {canCreate && (
              <button className="button button-primary" type="button" onClick={createBlank} disabled={busy === "create"} data-testid="create-form-empty-btn">
                {busy === "create" ? t("saving") : t("create")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="forms-table-wrap forms-list-desktop">
              <table className="forms-table">
                <thead><tr><th>{t("name")}</th><th>{t("status")}</th><th>{t("access")}</th><th>{t("responses")}</th><th>{t("updated")}</th><th style={{ textAlign: "end" }}>{t("actions")}</th></tr></thead>
                <tbody>
                  {filtered.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <div className="forms-table-title">
                          <Link href={`/admin/forms/${f.id}`}>{f.title}</Link>
                          {f.description ? <small>{f.description}</small> : <small>/{f.publicSlug}</small>}
                        </div>
                      </td>
                      <td><span className={`forms-status ${statusClass(f.status)}`}>{statusLabel(f.status)}</span></td>
                      <td><span className="forms-access">{statusLabel(f.accessMode)}</span></td>
                      <td><strong>{f._count?.submissions ?? 0}</strong></td>
                      <td>{new Date(f.updatedAt).toLocaleString()}</td>
                      <td>
                        <div className="forms-row-actions">
                          {canUpdate && <Link className="button button-secondary" href={`/admin/forms/${f.id}`}>{t("edit")}</Link>}
                          <Link className="button button-secondary" href={`/admin/forms/${f.id}/responses`}>{t("responses")}</Link>
                          <Link className="button button-secondary" href={`/forms/${f.publicSlug}`} target="_blank">{t("preview")}</Link>
                          {canCreate && <button className="button button-secondary" type="button" onClick={() => void duplicate(f.id)} disabled={busy===`dup:${f.id}`}>{t("duplicate")}</button>}
                          {canUpdate && f.status !== "PUBLISHED" && <button className="button button-secondary" type="button" onClick={() => void quickStatus(f.id, "PUBLISHED")} disabled={busy===`status:${f.id}`}>{t("publish")}</button>}
                          {canUpdate && f.status === "PUBLISHED" && <button className="button button-secondary" type="button" onClick={() => void quickStatus(f.id, "CLOSED")} disabled={busy===`status:${f.id}`}>{t("close")}</button>}
                          {canUpdate && f.status === "CLOSED" && <button className="button button-secondary" type="button" onClick={() => void quickStatus(f.id, "PUBLISHED")} disabled={busy===`status:${f.id}`}>{t("reopen")}</button>}
                          {canDelete && <button className="button button-secondary" type="button" onClick={() => void remove(f.id)} disabled={busy===`del:${f.id}`}>{t("delete")}</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="forms-list-cards">
              {filtered.map((f) => (
                <article key={f.id} className="forms-list-card">
                  <div className="forms-list-card-head">
                    <div className="forms-table-title">
                      <Link href={`/admin/forms/${f.id}`}>{f.title}</Link>
                      {f.description ? <small>{f.description}</small> : <small>/{f.publicSlug}</small>}
                    </div>
                    <span className={`forms-status ${statusClass(f.status)}`}>{statusLabel(f.status)}</span>
                  </div>
                  <div className="forms-list-card-meta">
                    <span className="forms-access">{statusLabel(f.accessMode)}</span>
                    <span><strong>{f._count?.submissions ?? 0}</strong> {t("responses")}</span>
                    <span>{new Date(f.updatedAt).toLocaleDateString()}</span>
                  </div>
                  <div className="forms-row-actions forms-list-card-actions">
                    {canUpdate && <Link className="button button-secondary" href={`/admin/forms/${f.id}`}>{t("edit")}</Link>}
                    <Link className="button button-secondary" href={`/admin/forms/${f.id}/responses`}>{t("responses")}</Link>
                    <Link className="button button-secondary" href={`/forms/${f.publicSlug}`} target="_blank">{t("preview")}</Link>
                    {canCreate && <button className="button button-secondary" type="button" onClick={() => void duplicate(f.id)} disabled={busy===`dup:${f.id}`}>{t("duplicate")}</button>}
                    {canUpdate && f.status !== "PUBLISHED" && <button className="button button-secondary" type="button" onClick={() => void quickStatus(f.id, "PUBLISHED")} disabled={busy===`status:${f.id}`}>{t("publish")}</button>}
                    {canUpdate && f.status === "PUBLISHED" && <button className="button button-secondary" type="button" onClick={() => void quickStatus(f.id, "CLOSED")} disabled={busy===`status:${f.id}`}>{t("close")}</button>}
                    {canUpdate && f.status === "CLOSED" && <button className="button button-secondary" type="button" onClick={() => void quickStatus(f.id, "PUBLISHED")} disabled={busy===`status:${f.id}`}>{t("reopen")}</button>}
                    {canDelete && <button className="button button-secondary" type="button" onClick={() => void remove(f.id)} disabled={busy===`del:${f.id}`}>{t("delete")}</button>}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
