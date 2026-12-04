/* AttendX - attendance screens (Mark, Date-wise, Percentages, History, Reports, Dashboard widgets).
   Loaded before app.js; app.js calls window.AttendXExt(ctx) and merges the returned pages into its router. */
window.AttendXExt = function (ctx) {
  "use strict";
  const { api, view, esc, toast, head, $, DEPTS } = ctx;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const p2 = n => String(n).padStart(2, "0");
  const ymd = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const today = () => ymd(new Date());
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); };
  const fmtD = s => { const a = s.split("-"); return a[2] + " " + MON[+a[1] - 1] + " " + a[0]; };
  const dow = s => { const a = s.split("-"); return DAYS[new Date(+a[0], +a[1] - 1, +a[2]).getDay()]; };
  const pct = v => v == null ? "—" : v + "%";
  const col = v => v < 75 ? "var(--bad)" : v < 85 ? "#f59e0b" : "var(--ok)";
  const badge = s => s ? "<span class='b b-" + s.toLowerCase() + "'>" + esc(s) + "</span>" : "<span class='b b-none'>Not marked</span>";
  const pctCell = v => v == null ? "<span class='mut'>No data</span>" : "<div class='pcell'><div class='bar'><i style='width:" + Math.min(100, v) + "%;background:" + col(v) + "'></i></div><b" + (v < 75 ? " style='color:var(--bad)'" : "") + ">" + v + "%</b></div>";
  const deptOpts = (sel, all) => "<option value=''>" + (all || "All branches") + "</option>" + DEPTS.map(d => "<option" + (d === sel ? " selected" : "") + ">" + esc(d) + "</option>").join("");
  const stat = (n, l, cls) => "<div class='card stat" + (cls ? " " + cls : "") + "'><div class='n'>" + n + "</div><div class='l'>" + l + "</div></div>";
  const nameLink = s => "<a class='nl' href='#history/" + s.id + "'><b>" + esc(s.name) + "</b></a>";
  const fail = (el, e) => { el.innerHTML = "<div class='card empty'>❌ " + esc(e.message) + "</div>"; };
  const qs = o => Object.entries(o).filter(([, v]) => v !== "" && v != null).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");
  let timer; const debounce = (f, ms) => { clearTimeout(timer); timer = setTimeout(f, ms || 250); };

  /* ---------- charts (plain SVG, no library) ---------- */
  function donut(t) {
    const tot = t.present + t.absent + t.late; if (!tot) return "<div class='empty' style='padding:50px 10px'>No attendance marked for this day yet</div>";
    const r = 54, c = 2 * Math.PI * r; let off = 0;
    const seg = (v, color) => { if (!v) return ""; const len = v / tot * c, s = "<circle cx='80' cy='80' r='" + r + "' fill='none' stroke='" + color + "' stroke-width='24' stroke-dasharray='" + len + " " + (c - len) + "' stroke-dashoffset='" + (-off) + "' transform='rotate(-90 80 80)'/>"; off += len; return s; };
    return "<svg viewBox='0 0 160 160' style='width:100%;max-width:190px;display:block;margin:auto' role='img' aria-label='Today split'>" + seg(t.present, "var(--ok)") + seg(t.late, "#f59e0b") + seg(t.absent, "var(--bad)") +
      "<text x='80' y='78' text-anchor='middle' font-size='26' font-weight='800' fill='currentColor'>" + tot + "</text><text x='80' y='98' text-anchor='middle' font-size='11' fill='var(--mut)'>marked</text></svg>";
  }
  function stacked(days) {
    if (!days.length) return "<div class='empty'>No attendance recorded in this month yet</div>";
    const W = 640, H = 230, L = 34, B = 28, T = 12, max = Math.max(1, ...days.map(d => d.present + d.absent + d.late)), step = (W - L - 8) / days.length, bw = Math.max(6, Math.min(30, step * .7)), ch = H - B - T;
    let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;height:auto' role='img' aria-label='Daily attendance'>";
    [0, .5, 1].forEach(f => { const y = T + ch - f * ch; s += "<line x1='" + L + "' x2='" + (W - 6) + "' y1='" + y + "' y2='" + y + "' stroke='var(--bd)'/><text x='" + (L - 6) + "' y='" + (y + 4) + "' text-anchor='end' font-size='10' fill='var(--mut)'>" + Math.round(max * f) + "</text>"; });
    days.forEach((d, i) => {
      const x = L + i * step + (step - bw) / 2; let y = T + ch;
      [["present", "var(--ok)"], ["late", "#f59e0b"], ["absent", "var(--bad)"]].forEach(([k, c]) => { const h = d[k] / max * ch; if (h > 0) { y -= h; s += "<rect x='" + x + "' y='" + y + "' width='" + bw + "' height='" + h + "' fill='" + c + "'><title>" + fmtD(d.date) + " – " + k + ": " + d[k] + "</title></rect>"; } });
      if (days.length <= 31) s += "<text x='" + (x + bw / 2) + "' y='" + (H - 10) + "' text-anchor='middle' font-size='10' fill='var(--mut)'>" + d.date.slice(8) + "</text>";
    });
    return s + "</svg>";
  }
  function trend(list) {
    const l = list.filter(x => x.percentage != null); if (!l.length) return "<div class='empty'>No monthly data yet</div>";
    const W = 400, H = 200, L = 30, B = 26, T = 18, step = (W - L - 6) / l.length, bw = Math.min(34, step * .6), ch = H - B - T;
    let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;height:auto' role='img' aria-label='Monthly attendance percentage'>";
    [0, 50, 100].forEach(v => { const y = T + ch - v / 100 * ch; s += "<line x1='" + L + "' x2='" + (W - 4) + "' y1='" + y + "' y2='" + y + "' stroke='var(--bd)'/><text x='" + (L - 5) + "' y='" + (y + 4) + "' text-anchor='end' font-size='10' fill='var(--mut)'>" + v + "</text>"; });
    l.forEach((m, i) => { const x = L + i * step + (step - bw) / 2, h = m.percentage / 100 * ch; s += "<rect x='" + x + "' y='" + (T + ch - h) + "' width='" + bw + "' height='" + h + "' rx='4' fill='" + col(m.percentage) + "'/><text x='" + (x + bw / 2) + "' y='" + (T + ch - h - 4) + "' text-anchor='middle' font-size='10' fill='currentColor'>" + m.percentage + "</text><text x='" + (x + bw / 2) + "' y='" + (H - 8) + "' text-anchor='middle' font-size='10' fill='var(--mut)'>" + esc(m.label) + "</text>"; });
    return s + "</svg>";
  }
  const legend = "<div class='legend'><span><i style='background:var(--ok)'></i>Present</span><span><i style='background:#f59e0b'></i>Late</span><span><i style='background:var(--bad)'></i>Absent</span></div>";

  /* ---------- Attendance page (tabs) ---------- */
  const M = { date: today(), dept: "", q: "", rows: [], summary: null, pending: new Map() };
  const tabs = t => "<div class='tabs noprint'>" + [["", "Mark attendance"], ["date", "Date-wise view"], ["percent", "Attendance %"]].map(([k, n]) => "<a href='#attendance" + (k ? "/" + k : "") + "' class='" + (k === t ? "on" : "") + "'>" + n + "</a>").join("") + "</div>";
  function shell(t) { view.innerHTML = head("Attendance", "Mark attendance, view any date and track percentages") + tabs(t) + "<div id='tb2'></div>"; return $("#tb2"); }
  const sumCards = s => "<div class='grid sm'>" + stat(s.total, "Students shown") + stat(s.present, "Present", "g-ok") + stat(s.absent, "Absent", "g-bad") + stat(s.late, "Late", "g-late") + stat(s.unmarked, "Not marked", "g-none") + "</div>";

  function attendance(arg) { arg === "date" ? dateTab() : arg === "percent" ? percentTab() : markTab(); }

  /* --- mark tab --- */
  function markTab() {
    const box = shell("");
    box.innerHTML = "<div class='card'><div class='frow'><div><label>Date</label><input type='date' id='mDt' value='" + M.date + "' max='" + tomorrow() + "'></div>" +
      "<div><label>Branch / Department</label><select id='mDp'>" + deptOpts(M.dept) + "</select></div><div><label>Student (name or roll no.)</label><input id='mQ2' placeholder='Search student…' value='" + esc(M.q) + "'></div></div></div>" +
      "<div id='mSum'></div><div class='card'><div class='bulk'><span class='mut'>Mark all shown students:</span> <button class='btn ghost sm' data-all='Present'>All Present</button> <button class='btn ghost sm' data-all='Absent'>All Absent</button> <button class='btn ghost sm' data-all='Late'>All Late</button> <button class='btn ghost sm' id='mRs'>Undo changes</button>" +
      "<span class='grow'></span><span id='pend' class='mut'></span><button class='btn' id='mSv'>Save attendance</button></div><div class='tw'><table><thead><tr><th>Roll No</th><th>Student</th><th>Branch</th><th>Year</th><th>Status</th><th>Saved</th></tr></thead><tbody id='mTb'><tr><td colspan='6' class='empty'>Loading…</td></tr></tbody></table></div></div>";
    $("#mDt").onchange = e => { const v = e.target.value; if (!v) { e.target.value = M.date; return; } if (M.pending.size && !confirm("You have unsaved changes. Discard them and open another date?")) { e.target.value = M.date; return; } M.pending.clear(); M.date = v; markLoad(); };
    $("#mDp").onchange = e => { M.dept = e.target.value; markLoad(); };
    $("#mQ2").oninput = e => { M.q = e.target.value; debounce(markLoad); };
    $("#mRs").onclick = () => { M.pending.clear(); markDraw(); };
    document.querySelectorAll("[data-all]").forEach(b => b.onclick = () => { M.rows.forEach(r => setPend(r, b.dataset.all)); markDraw(); });
    $("#mSv").onclick = markSave;
    markLoad();
  }
  function setPend(r, st) { if (r.status === st) M.pending.delete(r.id); else M.pending.set(r.id, st); }
  async function markLoad() {
    try { const d = await api("/attendance?" + qs({ date: M.date, department: M.dept, q: M.q })); M.rows = d.rows; M.summary = d.summary; markDraw(); }
    catch (e) { const t = $("#mTb"); if (t) t.innerHTML = "<tr><td colspan='6' class='empty'>❌ " + esc(e.message) + "</td></tr>"; }
  }
  function markDraw() {
    if (!$("#mTb")) return;
    $("#mSum").innerHTML = sumCards(M.summary);
    $("#mTb").innerHTML = M.rows.length ? M.rows.map(r => {
      const cur = M.pending.get(r.id) || r.status;
      const seg = ["Present", "Absent", "Late"].map(s => "<label class='sg " + s[0].toLowerCase() + "'><input type='radio' name='s" + r.id + "' value='" + s + "' data-id='" + r.id + "'" + (cur === s ? " checked" : "") + "><span>" + s + "</span></label>").join("");
      return "<tr class='" + (M.pending.has(r.id) ? "chg" : "") + "' id='r" + r.id + "'><td>" + esc(r.roll_no) + "</td><td>" + nameLink(r) + "</td><td>" + esc(r.department) + "</td><td>Year " + r.year + "</td><td><div class='seg'>" + seg + "</div></td><td>" + badge(r.status) + (r.status ? " <button class='lnk' data-clr='" + r.id + "' title='Remove this mark'>clear</button>" : "") + "</td></tr>";
    }).join("") : "<tr><td colspan='6' class='empty'>" + (M.q || M.dept ? "No students match these filters." : "No students registered yet. Add students first.") + "</td></tr>";
    document.querySelectorAll("#mTb input[type=radio]").forEach(i => i.onchange = () => { const r = M.rows.find(x => x.id === +i.dataset.id); setPend(r, i.value); $("#r" + r.id).classList.toggle("chg", M.pending.has(r.id)); pendInfo(); });
    document.querySelectorAll("[data-clr]").forEach(b => b.onclick = () => markClear(+b.dataset.clr));
    pendInfo();
  }
  function pendInfo() { const n = M.pending.size; $("#pend").textContent = n ? n + " unsaved change" + (n > 1 ? "s" : "") : "No unsaved changes"; $("#mSv").disabled = !n; }
  async function markSave() {
    if (!M.pending.size) return toast("Nothing to save – choose a status for at least one student.", 1);
    const b = $("#mSv"); b.disabled = true; b.textContent = "Saving…";
    try { const r = await api("/attendance/mark", { method: "POST", body: { date: M.date, records: [...M.pending].map(([student_id, status]) => ({ student_id, status })) } }); M.pending.clear(); toast("Attendance saved for " + r.saved + " student" + (r.saved > 1 ? "s" : "") + " on " + fmtD(M.date) + " ✔"); await markLoad(); }
    catch (e) { toast(e.message, 1); }
    b.textContent = "Save attendance"; pendInfo();
  }
  async function markClear(id) {
    const r = M.rows.find(x => x.id === id); if (!confirm("Remove " + r.name + "'s mark for " + fmtD(M.date) + "?")) return;
    try { await api("/attendance/" + id + "/" + M.date, { method: "DELETE" }); M.pending.delete(id); toast("Mark removed ✔"); markLoad(); } catch (e) { toast(e.message, 1); }
  }

  /* --- date-wise tab --- */
  const W = { date: today(), dept: "", q: "", status: "" };
  function dateTab() {
    const box = shell("date");
    box.innerHTML = "<div class='card'><div class='frow'><div><label>Date (calendar)</label><input type='date' id='wDt' value='" + W.date + "'></div><div><label>Branch / Department</label><select id='wDp'>" + deptOpts(W.dept) + "</select></div>" +
      "<div><label>Status</label><select id='wSt'>" + ["", "Present", "Absent", "Late", "Unmarked"].map(s => "<option value='" + s + "'" + (s === W.status ? " selected" : "") + ">" + (s || "All statuses") + "</option>").join("") + "</select></div><div><label>Student (name or roll no.)</label><input id='wQ' placeholder='Search student…' value='" + esc(W.q) + "'></div></div></div><div id='wSum'></div><div class='card tw' id='wBody'></div>";
    const go = () => wLoad();
    $("#wDt").onchange = e => { if (e.target.value) { W.date = e.target.value; go(); } };
    $("#wDp").onchange = e => { W.dept = e.target.value; go(); }; $("#wSt").onchange = e => { W.status = e.target.value; go(); };
    $("#wQ").oninput = e => { W.q = e.target.value; debounce(go); };
    go();
  }
  async function wLoad() {
    try {
      const d = await api("/attendance?" + qs({ date: W.date, department: W.dept, q: W.q, status: W.status })), b = $("#wBody"); if (!b) return;
      $("#wSum").innerHTML = "<p class='sub' style='margin:0 0 12px'>" + dow(W.date) + ", " + fmtD(W.date) + "</p>" + sumCards(d.summary);
      b.innerHTML = "<table><thead><tr><th>Roll No</th><th>Student</th><th>Branch</th><th>Year</th><th>Status</th></tr></thead><tbody>" + (d.rows.length ? d.rows.map(r => "<tr><td>" + esc(r.roll_no) + "</td><td>" + nameLink(r) + "</td><td>" + esc(r.department) + "</td><td>Year " + r.year + "</td><td>" + badge(r.status) + "</td></tr>").join("") : "<tr><td colspan='5' class='empty'>No students match.</td></tr>") + "</tbody></table>" +
        "<p style='margin:14px 4px 0'><a class='btn ghost sm' href='#attendance' id='wMk' style='text-decoration:none;display:inline-block'>Mark / edit attendance for this date</a></p>";
      $("#wMk").onclick = () => { if (!M.pending.size) M.date = W.date; M.dept = W.dept; };
    } catch (e) { fail($("#wBody") || view, e); }
  }

  /* --- percentage tab --- */
  const P = { dept: "", q: "", from: "", to: "", low: false };
  function percentTab() {
    const box = shell("percent");
    box.innerHTML = "<div class='card'><div class='frow'><div><label>Branch / Department</label><select id='pDp'>" + deptOpts(P.dept) + "</select></div><div><label>Student (name or roll no.)</label><input id='pQ' placeholder='Search student…' value='" + esc(P.q) + "'></div>" +
      "<div><label>From date</label><input type='date' id='pF' value='" + P.from + "'></div><div><label>To date</label><input type='date' id='pT' value='" + P.to + "'></div></div>" +
      "<label style='display:flex;gap:8px;align-items:center;margin-top:12px'><input type='checkbox' id='pLow' style='width:auto'" + (P.low ? " checked" : "") + "> Show only students below 75%</label></div><div id='pSum'></div><div class='card tw' id='pBody'></div><div class='note2' id='pNote'></div>";
    $("#pDp").onchange = e => { P.dept = e.target.value; pLoad(); }; $("#pQ").oninput = e => { P.q = e.target.value; debounce(pLoad); };
    $("#pF").onchange = e => { P.from = e.target.value; pLoad(); }; $("#pT").onchange = e => { P.to = e.target.value; pLoad(); }; $("#pLow").onchange = e => { P.low = e.target.checked; pLoad(); };
    pLoad();
  }
  async function pLoad() {
    try {
      const d = await api("/attendance/percentages?" + qs({ department: P.dept, q: P.q, from: P.from, to: P.to })), b = $("#pBody"); if (!b) return;
      const rows = P.low ? d.rows.filter(r => r.percentage != null && r.percentage < d.low_percent) : d.rows, o = d.overall;
      $("#pSum").innerHTML = "<div class='grid sm'>" + stat(d.rows.length, "Students") + stat(o.present, "Present days", "g-ok") + stat(o.absent, "Absent days", "g-bad") + stat(o.late, "Late days", "g-late") + stat(pct(o.percentage), "Overall attendance") + "</div>";
      b.innerHTML = "<table><thead><tr><th>Roll No</th><th>Student</th><th>Total days</th><th>Present</th><th>Absent</th><th>Late</th><th style='min-width:170px'>Attendance %</th></tr></thead><tbody>" +
        (rows.length ? rows.map(r => "<tr><td>" + esc(r.roll_no) + "</td><td>" + nameLink(r) + "</td><td>" + r.total + "</td><td>" + r.present + "</td><td>" + r.absent + "</td><td>" + r.late + "</td><td>" + pctCell(r.percentage) + "</td></tr>").join("") : "<tr><td colspan='7' class='empty'>No students match.</td></tr>") + "</tbody></table>";
      $("#pNote").innerHTML = "<b>How it is calculated:</b> Attendance % = (Present days + Late days × " + d.late_weight + ") ÷ Total attendance days × 100. " + (d.late_weight === 1 ? "A <b>Late</b> day counts as attended. " : "A <b>Late</b> day counts as " + d.late_weight + " of a day. ") +
        "<b>Total attendance days</b> are only the days on which that student has a mark; days with no mark are not counted for or against the student. Below " + d.low_percent + "% is highlighted in red.";
    } catch (e) { fail($("#pBody") || view, e); }
  }

  /* ---------- History ---------- */
  let H = { id: 0, month: "", year: "", from: "", to: "", status: "", text: "" };
  async function history(arg) {
    const id = parseInt(arg, 10);
    if (!id) { view.innerHTML = head("Attendance history", "") + "<div class='card empty'>Choose a student from the <a href='#students'>Students</a> page.</div>"; return; }
    if (H.id !== id) H = { id, month: "", year: "", from: "", to: "", status: "", text: "" };
    view.innerHTML = "<p class='noprint' style='margin:0 0 8px'><a href='#students'>← Back to students</a></p><div id='hBody'><div class='empty'>Loading…</div></div>";
    hLoad(true);
  }
  async function hLoad(full) {
    try {
      const d = await api("/students/" + H.id + "/history?" + qs({ month: H.month, year: H.year, from: H.from, to: H.to, status: H.status })), s = d.student, t = d.summary;
      if (full || !$("#hRec")) {
        $("#hBody").innerHTML = "<h1>" + esc(s.name) + "</h1><p class='sub'>" + esc(s.roll_no) + " · " + esc(s.department) + " · Year " + s.year + (s.email ? " · " + esc(s.email) : "") + "</p>" +
          "<div class='card'><div class='frow'><div><label>Month</label><input type='month' id='hM' value='" + H.month + "'></div><div><label>Year</label><input type='number' id='hY' min='2000' max='2100' placeholder='e.g. " + new Date().getFullYear() + "' value='" + H.year + "'></div><div><label>From</label><input type='date' id='hF' value='" + H.from + "'></div><div><label>To</label><input type='date' id='hT' value='" + H.to + "'></div>" +
          "<div><label>Status</label><select id='hS'>" + ["", "Present", "Absent", "Late"].map(x => "<option value='" + x + "'" + (x === H.status ? " selected" : "") + ">" + (x || "All") + "</option>").join("") + "</select></div><div><label>Search in list</label><input id='hX' placeholder='date or status…' value='" + esc(H.text) + "'></div></div><p style='margin:12px 0 0'><button class='btn ghost sm' id='hC'>Clear filters</button></p></div>" +
          "<div id='hSum'></div><div class='card tw' id='hRec'></div><div class='grid w'><div class='card tw'><b id='hMt'></b><div id='hMo'></div></div><div class='card tw'><b>Year-wise history</b><div id='hYr'></div></div></div>";
        const re = () => hLoad(false);
        $("#hM").onchange = e => { H.month = e.target.value; if (H.month) { H.year = ""; $("#hY").value = ""; } re(); };
        $("#hY").onchange = e => { H.year = e.target.value; if (H.year) { H.month = ""; $("#hM").value = ""; } re(); };
        $("#hF").onchange = e => { H.from = e.target.value; re(); }; $("#hT").onchange = e => { H.to = e.target.value; re(); }; $("#hS").onchange = e => { H.status = e.target.value; re(); };
        $("#hX").oninput = e => { H.text = e.target.value; hDraw(); };
        $("#hC").onclick = () => { H = { id: H.id, month: "", year: "", from: "", to: "", status: "", text: "" }; hLoad(true); };
      }
      H.data = d;
      $("#hSum").innerHTML = "<div class='grid sm'>" + stat(t.total, "Attendance days") + stat(t.present, "Present", "g-ok") + stat(t.absent, "Absent", "g-bad") + stat(t.late, "Late", "g-late") + stat(pct(t.percentage), "Attendance %" + (d.filters.from || d.filters.to ? " (selected period)" : "")) + "</div>";
      hDraw();
      $("#hMt").textContent = "Monthly history – " + d.monthly_year;
      $("#hMo").innerHTML = "<table><thead><tr><th>Month</th><th>Days</th><th>P</th><th>A</th><th>L</th><th>%</th></tr></thead><tbody>" + (d.monthly.length ? d.monthly.map(m => "<tr><td>" + esc(m.label) + "</td><td>" + m.total + "</td><td>" + m.present + "</td><td>" + m.absent + "</td><td>" + m.late + "</td><td>" + pct(m.percentage) + "</td></tr>").join("") : "<tr><td colspan='6' class='empty'>No records in " + d.monthly_year + "</td></tr>") + "</tbody></table>";
      $("#hYr").innerHTML = "<table><thead><tr><th>Year</th><th>Days</th><th>P</th><th>A</th><th>L</th><th>%</th></tr></thead><tbody>" + (d.yearly.length ? d.yearly.map(y => "<tr><td>" + y.year + "</td><td>" + y.total + "</td><td>" + y.present + "</td><td>" + y.absent + "</td><td>" + y.late + "</td><td>" + pct(y.percentage) + "</td></tr>").join("") : "<tr><td colspan='6' class='empty'>No attendance yet</td></tr>") + "</tbody></table>";
    } catch (e) { fail($("#hBody") || view, e); }
  }
  function hDraw() {
    const d = H.data, el = $("#hRec"); if (!d || !el) return; const x = H.text.trim().toLowerCase();
    const rows = d.records.filter(r => !x || (r.date + " " + fmtD(r.date) + " " + dow(r.date) + " " + r.status).toLowerCase().includes(x));
    el.innerHTML = "<table><thead><tr><th>Date</th><th>Day</th><th>Status</th></tr></thead><tbody>" + (rows.length ? rows.map(r => "<tr><td>" + fmtD(r.date) + "</td><td>" + dow(r.date) + "</td><td>" + badge(r.status) + "</td></tr>").join("") : "<tr><td colspan='3' class='empty'>" + (d.records.length ? "Nothing matches your search." : "No attendance records for this selection.") + "</td></tr>") + "</tbody></table>";
  }

  /* ---------- Reports ---------- */
  const R = { month: today().slice(0, 7), dept: "" };
  function reports() {
    view.innerHTML = head("Monthly attendance report", "Generate, export and print attendance reports") +
      "<div class='card noprint'><div class='frow'><div><label>Month and year</label><input type='month' id='rM' value='" + R.month + "'></div><div><label>Branch / Department</label><select id='rD'>" + deptOpts(R.dept) + "</select></div></div>" +
      "<p style='margin:14px 0 0;display:flex;gap:8px;flex-wrap:wrap'><a class='btn ghost' id='rCsv' style='text-decoration:none'>⬇ Export CSV</a><a class='btn ghost' id='rPdf' style='text-decoration:none'>⬇ Export PDF</a><button class='btn' id='rPr'>🖨 Print report</button></p></div><div id='rBody'><div class='empty'>Loading…</div></div>";
    const go = () => { R.month = $("#rM").value; R.dept = $("#rD").value; if (!R.month) return; const q = qs({ month: R.month, department: R.dept }); $("#rCsv").href = "/api/reports/monthly.csv?" + q; $("#rPdf").href = "/api/reports/monthly.pdf?" + q; rLoad(); };
    $("#rM").onchange = go; $("#rD").onchange = go; $("#rPr").onclick = () => window.print(); go();
  }
  async function rLoad() {
    try {
      const d = await api("/reports/monthly?" + qs({ month: R.month, department: R.dept })), s = d.summary, b = $("#rBody"); if (!b) return;
      b.innerHTML = "<h2 style='margin:18px 0 4px'>" + esc(d.label) + " – " + esc(d.department || "All branches") + "</h2><p class='sub'>Late days counted as " + (d.late_weight === 1 ? "attended" : d.late_weight + " of a day") + ". Days without a mark are not counted.</p>" +
        "<div class='grid sm'>" + stat(s.students, "Registered students") + stat(s.attendance_days, "Attendance days") + stat(s.present, "Present", "g-ok") + stat(s.absent, "Absent", "g-bad") + stat(s.late, "Late", "g-late") + stat(pct(s.percentage), "Overall attendance") + "</div>" +
        "<div class='card'><b>Daily attendance</b>" + stacked(d.daily) + legend + "</div>" +
        "<div class='card tw'><b>Branch-wise statistics</b><table><thead><tr><th>Branch</th><th>Students</th><th>Records</th><th>Present</th><th>Absent</th><th>Late</th><th>Attendance</th></tr></thead><tbody>" + (d.branches.length ? d.branches.map(x => "<tr><td>" + esc(x.department) + "</td><td>" + x.students + "</td><td>" + x.total + "</td><td>" + x.present + "</td><td>" + x.absent + "</td><td>" + x.late + "</td><td>" + pctCell(x.percentage) + "</td></tr>").join("") : "<tr><td colspan='7' class='empty'>No students</td></tr>") + "</tbody></table></div>" +
        "<div class='card tw'><b>Student-wise attendance</b><table><thead><tr><th>Roll No</th><th>Student</th><th>Branch</th><th>Days</th><th>P</th><th>A</th><th>L</th><th style='min-width:170px'>Attendance</th></tr></thead><tbody>" + (d.students.length ? d.students.map(x => "<tr><td>" + esc(x.roll_no) + "</td><td>" + nameLink(x) + "</td><td>" + esc(x.department) + "</td><td>" + x.total + "</td><td>" + x.present + "</td><td>" + x.absent + "</td><td>" + x.late + "</td><td>" + pctCell(x.percentage) + "</td></tr>").join("") : "<tr><td colspan='8' class='empty'>No students</td></tr>") + "</tbody></table></div>" +
        "<div class='card tw'><b>Monthly attendance summary (day by day)</b><table><thead><tr><th>Date</th><th>Day</th><th>Present</th><th>Absent</th><th>Late</th><th>Marked</th><th>Attendance</th></tr></thead><tbody>" + (d.daily.length ? d.daily.map(x => "<tr><td>" + fmtD(x.date) + "</td><td>" + dow(x.date) + "</td><td>" + x.present + "</td><td>" + x.absent + "</td><td>" + x.late + "</td><td>" + x.total + "</td><td>" + pct(x.percentage) + "</td></tr>").join("") : "<tr><td colspan='7' class='empty'>No attendance was marked in this month.</td></tr>") + "</tbody></table></div>";
    } catch (e) { fail($("#rBody") || view, e); }
  }

  /* ---------- Dashboard widgets ---------- */
  async function dashboardExtra(el) {
    if (!el) return;
    try {
      const d = await api("/attendance/dashboard?date=" + today()), t = d.today;
      el.innerHTML = "<h2 style='margin:6px 0 12px'>Attendance – " + fmtD(d.date) + "</h2><div class='grid sm'>" + stat(t.present, "Today's present", "g-ok") + stat(t.absent, "Today's absent", "g-bad") + stat(t.late, "Today's late", "g-late") + stat(t.unmarked, "Not marked today", "g-none") +
        stat(pct(d.overall.percentage), "Overall attendance") + stat(pct(d.month.percentage), esc(d.month.label) + " attendance") + "</div>" +
        (d.overall.total ? "" : "<div class='note2'>No attendance has been marked yet. <a href='#attendance'>Mark today's attendance →</a></div>") +
        "<div class='grid w3'><div class='card'><b>Today</b><div style='margin-top:8px'>" + donut(t) + "</div>" + legend + "</div><div class='card'><b>" + esc(d.month.label) + " – daily overview</b>" + stacked(d.month.days) + legend + "</div><div class='card'><b>Monthly attendance %</b>" + trend(d.trend) + "</div></div>";
    } catch (e) { el.innerHTML = "<div class='note'>Attendance statistics could not be loaded: " + esc(e.message) + "</div>"; }
  }

  return { attendance, history, reports, dashboardExtra };
};
