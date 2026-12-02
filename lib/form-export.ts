import * as XLSX from "xlsx-js-style";
import zlib from "node:zlib";

type CellStyle = Record<string, unknown>;
type ExportField = { id: string; label: string; labelAr?: string | null };
type ExportAnswer = { fieldId: string; value: unknown; fileName?: string | null };
type ExportSubmission = {
  submittedAt: Date | string;
  respondentName?: string | null;
  respondentEmail?: string | null;
  respondentUser?: { name?: string | null; email?: string | null } | null;
  answers: ExportAnswer[];
};
export type FormExportData = {
  form: {
    title: string;
    titleAr?: string | null;
    status?: string | null;
    accessMode?: string | null;
    createdAt?: Date | string | null;
  };
  fields: ExportField[];
  submissions: ExportSubmission[];
  locale?: "en" | "ar" | string;
  generatedAt?: Date;
};

const BRAND = {
  ink: "FF141418",
  inkSoft: "FF1E293B",
  cyan: "FF06B6D4",
  cyanDeep: "FF0E7490",
  cyanSoft: "FFE6F7FA",
  cyanSoft2: "FFF0FBFD",
  surface: "FFFFFFFF",
  muted: "FF64748B",
  line: "FFE2E8F0",
  lineSoft: "FFF1F5F9",
  white: "FFFFFFFF",
};

function isRtl(locale: string) { return locale === "ar"; }

function t(locale: string, key: string): string {
  const en: Record<string, string> = {
    reportTitle: "Form Responses Report",
    overview: "Overview",
    responses: "Responses",
    formTitle: "Form title",
    generatedAt: "Generated at",
    totalResponses: "Total responses",
    formStatus: "Form status",
    accessMode: "Access mode",
    questions: "Questions",
    firstResponse: "First response",
    lastResponse: "Last response",
    submittedAt: "Submitted at",
    respondentName: "Respondent name",
    respondentEmail: "Respondent email",
    anonymous: "Anonymous",
    noResponses: "No responses submitted yet.",
    summary: "Dataset summary",
    summaryText: "This workbook contains the exported responses for the selected MT Club form. The overview summarizes the dataset, and the Responses sheet preserves each submitted answer for administrative review.",
    draft: "Draft",
    published: "Published",
    closed: "Closed",
    archived: "Archived",
    public: "Public",
    membersOnly: "Members only",
    invitedOnly: "Invited only",
    unknown: "—",
  };
  const ar: Record<string, string> = {
    reportTitle: "تقرير استجابات النموذج",
    overview: "نظرة عامة",
    responses: "الاستجابات",
    formTitle: "عنوان النموذج",
    generatedAt: "تاريخ إنشاء التقرير",
    totalResponses: "إجمالي الاستجابات",
    formStatus: "حالة النموذج",
    accessMode: "نوع الوصول",
    questions: "عدد الأسئلة",
    firstResponse: "أول استجابة",
    lastResponse: "آخر استجابة",
    submittedAt: "وقت الإرسال",
    respondentName: "اسم المستجيب",
    respondentEmail: "البريد الإلكتروني",
    anonymous: "مجهول",
    noResponses: "لا توجد استجابات حتى الآن.",
    summary: "ملخص البيانات",
    summaryText: "يحتوي هذا الملف على الاستجابات المصدّرة لنموذج MT Club المحدد. تعرض صفحة النظرة العامة ملخصًا للبيانات، بينما تحتفظ صفحة الاستجابات بكل إجابة مُرسلة للمراجعة الإدارية.",
    draft: "مسودة",
    published: "منشور",
    closed: "مغلق",
    archived: "مؤرشف",
    public: "عام",
    membersOnly: "للأعضاء فقط",
    invitedOnly: "بدعوة فقط",
    unknown: "—",
  };
  return (locale === "ar" ? ar : en)[key] ?? en[key] ?? key;
}

function statusLabel(status: string | null | undefined, locale: string) {
  const s = (status || "").toUpperCase();
  if (s === "PUBLISHED") return t(locale, "published");
  if (s === "DRAFT") return t(locale, "draft");
  if (s === "CLOSED") return t(locale, "closed");
  if (s === "ARCHIVED") return t(locale, "archived");
  return status || t(locale, "unknown");
}

function accessLabel(mode: string | null | undefined, locale: string) {
  const s = (mode || "").toUpperCase();
  if (s === "PUBLIC") return t(locale, "public");
  if (s === "MEMBERS_ONLY") return t(locale, "membersOnly");
  if (s === "INVITED_ONLY") return t(locale, "invitedOnly");
  return mode || t(locale, "unknown");
}

function safeText(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = "";
  if (Array.isArray(value)) text = value.map((v) => String(v ?? "")).join(", ");
  else if (typeof value === "object") {
    const v = value as { fileName?: string };
    text = v.fileName ? String(v.fileName) : JSON.stringify(value);
  } else text = String(value);
  // Formula injection protection: prefix dangerous leading chars in text cells.
  if (/^[=+\-@]/.test(text)) return "'" + text;
  return text;
}

function asDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateForMeta(d: Date | null, locale: string): string {
  if (!d) return t(locale, "unknown");
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(d);
}

function fieldLabel(f: ExportField, locale: string): string {
  if (locale === "ar" && f.labelAr && f.labelAr.trim()) return f.labelAr.trim();
  return f.label || f.labelAr || "";
}

function formTitle(data: FormExportData, locale: string): string {
  if (locale === "ar" && data.form.titleAr && data.form.titleAr.trim()) return data.form.titleAr.trim();
  return data.form.title || data.form.titleAr || t(locale, "reportTitle");
}


function patchZip(buf: Buffer, replacements: Record<string, (xml: string) => string>): Buffer {
  // Minimal ZIP rebuild: replaces specified file contents; preserves others.
  const EOCD_SIG = 0x06054b50;
  const CD_SIG = 0x02014b50;
  const LFH_SIG = 0x04034b50;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) return buf;
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  const entries: Array<{name:string,flags:number,method:number,time:number,date:number,crc:number,compSize:number,uncompSize:number,localOff:number,extra:Buffer,comment:Buffer,data:Buffer}> = [];
  let p = cdOff;
  while (p < cdOff + cdSize) {
    if (buf.readUInt32LE(p) !== CD_SIG) break;
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const time = buf.readUInt16LE(p + 12);
    const date = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const uncompSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString("utf8");
    const extra = buf.slice(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    const comment = buf.slice(p + 46 + nameLen + extraLen, p + 46 + nameLen + extraLen + commentLen);
    const lhNameLen = buf.readUInt16LE(localOff + 26);
    const lhExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lhNameLen + lhExtraLen;
    const data = buf.slice(dataStart, dataStart + compSize);
    entries.push({ name, flags, method, time, date, crc, compSize, uncompSize, localOff, extra, comment, data });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const outParts: Buffer[] = [];
  const newCd: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    let data = e.data;
    let uncomp = e.uncompSize;
    let crc = e.crc;
    let method = e.method;
    const repl = replacements[e.name];
    if (repl) {
      let raw: Buffer;
      if (e.method === 8) raw = zlib.inflateRawSync(e.data);
      else raw = e.data;
      const newXml = repl(raw.toString("utf8"));
      raw = Buffer.from(newXml, "utf8");
      uncomp = raw.length;
      crc = zlib.crc32(raw);
      if (e.method === 8) data = zlib.deflateRawSync(raw);
      else data = raw;
      method = e.method;
    }
    const nameBuf = Buffer.from(e.name, "utf8");
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(LFH_SIG, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(e.flags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(e.time, 10);
    lh.writeUInt16LE(e.date, 12);
    lh.writeUInt32LE(crc >>> 0, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(uncomp, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    outParts.push(lh, nameBuf, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(CD_SIG, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(e.flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(e.time, 12);
    cd.writeUInt16LE(e.date, 14);
    cd.writeUInt32LE(crc >>> 0, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(uncomp, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(e.comment.length, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    newCd.push(cd, nameBuf, e.comment);
    offset += lh.length + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(newCd);
  const eocdBuf = Buffer.alloc(22);
  eocdBuf.writeUInt32LE(EOCD_SIG, 0);
  eocdBuf.writeUInt16LE(0, 4);
  eocdBuf.writeUInt16LE(0, 6);
  eocdBuf.writeUInt16LE(entries.length, 8);
  eocdBuf.writeUInt16LE(entries.length, 10);
  eocdBuf.writeUInt32LE(cdBuf.length, 12);
  eocdBuf.writeUInt32LE(offset, 16);
  eocdBuf.writeUInt16LE(0, 20);
  return Buffer.concat([...outParts, cdBuf, eocdBuf]);
}

function border(color = BRAND.line) {
  const s = { style: "thin", color: { rgb: color } };
  return { top: s, bottom: s, left: s, right: s };
}

function setCell(ws: XLSX.WorkSheet, r: number, c: number, value: string | number | Date | null, style: CellStyle, type?: "s" | "n" | "d") {
  const addr = XLSX.utils.encode_cell({ r, c });
  let cellType = type;
  const v: string | number | Date = value ?? "";
  if (!cellType) {
    if (v instanceof Date) cellType = "d";
    else if (typeof v === "number") cellType = "n";
    else cellType = "s";
  }
  ws[addr] = { t: cellType, v, s: style } as XLSX.CellObject;
}

function styleFill(rgb: string) { return { patternType: "solid", fgColor: { rgb } }; }

function applySheetViews(ws: XLSX.WorkSheet & { [k: string]: unknown }, rtl: boolean) {
  ws["!sheetViews"] = [{ rightToLeft: rtl, workbookViewId: 0 }];
}


export function buildFormResponsesWorkbook(data: FormExportData): XLSX.WorkBook {
  const locale = data.locale === "ar" ? "ar" : "en";
  const rtl = isRtl(locale);
  const generatedAt = data.generatedAt ?? new Date();
  const submissions = [...data.submissions].sort((a, b) => {
    const ad = asDate(a.submittedAt)?.getTime() ?? 0;
    const bd = asDate(b.submittedAt)?.getTime() ?? 0;
    return bd - ad;
  });
  const title = formTitle(data, locale);
  const wb = XLSX.utils.book_new();
  (wb as unknown as { Workbook: unknown }).Workbook = { Views: [{ RTL: rtl }] };

  // Overview sheet
  const o: XLSX.WorkSheet & { [k: string]: unknown } = {} as XLSX.WorkSheet & { [k: string]: unknown };
  const oRows = 18;
  const oCols = 6;
  for (let r = 0; r < oRows; r++) for (let c = 0; c < oCols; c++) setCell(o, r, c, "", { fill: styleFill(BRAND.surface), font: { name: "Aptos", sz: 11, color: { rgb: BRAND.ink } } });
  o["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: oRows - 1, c: oCols - 1 } });
  o["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 5 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 5 } },
    { s: { r: 5, c: 0 }, e: { r: 5, c: 5 } },
    { s: { r: 12, c: 0 }, e: { r: 12, c: 5 } },
    { s: { r: 13, c: 0 }, e: { r: 15, c: 5 } },
  ];
  setCell(o, 0, 0, "MT CLUB", { fill: styleFill(BRAND.ink), font: { name: "Aptos Display", sz: 20, bold: true, color: { rgb: BRAND.white } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" } });
  setCell(o, 1, 0, t(locale, "reportTitle"), { fill: styleFill(BRAND.inkSoft), font: { name: "Aptos Display", sz: 14, bold: true, color: { rgb: BRAND.white } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" } });
  setCell(o, 2, 0, title, { fill: styleFill(BRAND.cyanSoft), font: { name: "Aptos", sz: 12, bold: true, color: { rgb: BRAND.ink } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center", wrapText: true } });
  const kpiStyle = { fill: styleFill(BRAND.cyanSoft2), font: { name: "Aptos", sz: 10, bold: true, color: { rgb: BRAND.muted } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" }, border: border(BRAND.line) };
  const valStyle = { fill: styleFill(BRAND.surface), font: { name: "Aptos Display", sz: 18, bold: true, color: { rgb: BRAND.ink } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" }, border: border(BRAND.line) };
  const metaLabel = { fill: styleFill(BRAND.lineSoft), font: { name: "Aptos", sz: 10, bold: true, color: { rgb: BRAND.muted } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" }, border: border(BRAND.line) };
  const metaVal = { fill: styleFill(BRAND.surface), font: { name: "Aptos", sz: 11, color: { rgb: BRAND.ink } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center", wrapText: true }, border: border(BRAND.line) };
  // KPI cards
  const kpis: Array<[string, string | number]> = [
    [t(locale, "totalResponses"), submissions.length],
    [t(locale, "questions"), data.fields.length],
    [t(locale, "formStatus"), statusLabel(data.form.status, locale)],
  ];
  kpis.forEach((k, i) => { const c = i * 2; setCell(o, 4, c, k[0], kpiStyle); setCell(o, 4, c + 1, "", kpiStyle); setCell(o, 5, c, k[1], { ...valStyle, font: { ...(valStyle.font as object), sz: typeof k[1] === "number" ? 20 : 14 } } as CellStyle, typeof k[1] === "number" ? "n" : "s"); setCell(o, 5, c + 1, "", valStyle); (o["!merges"] as XLSX.Range[]).push({ s: { r: 4, c }, e: { r: 4, c: c + 1 } }, { s: { r: 5, c }, e: { r: 5, c: c + 1 } }); });
  const first = asDate(submissions[submissions.length - 1]?.submittedAt);
  const last = asDate(submissions[0]?.submittedAt);
  const meta: Array<[string, string]> = [
    [t(locale, "formTitle"), title],
    [t(locale, "generatedAt"), formatDateForMeta(generatedAt, locale)],
    [t(locale, "accessMode"), accessLabel(data.form.accessMode, locale)],
    [t(locale, "firstResponse"), formatDateForMeta(first, locale)],
    [t(locale, "lastResponse"), formatDateForMeta(last, locale)],
  ];
  meta.forEach((m, i) => { const r = 7 + i; setCell(o, r, 0, m[0], metaLabel); setCell(o, r, 1, m[1], metaVal); for (let c = 2; c < 6; c++) setCell(o, r, c, "", metaVal); (o["!merges"] as XLSX.Range[]).push({ s: { r, c: 1 }, e: { r, c: 5 } }); });
  setCell(o, 12, 0, t(locale, "summary"), { fill: styleFill(BRAND.ink), font: { name: "Aptos", sz: 11, bold: true, color: { rgb: BRAND.white } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" } });
  setCell(o, 13, 0, t(locale, "summaryText"), { fill: styleFill(BRAND.cyanSoft2), font: { name: "Aptos", sz: 11, color: { rgb: BRAND.ink } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "top", wrapText: true }, border: border(BRAND.line) });
  o["!cols"] = [{ wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 18 }, { wch: 18 }];
  o["!rows"] = [{ hpt: 34 }, { hpt: 28 }, { hpt: 30 }, { hpt: 10 }, { hpt: 22 }, { hpt: 38 }, { hpt: 10 }, { hpt: 24 }, { hpt: 24 }, { hpt: 24 }, { hpt: 24 }, { hpt: 24 }, { hpt: 24 }, { hpt: 22 }, { hpt: 22 }, { hpt: 22 }, { hpt: 18 }, { hpt: 18 }];
  applySheetViews(o, rtl);
  o["!margins"] = { left: 0.45, right: 0.45, top: 0.6, bottom: 0.6, header: 0.25, footer: 0.25 };
  o["!pageSetup"] = { orientation: "landscape", fitToWidth: 1, fitToHeight: 1 };
  XLSX.utils.book_append_sheet(wb, o, t(locale, "overview").slice(0, 31));

  // Responses sheet
  const headers = [t(locale, "submittedAt"), t(locale, "respondentName"), t(locale, "respondentEmail"), ...data.fields.map((f) => fieldLabel(f, locale))];
  const ws: XLSX.WorkSheet & { [k: string]: unknown } = {} as XLSX.WorkSheet & { [k: string]: unknown };
  const colsCount = headers.length;
  const headerStyleBase = { fill: styleFill(BRAND.ink), font: { name: "Aptos", sz: 11, bold: true, color: { rgb: BRAND.white } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center", wrapText: true }, border: border("FF334155") };
  headers.forEach((h, c) => setCell(ws, 0, c, h, headerStyleBase));
  if (submissions.length === 0) {
    setCell(ws, 1, 0, t(locale, "noResponses"), { fill: styleFill(BRAND.cyanSoft2), font: { name: "Aptos", sz: 11, color: { rgb: BRAND.muted } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "center" }, border: border(BRAND.line) });
    for (let c = 1; c < colsCount; c++) setCell(ws, 1, c, "", { fill: styleFill(BRAND.cyanSoft2), border: border(BRAND.line) });
    ws["!merges"] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: colsCount - 1 } }];
  } else {
    submissions.forEach((s, idx) => {
      const r = idx + 1;
      const zebra = idx % 2 === 1 ? BRAND.cyanSoft2 : BRAND.surface;
      const base = { fill: styleFill(zebra), font: { name: "Aptos", sz: 10.5, color: { rgb: BRAND.ink } }, alignment: { horizontal: rtl ? "right" : "left", vertical: "top", wrapText: true }, border: border(BRAND.lineSoft) };
      const dt = asDate(s.submittedAt);
      const dtCell = dt ? dt : safeText(s.submittedAt);
      const dtAddr = XLSX.utils.encode_cell({ r, c: 0 });
      ws[dtAddr] = dt ? { t: "d", v: dt, z: locale === "ar" ? "yyyy-mm-dd hh:mm" : "yyyy-mm-dd hh:mm", s: { ...base, alignment: { ...base.alignment, horizontal: "center", wrapText: false } } } : { t: "s", v: String(dtCell), s: base };
      const name = safeText(s.respondentUser?.name ?? s.respondentName ?? "");
      const email = safeText(s.respondentUser?.email ?? s.respondentEmail ?? "");
      setCell(ws, r, 1, name || t(locale, "anonymous"), { ...base, font: { ...base.font, bold: !name ? false : true, color: { rgb: name ? BRAND.ink : BRAND.muted } } });
      setCell(ws, r, 2, email, base);
      const byField = new Map(s.answers.map((a) => [a.fieldId, a]));
      data.fields.forEach((f, fi) => {
        const a = byField.get(f.id);
        const raw = a ? (a.fileName ? a.fileName : a.value) : "";
        setCell(ws, r, 3 + fi, safeText(raw), base);
      });
    });
  }
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, submissions.length), c: colsCount - 1 } });
  const widths = headers.map((h, i) => {
    if (i === 0) return { wch: 20 };
    if (i === 1) return { wch: 24 };
    if (i === 2) return { wch: 28 };
    const maxLen = Math.max(h.length, ...submissions.slice(0, 50).map((s) => {
      const byField = new Map(s.answers.map((a) => [a.fieldId, a]));
      const a = byField.get(data.fields[i - 3]?.id);
      return safeText(a ? (a.fileName ? a.fileName : a.value) : "").length;
    }));
    return { wch: Math.min(44, Math.max(18, Math.ceil(maxLen * 0.9) + 2)) };
  });
  ws["!cols"] = widths;
  ws["!rows"] = [{ hpt: 28 }, ...submissions.map(() => ({ hpt: 24 }))];
  applySheetViews(ws, rtl);
  ws["!margins"] = { left: 0.35, right: 0.35, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };
  ws["!pageSetup"] = { orientation: "landscape", fitToWidth: 1, fitToHeight: 0 };
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, submissions.length), c: colsCount - 1 } }) };
  // freeze header row and first 3 columns (submitted/name/email) or just header - keep usable
  ws["!sheetViews"] = [{ rightToLeft: rtl, state: "frozen", xSplit: rtl ? 0 : 1, ySplit: 1, topLeftCell: rtl ? "A2" : "B2", activePane: "bottomRight", workbookViewId: 0 }];
  XLSX.utils.book_append_sheet(wb, ws, t(locale, "responses").slice(0, 31));

  return wb;
}

export function writeFormResponsesXlsx(data: FormExportData): Buffer {
  const wb = buildFormResponsesWorkbook(data);
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer;
  const locale = data.locale === "ar" ? "ar" : "en";
  const rtl = locale === "ar";
  return patchZip(buf, {
    "xl/worksheets/sheet1.xml": (xml) => {
      // overview: add RTL sheetView
      return xml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, `<sheetViews><sheetView workbookViewId="0" rightToLeft="${rtl ? 1 : 0}"/></sheetViews>`);
    },
    "xl/worksheets/sheet2.xml": (xml) => {
      const topLeft = rtl ? "A2" : "B2";
      const xSplit = rtl ? 0 : 1;
      const pane = '<pane ySplit="1" xSplit="' + xSplit + '" topLeftCell="' + topLeft + '" activePane="bottomRight" state="frozen"/>';
      const sv = '<sheetViews><sheetView workbookViewId="0" rightToLeft="' + (rtl ? 1 : 0) + '" tabSelected="1" pane="bottomRight" state="frozen" ySplit="1" xSplit="' + xSplit + '" topLeftCell="' + topLeft + '">' + pane + '</sheetView></sheetViews>';
      let out = xml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, sv);
      // ensure autofilter exists
      if (!out.includes("<autoFilter")) {
        const refMatch = out.match(/<dimension ref="([^"]+)"/);
        const dim = refMatch ? refMatch[1] : "A1";
        // compute from dimension
        const m = dim.match(/[A-Z]+(\d+):[A-Z]+(\d+)/i);
        if (m) {
          const lastCol = dim.split(":")[1].replace(/\d+/g, "");
          const lastRow = m[2];
          out = out.replace("</worksheet>", `<autoFilter ref="A1:${lastCol}${lastRow}"/></worksheet>`);
        }
      }
      return out;
    },
  });
}
