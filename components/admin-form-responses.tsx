"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

type Field = { id: string; label: string; labelAr?: string | null; type: string; options?: unknown; required?: boolean };
type Answer = { fieldId: string; value: unknown; fileName?: string | null; hasFile?: boolean; fileSize?: number | null; fileMime?: string | null };
type Submission = { id: string; publicId: string; submittedAt: string; respondentName?: string | null; respondentEmail?: string | null; answers: Answer[] };

type Props = {
  formId: string;
  formTitle: string;
  formTitleAr?: string | null;
  formStatus: string;
  totalResponses: number;
  lastResponseAt: string | null;
  locale: string;
};

function asText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  if (typeof value === "object") {
    const v = value as { fileName?: string };
    return v.fileName ? String(v.fileName) : JSON.stringify(value);
  }
  return String(value);
}

/* answer values helper reserved for future analytics */

function isFileAnswer(a?: Answer) { return !!a?.hasFile || (a?.value && typeof a.value === "object" && (a.value as { hasFile?: boolean }).hasFile); }

function Bar({ label, value, max, color = "var(--a)" }: { label: string; value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="fr-bar-row">
      <div className="fr-bar-head"><span className="fr-bar-label">{label}</span><span className="fr-bar-value">{value}</span></div>
      <div className="fr-bar-track" aria-hidden="true"><div className="fr-bar-fill" style={{ width: `${pct}%`, background: color }} /></div>
    </div>
  );
}

function Donut({ entries }: { entries: { label: string; value: number; color: string }[] }) {
  const total = entries.reduce((s, e) => s + e.value, 0);
  let acc = 0;
  const stops = entries.map((e) => {
    const start = (acc / Math.max(1, total)) * 360;
    acc += e.value;
    const end = (acc / Math.max(1, total)) * 360;
    return `${e.color} ${start}deg ${end}deg`;
  }).join(", ");
  return (
    <div className="fr-donut-wrap">
      <div className="fr-donut" style={{ background: total ? `conic-gradient(${stops})` : "conic-gradient(var(--line) 0deg 360deg)" }}>
        <div className="fr-donut-center"><strong>{total}</strong></div>
      </div>
      <div className="fr-donut-legend">
        {entries.map((e) => (
          <div key={e.label} className="fr-legend-item"><span className="fr-legend-dot" style={{ background: e.color }} /><span className="fr-legend-label">{e.label}</span><span className="fr-legend-val">{e.value}</span></div>
        ))}
      </div>
    </div>
  );
}

const CHART_COLORS = ["#06B6D4", "#22D3EE", "#0891B2", "#67E8F9", "#155E75", "#0E7490", "#A5F3FC", "#164E63"];

export function AdminFormResponses({ formId, formTitle, formTitleAr, formStatus, totalResponses, lastResponseAt, locale }: Props) {
  const t = useTranslations("site.admin.forms");
  const intlLocale = useLocale();
  const [fields, setFields] = useState<Field[]>([]);
  const [items, setItems] = useState<Submission[]>([]);
  const [total, setTotal] = useState(totalResponses);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"responses" | "summary" | "individual" | "settings">("summary");
  const [selected, setSelected] = useState(0);
  const [status, setStatus] = useState(formStatus);
  const [saving, setSaving] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState("");
  const [analytics, setAnalytics] = useState<{ total: number; lastResponseAt: string | null; timeline: { day: string; count: number }[]; perField: Record<string, { type: string; counts?: { value: string; count: number }[]; fileCount?: number; totalSize?: number; answeredCount?: number }> } | null>(null);
  const [settings, setSettings] = useState({
    collectEmail: false,
    requireAuth: false,
    limitOneResponse: false,
    allowAnotherResponse: true,
    showProgressBar: false,
    shuffleQuestions: false,
    confirmationMessage: "",
    confirmationMessageAr: "",
    showResponseSummary: false,
    maxFileSizeMb: 10,
    maxTotalUploadMb: 25,
  });

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/forms/${formId}/responses?take=200${q ? `&q=${encodeURIComponent(q)}` : ""}`, { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (res.ok) {
      setFields(data.fields || []);
      setItems(data.submissions || []);
      setTotal(data.total ?? totalResponses);
      if (data.form?.status) setStatus(data.form.status);
      if (data.form?.settings && typeof data.form.settings === "object") {
        setSettings((prev) => ({ ...prev, ...data.form.settings }));
      }
    }
    setLoading(false);
  }, [formId, q, totalResponses]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetch(`/api/forms/${formId}/analytics`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (alive && res.ok) { setAnalytics(data); if (typeof data.total === "number") setTotal(data.total); }
    })();
    return () => { alive = false; };
  }, [formId]);
  useEffect(() => { setSelected(0); }, [items.length, tab]);

  const title = intlLocale === "ar" && formTitleAr ? formTitleAr : formTitle;
  const statusClass = status === "PUBLISHED" ? "is-published" : status === "CLOSED" ? "is-closed" : status === "ARCHIVED" ? "is-archived" : "is-draft";
  const statusLabel = status === "PUBLISHED" ? t("published") : status === "CLOSED" ? t("closed") : status === "ARCHIVED" ? t("archived") : t("draft");

  const summaries = useMemo(() => {
    return fields.map((f) => {
      const counts: Record<string, number> = {};
      const opts = Array.isArray(f.options) ? f.options as string[] : [];
      opts.forEach((o) => { counts[o] = 0; });
      let answered = 0;
      let fileCount = 0;
      let totalFileSize = 0;
      const textSamples: string[] = [];
      const af = analytics?.perField?.[f.id];
      if (af && ["MULTIPLE_CHOICE", "DROPDOWN", "CHECKBOXES"].includes(f.type) && af.counts) {
        for (const c of af.counts) counts[c.value] = (counts[c.value] || 0) + c.count;
        answered = af.counts.reduce((s, c) => s + c.count, 0);
      } else if (af && f.type === "FILE_UPLOAD") {
        fileCount = af.fileCount ?? 0; totalFileSize = af.totalSize ?? 0; answered = fileCount;
      } else if (af && typeof af.answeredCount === "number") {
        answered = af.answeredCount;
      }
      for (const s of items) {
        const a = s.answers.find((x) => x.fieldId === f.id);
        const v = a?.value;
        const has = v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
        if (!af) {
          if (has) answered += 1;
          if (isFileAnswer(a)) { fileCount += 1; totalFileSize += Number(a?.fileSize || 0); }
          if (["MULTIPLE_CHOICE", "DROPDOWN"].includes(f.type) && typeof v === "string" && v) counts[v] = (counts[v] || 0) + 1;
          if (f.type === "CHECKBOXES" && Array.isArray(v)) v.forEach((x) => { const k = String(x); counts[k] = (counts[k] || 0) + 1; });
        }
        if (["SHORT_ANSWER", "PARAGRAPH", "EMAIL", "PHONE", "NUMBER", "DATE", "TIME"].includes(f.type) && has && textSamples.length < 5) textSamples.push(asText(v));
      }
      const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      return { field: f, counts, entries, max: Math.max(1, ...Object.values(counts), 1), answered, fileCount, totalFileSize, textSamples };
    });
  }, [fields, items, analytics?.perField]);

  const timeline = useMemo(() => {
    const source = analytics?.timeline?.length ? analytics.timeline.map((r) => [r.day, r.count] as [string, number]) : (() => {
      const byDay = new Map<string, number>();
      for (const s of items) { const d = new Date(s.submittedAt); if (!Number.isNaN(d.getTime())) { const k = d.toISOString().slice(0,10); byDay.set(k, (byDay.get(k)||0)+1); } }
      return Array.from(byDay.entries());
    })();
    return source.sort((a,b) => a[0].localeCompare(b[0])).slice(-14);
  }, [analytics?.timeline, items]);
  const timelineMax = Math.max(1, ...timeline.map(([, v]) => v));

  async function saveSettings() {
    setSaving(true); setSettingsMsg("");
    try {
      const res = await fetch(`/api/forms/${formId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || t("saveError"));
      setSettingsMsg(t("saved"));
    } catch (e: unknown) {
      setSettingsMsg(e instanceof Error ? e.message : t("saveError"));
    } finally { setSaving(false); }
  }

  const current = items[selected];

  return (
    <div className="fr-shell">
      <div className="fr-header">
        <div className="fr-header-main">
          <a className="fr-back" href={`/${locale}/admin/forms/${formId}`}>
            <span className="fr-back-icon" aria-hidden="true">←</span> {t("edit")}
          </a>
          <div className="fr-title-row">
            <h1 className="fr-title">{title}</h1>
            <span className={`forms-status ${statusClass}`}>{statusLabel}</span>
          </div>
          <p className="fr-subtitle">{t("responsesTitle")}</p>
        </div>
        <div className="fr-header-actions">
          <a className="button button-secondary fr-export-btn" href={`/api/forms/${formId}/responses/export?format=csv&locale=${locale}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            {t("exportCsv")}
          </a>
          <a className="button button-secondary fr-export-btn" href={`/api/forms/${formId}/responses/export?format=xlsx&locale=${locale}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            {t("exportXlsx")}
          </a>
        </div>
      </div>

      <div className="fr-overview">
        <div className="fr-overview-card">
          <span className="fr-overview-label">{t("totalResponses")}</span>
          <strong className="fr-overview-value">{total}</strong>
        </div>
        <div className="fr-overview-card">
          <span className="fr-overview-label">{t("lastResponse")}</span>
          <strong className="fr-overview-value fr-overview-value-sm">{lastResponseAt ? new Date(lastResponseAt).toLocaleString(intlLocale) : t("noResponsesYet")}</strong>
        </div>
      </div>

      <div className="fr-tabs" role="tablist" aria-label={t("responsesTitle")}>
        {([
          ["summary", t("responseSummary")],
          ["responses", t("responsesTab")],
          ["individual", t("individual")],
          ["settings", t("settingsTab")],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`fr-tab ${tab === key ? "is-active" : ""}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === "summary" && (
        <div className="fr-content">
          <div className="fr-kpis">
            <div className="fr-kpi"><span className="fr-kpi-label">{t("totalResponses")}</span><strong className="fr-kpi-value">{total}</strong></div>
            <div className="fr-kpi"><span className="fr-kpi-label">{t("questions")}</span><strong className="fr-kpi-value">{fields.length}</strong></div>
            <div className="fr-kpi"><span className="fr-kpi-label">{t("lastResponse")}</span><strong className="fr-kpi-value fr-kpi-value-sm">{lastResponseAt ? new Date(lastResponseAt).toLocaleDateString(intlLocale) : "—"}</strong></div>
            <div className="fr-kpi"><span className="fr-kpi-label">{t("completionRate")}</span><strong className="fr-kpi-value">{fields.length ? Math.round((items.reduce((acc, s) => acc + fields.filter(f => s.answers.some(a => a.fieldId===f.id && asText(a.value))).length, 0) / Math.max(1, items.length * fields.length)) * 100) : 0}%</strong></div>
          </div>

          <div className="fr-card">
            <div className="fr-card-head"><h3>{t("responsesOverTime")}</h3></div>
            <div className="fr-card-body">
              {timeline.length === 0 ? <p className="fr-muted">{t("noResponsesYet")}</p> : (
                <div className="fr-timeline" role="img" aria-label={t("responsesOverTime")}>
                  {timeline.map(([day, count]) => (
                    <div key={day} className="fr-timeline-col">
                      <div className="fr-timeline-bar-wrap"><div className="fr-timeline-bar" style={{ height: `${(count / timelineMax) * 100}%` }} title={`${day}: ${count}`} /></div>
                      <span className="fr-timeline-label">{day.slice(5)}</span>
                      <span className="fr-timeline-count">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {loading ? <p className="fr-muted">{t("loading")}</p> : summaries.length === 0 ? <div className="fr-card"><div className="fr-card-body fr-muted">{t("noResponsesYet")}</div></div> : summaries.map((s) => (
            <div key={s.field.id} className="fr-card">
              <div className="fr-card-head"><h3>{s.field.label || s.field.labelAr || t("question")}</h3><span className="fr-muted">{s.answered} {t("answers")}</span></div>
              <div className="fr-card-body">
                {["MULTIPLE_CHOICE", "DROPDOWN", "CHECKBOXES"].includes(s.field.type) ? (
                  <div className="fr-chart-grid">
                    <div>{s.entries.map(([k, v], i) => <Bar key={k} label={k} value={v} max={s.max} color={CHART_COLORS[i % CHART_COLORS.length]} />)}</div>
                    <Donut entries={s.entries.map(([k, v], i) => ({ label: k, value: v, color: CHART_COLORS[i % CHART_COLORS.length] }))} />
                  </div>
                ) : s.field.type === "FILE_UPLOAD" ? (
                  <div className="fr-file-stats">
                    <div className="fr-kpi"><span className="fr-kpi-label">{t("filesUploaded")}</span><strong className="fr-kpi-value">{s.fileCount}</strong></div>
                    <div className="fr-kpi"><span className="fr-kpi-label">{t("totalUploadSize")}</span><strong className="fr-kpi-value fr-kpi-value-sm">{(s.totalFileSize / (1024*1024)).toFixed(2)} MB</strong></div>
                  </div>
                ) : (
                  s.textSamples.length === 0 ? <p className="fr-muted">{t("noAnswersYet")}</p> : <ul className="fr-text-list">{s.textSamples.map((x, i) => <li key={i}>{x}</li>)}</ul>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "responses" && (
        <div className="fr-content">
          <div className="fr-card">
            <div className="fr-card-head fr-card-head-row">
              <h3>{t("responsesTab")} ({total})</h3>
              <div className="fr-inline-tools">
                <input className="input" placeholder={t("searchResponses")} value={q} onChange={(e) => setQ(e.target.value)} />
                <button className="button button-secondary" type="button" onClick={() => void load()}>{t("search")}</button>
              </div>
            </div>
            <div className="fr-card-body">
              <div className="fr-table-wrap">
                <table className="fr-table">
                  <thead><tr><th>{t("submittedAt")}</th><th>{t("respondent")}</th>{fields.map((f) => <th key={f.id}>{f.label}</th>)}</tr></thead>
                  <tbody>
                    {items.length === 0 ? <tr><td colSpan={2 + fields.length}><div className="fr-empty-state"><h3>{t("noResponses")}</h3><p>{t("noResponsesYet")}</p></div></td></tr> : items.map((s) => (
                      <tr key={s.id}>
                        <td className="fr-cell-date">{new Date(s.submittedAt).toLocaleString(intlLocale)}</td>
                        <td className="fr-cell-respondent">{s.respondentName || s.respondentEmail || <span className="fr-muted">{t("anonymous")}</span>}</td>
                        {fields.map((f) => {
                          const a = s.answers.find((x) => x.fieldId === f.id);
                          return <td key={f.id}><span className="fr-cell-value">{asText(a?.value) || "—"}</span>{a?.hasFile && <div className="fr-cell-file"><a className="button button-secondary fr-download-btn" href={`/api/forms/${formId}/responses/${s.id}/file?fieldId=${encodeURIComponent(f.id)}`} target="_blank" rel="noreferrer">{t("download")}</a></div>}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "individual" && (
        <div className="fr-content">
          <div className="fr-card">
            <div className="fr-card-head fr-card-head-row">
              <h3>{t("individual")}</h3>
              <div className="fr-inline-tools">
                <button className="button button-secondary" type="button" disabled={selected <= 0} onClick={() => setSelected((i) => Math.max(0, i - 1))}>←</button>
                <span className="fr-muted">{items.length ? `${selected + 1} / ${items.length}` : "0 / 0"}</span>
                <button className="button button-secondary" type="button" disabled={selected >= items.length - 1} onClick={() => setSelected((i) => Math.min(items.length - 1, i + 1))}>→</button>
              </div>
            </div>
            <div className="fr-card-body">
              {!current ? <p className="fr-muted">{t("noResponsesYet")}</p> : (
                <div className="fr-individual">
                  <div className="fr-individual-meta">
                    <div><span className="fr-kpi-label">{t("submittedAt")}</span><strong>{new Date(current.submittedAt).toLocaleString(intlLocale)}</strong></div>
                    <div><span className="fr-kpi-label">{t("respondent")}</span><strong>{current.respondentName || current.respondentEmail || t("anonymous")}</strong></div>
                  </div>
                  <dl className="fr-answer-list">
                    {fields.map((f) => {
                      const a = current.answers.find((x) => x.fieldId === f.id);
                      const text = asText(a?.value);
                      return (
                        <div key={f.id} className="fr-answer-item">
                          <dt>{f.label}{f.required ? <span className="fr-req"> *</span> : null}</dt>
                          <dd>
                            {text ? <span>{text}</span> : <span className="fr-muted">{t("noAnswer")}</span>}
                            {a?.hasFile && <div className="fr-cell-file"><a className="button button-secondary fr-download-btn" href={`/api/forms/${formId}/responses/${current.id}/file?fieldId=${encodeURIComponent(f.id)}`} target="_blank" rel="noreferrer">{t("download")}</a></div>}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="fr-content">
          <div className="fr-card">
            <div className="fr-card-head"><h3>{t("responseSettings")}</h3></div>
            <div className="fr-card-body fr-settings-grid">
              <label className="fr-toggle"><input type="checkbox" checked={settings.collectEmail} onChange={(e) => setSettings((s) => ({ ...s, collectEmail: e.target.checked }))} /><div><strong>{t("collectEmail")}</strong><p>{t("collectEmailHelp")}</p></div></label>
              <label className="fr-toggle"><input type="checkbox" checked={settings.limitOneResponse} onChange={(e) => setSettings((s) => ({ ...s, limitOneResponse: e.target.checked }))} /><div><strong>{t("limitOneResponse")}</strong><p>{t("limitOneResponseHelp")}</p></div></label>
              <label className="fr-toggle"><input type="checkbox" checked={settings.requireAuth} onChange={(e) => setSettings((s) => ({ ...s, requireAuth: e.target.checked }))} /><div><strong>{t("requireAuth")}</strong><p>{t("requireAuthHelp")}</p></div></label>
              <div className="fr-field">
                <label>{t("maxFileSizeMb")}</label>
                <input className="input" type="number" min={1} max={10} value={settings.maxFileSizeMb} onChange={(e) => setSettings((s) => ({ ...s, maxFileSizeMb: Number(e.target.value) }))} />
              </div>
              <div className="fr-field">
                <label>{t("maxTotalUploadMb")}</label>
                <input className="input" type="number" min={1} max={50} value={settings.maxTotalUploadMb} onChange={(e) => setSettings((s) => ({ ...s, maxTotalUploadMb: Number(e.target.value) }))} />
              </div>
            </div>
          </div>

          <div className="fr-card">
            <div className="fr-card-head"><h3>{t("presentationSettings")}</h3></div>
            <div className="fr-card-body fr-settings-grid">
              <label className="fr-toggle"><input type="checkbox" checked={settings.showProgressBar} onChange={(e) => setSettings((s) => ({ ...s, showProgressBar: e.target.checked }))} /><div><strong>{t("showProgressBar")}</strong><p>{t("showProgressBarHelp")}</p></div></label>
              <label className="fr-toggle"><input type="checkbox" checked={settings.shuffleQuestions} onChange={(e) => setSettings((s) => ({ ...s, shuffleQuestions: e.target.checked }))} /><div><strong>{t("shuffleQuestions")}</strong><p>{t("shuffleQuestionsHelp")}</p></div></label>
              <label className="fr-toggle"><input type="checkbox" checked={settings.allowAnotherResponse} onChange={(e) => setSettings((s) => ({ ...s, allowAnotherResponse: e.target.checked }))} /><div><strong>{t("allowAnotherResponse")}</strong><p>{t("allowAnotherResponseHelp")}</p></div></label>
              <label className="fr-toggle"><input type="checkbox" checked={settings.showResponseSummary} onChange={(e) => setSettings((s) => ({ ...s, showResponseSummary: e.target.checked }))} /><div><strong>{t("showResponseSummary")}</strong><p>{t("showResponseSummaryHelp")}</p></div></label>
              <div className="fr-field fr-field-full">
                <label>{t("confirmationMessage")}</label>
                <textarea className="input" rows={3} value={settings.confirmationMessage} onChange={(e) => setSettings((s) => ({ ...s, confirmationMessage: e.target.value }))} />
              </div>
              <div className="fr-field fr-field-full">
                <label>{t("confirmationMessageAr")}</label>
                <textarea className="input" rows={3} value={settings.confirmationMessageAr} onChange={(e) => setSettings((s) => ({ ...s, confirmationMessageAr: e.target.value }))} />
              </div>
            </div>
          </div>

          <div className="fr-settings-actions">
            <button className="button button-primary" type="button" disabled={saving} onClick={() => void saveSettings()}>{saving ? t("saving") : t("saveSettings")}</button>
            {settingsMsg && <span className="fr-muted">{settingsMsg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
