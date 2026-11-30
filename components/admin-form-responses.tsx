"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

type Field = { id: string; label: string; labelAr?: string | null; type: string; options?: unknown };
type Submission = { id: string; publicId: string; submittedAt: string; respondentName?: string | null; respondentEmail?: string | null; answers: { fieldId: string; value: unknown; fileName?: string | null; hasFile?: boolean }[] };

export function AdminFormResponses({ formId }: { formId: string }) {
  const t = useTranslations("site.admin.forms");
  const [fields, setFields] = useState<Field[]>([]);
  const [items, setItems] = useState<Submission[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"summary"|"individual">("summary");

  async function load() {
    setLoading(true);
    const res = await fetch(`/api/forms/${formId}/responses?take=100${q ? `&q=${encodeURIComponent(q)}` : ""}`, { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (res.ok) { setFields(data.fields || []); setItems(data.submissions || []); setTotal(data.total || 0); }
    setLoading(false);
  }

  useEffect(() => { void load(); }, [formId]);

  const summaries = useMemo(() => {
    return fields.filter((f) => ["MULTIPLE_CHOICE","DROPDOWN","CHECKBOXES"].includes(f.type)).map((f) => {
      const counts: Record<string, number> = {};
      const opts = Array.isArray(f.options) ? f.options as string[] : [];
      opts.forEach((o) => counts[o] = 0);
      for (const s of items) {
        const a = s.answers.find((x) => x.fieldId === f.id);
        const v = a?.value;
        if (Array.isArray(v)) v.forEach((x) => { const k = String(x); counts[k] = (counts[k] || 0) + 1; });
        else if (typeof v === "string" && v) counts[v] = (counts[v] || 0) + 1;
      }
      const max = Math.max(1, ...Object.values(counts));
      return { field: f, counts, max };
    });
  }, [fields, items]);

  return (
    <div className="forms-shell">
      <div className="forms-panel forms-panel--premium">
        <div className="forms-panel-head forms-panel-head--premium">
          <div className="forms-toolbar" style={{ flex: 1 }}>
            <div className="forms-segmented" role="tablist" aria-label={t("responsesTitle")}>
              <button className={`button ${tab === "summary" ? "button-primary" : "button-secondary"}`} type="button" role="tab" aria-selected={tab === "summary"} onClick={() => setTab("summary")}>{t("responseSummary")}</button>
              <button className={`button ${tab === "individual" ? "button-primary" : "button-secondary"}`} type="button" role="tab" aria-selected={tab === "individual"} onClick={() => setTab("individual")}>{t("individual")}</button>
            </div>
            <input className="input forms-toolbar-search" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="button button-secondary" type="button" onClick={() => void load()}>{t("search")}</button>
          </div>
          <div className="forms-toolbar">
            <a className="button button-secondary" href={`/api/forms/${formId}/responses/export?format=csv`}>{t("exportCsv")}</a>
            <a className="button button-secondary" href={`/api/forms/${formId}/responses/export?format=xlsx`}>{t("exportXlsx")}</a>
          </div>
        </div>
        <div className="forms-panel-body">
          <p style={{ marginTop: 0, color: "var(--muted)" }}>{t("totalResponses")}: <strong style={{ color: "var(--ink)" }}>{total}</strong></p>
          {loading ? <p style={{ color: "var(--muted)" }}>{t("loading")}</p> : tab === "summary" ? (
            summaries.length === 0 ? <div className="forms-empty"><h3>{t("noResponses")}</h3><p>{t("responseSummary")}</p></div> : (
              <div className="forms-response-summary">
                {summaries.map((s) => (
                  <div key={s.field.id} className="forms-summary-card">
                    <h3>{s.field.label}</h3>
                    <div className="forms-summary-bar">
                      {Object.entries(s.counts).map(([k,v]) => (
                        <div key={k} className="forms-summary-row">
                          <div className="forms-summary-row-head"><span>{k}</span><span>{v}</span></div>
                          <div className="forms-summary-track"><div className="forms-summary-fill" style={{ width: `${(v / s.max) * 100}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <>
              <div className="forms-table-wrap forms-response-table-desktop">
                <table className="forms-table">
                  <thead><tr><th>{t("submittedAt")}</th><th>{t("respondent")}</th>{fields.map((f) => <th key={f.id}>{f.label}</th>)}</tr></thead>
                  <tbody>
                    {items.length === 0 ? <tr><td colSpan={2 + fields.length}><div className="forms-empty"><h3>{t("noResponses")}</h3></div></td></tr> : items.map((s) => (
                      <tr key={s.id}>
                        <td>{new Date(s.submittedAt).toLocaleString()}</td>
                        <td>{s.respondentName || s.respondentEmail || t("anonymous")}</td>
                        {fields.map((f) => {
                          const a = s.answers.find((x) => x.fieldId === f.id);
                          const v = a?.value;
                          const text = Array.isArray(v) ? v.join(", ") : (v && typeof v === "object" ? (((v as {fileName?:string}).fileName) || "[file]") : (v ?? ""));
                          return <td key={f.id}>
                            <span>{String(text)}</span>
                            {a?.hasFile && <div style={{ marginTop: 6 }}><a className="button button-secondary" style={{ minHeight: 30, padding: "0 10px", fontSize: 12 }} href={`/api/forms/${formId}/responses/${s.id}/file?fieldId=${encodeURIComponent(f.id)}`} target="_blank" rel="noreferrer">{t("download")}</a></div>}
                          </td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="forms-response-cards">
                {items.length === 0 ? <div className="forms-empty"><h3>{t("noResponses")}</h3></div> : items.map((s) => (
                  <article key={s.id} className="forms-response-card">
                    <div className="forms-response-card-head">
                      <div>
                        <strong>{s.respondentName || s.respondentEmail || t("anonymous")}</strong>
                        <div className="forms-response-card-meta">{new Date(s.submittedAt).toLocaleString()}</div>
                      </div>
                    </div>
                    <dl className="forms-response-card-body">
                      {fields.map((f) => {
                        const a = s.answers.find((x) => x.fieldId === f.id);
                        const v = a?.value;
                        const text = Array.isArray(v) ? v.join(", ") : (v && typeof v === "object" ? (((v as {fileName?:string}).fileName) || "[file]") : (v ?? ""));
                        return (
                          <div key={f.id} className="forms-response-card-row">
                            <dt>{f.label}</dt>
                            <dd>
                              <span>{String(text || "—")}</span>
                              {a?.hasFile && <div style={{ marginTop: 6 }}><a className="button button-secondary" style={{ minHeight: 30, padding: "0 10px", fontSize: 12 }} href={`/api/forms/${formId}/responses/${s.id}/file?fieldId=${encodeURIComponent(f.id)}`} target="_blank" rel="noreferrer">{t("download")}</a></div>}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
