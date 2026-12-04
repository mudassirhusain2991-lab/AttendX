"use strict";
/* Tiny dependency-free PDF writer (A4, Helvetica) used for the monthly report export. */
const PW = 595, PH = 842, M = 40;
const clean = s => String(s == null ? "" : s).replace(/[^\x20-\x7E\xA0-\xFF]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const fit = (s, w, size) => { s = String(s == null ? "" : s); const n = Math.max(1, Math.floor((w - 6) / (size * 0.52))); return s.length > n ? s.slice(0, Math.max(1, n - 1)) + "." : s; };

function buildPdf(doc) {
  const pages = []; let ops, y;
  const newPage = () => { ops = []; pages.push(ops); y = PH - M; };
  const text = (x, yy, s, size, bold) => ops.push("BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + x.toFixed(1) + " " + yy.toFixed(1) + " Td (" + clean(s) + ") Tj ET");
  const need = h => { if (y - h < M + 20) newPage(); };
  newPage();
  text(M, y - 16, doc.title, 17, true); y -= 24;
  if (doc.subtitle) { text(M, y - 10, doc.subtitle, 10, false); y -= 18; }
  ops.push("0.15 0.39 0.92 RG 1.5 w " + M + " " + (y - 2) + " m " + (PW - M) + " " + (y - 2) + " l S"); y -= 14;
  for (const b of doc.blocks) {
    if (b.type === "heading") { need(34); y -= 10; text(M, y - 11, b.text, 12, true); y -= 20; }
    else if (b.type === "kv") {
      for (const [k, v] of b.rows) { need(15); text(M, y - 10, k, 9.5, true); text(M + 190, y - 10, String(v), 9.5, false); y -= 15; }
    } else if (b.type === "table") {
      const widths = b.widths, rh = 15, size = 8.5;
      const header = () => {
        need(rh * 2); ops.push("0.9 0.92 0.97 rg " + M + " " + (y - rh) + " " + widths.reduce((a, c) => a + c, 0) + " " + rh + " re f 0 g");
        let x = M; b.headers.forEach((h, i) => { text(x + 3, y - 11, fit(h, widths[i], size), size, true); x += widths[i]; }); y -= rh;
      };
      header();
      if (!b.rows.length) { need(rh); text(M + 3, y - 11, "No data", size, false); y -= rh; }
      for (const r of b.rows) {
        if (y - rh < M + 20) { newPage(); header(); }
        let x = M; r.forEach((c, i) => { text(x + 3, y - 11, fit(c, widths[i], size), size, false); x += widths[i]; });
        ops.push("0.85 G 0.5 w " + M + " " + (y - rh) + " m " + (M + widths.reduce((a, c) => a + c, 0)) + " " + (y - rh) + " l S"); y -= rh;
      }
      y -= 6;
    }
  }
  pages.forEach((p, i) => { ops = p; text(PW - M - 60, 22, "Page " + (i + 1) + " of " + pages.length, 8, false); text(M, 22, "AttendX - Attendance Management System", 8, false); });

  const objs = []; // 1 catalog, 2 pages, 3 F1, 4 F2, then page/content pairs
  const kids = pages.map((_, i) => (5 + i * 2) + " 0 R").join(" ");
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [" + kids + "] /Count " + pages.length + " >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  pages.forEach((p, i) => {
    const stream = p.join("\n");
    objs[5 + i * 2] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PW + " " + PH + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (6 + i * 2) + " 0 R >>";
    objs[6 + i * 2] = "<< /Length " + Buffer.byteLength(stream, "latin1") + " >>\nstream\n" + stream + "\nendstream";
  });
  let out = "%PDF-1.4\n"; const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = Buffer.byteLength(out, "latin1"); out += i + " 0 obj\n" + objs[i] + "\nendobj\n"; }
  const xr = Buffer.byteLength(out, "latin1");
  out += "xref\n0 " + objs.length + "\n0000000000 65535 f \n" + off.slice(1).map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size " + objs.length + " /Root 1 0 R >>\nstartxref\n" + xr + "\n%%EOF\n";
  return Buffer.from(out, "latin1");
}
module.exports = { buildPdf };
