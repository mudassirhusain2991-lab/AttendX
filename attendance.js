"use strict";
/*  AttendX - attendance module (routes + business rules).
 *  Plain SQL only (works on Supabase / Neon / RDS / Cloud SQL PostgreSQL). Dates are handled as 'YYYY-MM-DD' strings. */
const fs = require("fs"), path = require("path");
const { buildPdf } = require("./pdf");

const STATUSES = ["Present", "Absent", "Late"];
/* POLICY: Present = 1 day attended. Late = counts as attended (weight 1) by default; set LATE_WEIGHT=0.5 (0..1) in .env to change.
 * Absent = 0. Days with NO record for a student are not counted at all ("Total attendance days" = days that have a record). */
const LATE_WEIGHT = (() => { const n = parseFloat(process.env.LATE_WEIGHT); return Number.isFinite(n) && n >= 0 && n <= 1 ? n : 1; })();
const LOW_PERCENT = 75;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* ---------- small helpers ---------- */
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function isDate(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; }
function isMonth(s) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(s || ""); }
function monthRange(m) { const [y, mo] = m.split("-").map(Number); return [m + "-01", mo === 12 ? (y + 1) + "-01-01" : y + "-" + pad(mo + 1) + "-01"]; }
function monthLabel(m) { const [y, mo] = m.split("-").map(Number); return MONTHS[mo - 1] + " " + y; }
const maxAllowedDate = () => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); }; // today + 1 day (time-zone tolerance)
const normStatus = s => { const v = String(s || "").trim().toLowerCase(); return STATUSES.find(x => x.toLowerCase() === v) || null; };
const num = v => Number(v) || 0;
function percentage(present, late, total) { return total > 0 ? Math.round((present + late * LATE_WEIGHT) / total * 1000) / 10 : null; }
function tally(rows) { const t = { total: 0, present: 0, absent: 0, late: 0 }; for (const r of rows) { t.total += r.total; t.present += r.present; t.absent += r.absent; t.late += r.late; } t.percentage = percentage(t.present, t.late, t.total); return t; }
const csvCell = v => { let s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csvLine = a => a.map(csvCell).join(",");

function mount(app, ctx) {
  const { pool, needDb, h, bad, str } = ctx;
  const must = (v, name) => { if (!isDate(v)) bad("Choose a valid " + name + " (YYYY-MM-DD)."); return v; };
  const optDate = (v, name) => (v ? must(v, name) : "");
  const optId = v => { const n = parseInt(v, 10); return n > 0 ? n : 0; };
  const notFound = m => { const e = new Error(m); e.status = 404; throw e; };

  /* build "where" pieces for student filters; params array is shared with the caller */
  function studentFilter(req, params) {
    const c = [];
    const dept = str(req.query.department || req.query.branch);
    if (dept) { params.push(dept); c.push("s.department = $" + params.length); }
    const q = str(req.query.q);
    if (q) { params.push("%" + q + "%"); c.push("(s.name ilike $" + params.length + " or s.roll_no ilike $" + params.length + ")"); }
    const sid = optId(req.query.student_id);
    if (sid) { params.push(sid); c.push("s.id = $" + params.length); }
    return c;
  }

  const SUMS = "count(a.id) total, coalesce(sum(case when a.status = 'Present' then 1 else 0 end), 0) present, coalesce(sum(case when a.status = 'Absent' then 1 else 0 end), 0) absent, coalesce(sum(case when a.status = 'Late' then 1 else 0 end), 0) late";
  const fixStat = r => { const o = { ...r, total: num(r.total), present: num(r.present), absent: num(r.absent), late: num(r.late) }; o.percentage = percentage(o.present, o.late, o.total); return o; };

  /* per-student stats between two dates (from inclusive, to exclusive-or-inclusive handled by caller) */
  async function studentStats(req, from, toExclusive) {
    const params = []; let on = "a.student_id = s.id";
    if (from) { params.push(from); on += " and a.attendance_date >= $" + params.length; }
    if (toExclusive) { params.push(toExclusive); on += " and a.attendance_date < $" + params.length; }
    const c = studentFilter(req, params);
    const r = await pool().query("select s.id, s.roll_no, s.name, s.department, s.year, " + SUMS + " from students s left join attendance a on " + on + (c.length ? " where " + c.join(" and ") : "") + " group by s.id, s.roll_no, s.name, s.department, s.year order by s.name", params);
    return r.rows.map(fixStat);
  }
  const nextDay = d => { const [y, m, dd] = d.split("-").map(Number); return ymd(new Date(y, m - 1, dd + 1)); };

  /* ---------- 1 + 2: mark attendance / date-wise ---------- */
  app.get("/api/attendance", needDb, h(async (req, res) => {
    const date = must(str(req.query.date), "date"), params = [date], c = studentFilter(req, params);
    const r = await pool().query("select s.id, s.roll_no, s.name, s.department, s.year, a.status from students s left join attendance a on a.student_id = s.id and a.attendance_date = $1" + (c.length ? " where " + c.join(" and ") : "") + " order by s.name", params);
    const all = r.rows.map(x => ({ ...x, status: x.status || null }));
    const summary = { total: all.length, present: 0, absent: 0, late: 0, unmarked: 0 };
    for (const x of all) { if (x.status === "Present") summary.present++; else if (x.status === "Absent") summary.absent++; else if (x.status === "Late") summary.late++; else summary.unmarked++; }
    const want = str(req.query.status); let rows = all;
    if (want) { const w = want.toLowerCase(); rows = all.filter(x => (x.status || "unmarked").toLowerCase() === w); }
    res.json({ date, summary, rows });
  }));

  app.post("/api/attendance/mark", needDb, h(async (req, res) => {
    const b = req.body || {}, date = must(str(b.date), "date");
    if (date > maxAllowedDate()) bad("Attendance cannot be marked for a future date.");
    if (!Array.isArray(b.records) || !b.records.length) bad("Select at least one student and a status.");
    if (b.records.length > 2000) bad("Too many records in one request (max 2000).");
    const map = new Map();
    for (const r of b.records) {
      const id = optId(r && r.student_id), st = normStatus(r && r.status);
      if (!id) bad("Invalid student in the list."); if (!st) bad("Status must be Present, Absent or Late.");
      map.set(id, st);
    }
    const client = await pool().connect();
    try {
      await client.query("begin");
      for (const [id, st] of map) await client.query("insert into attendance (student_id, attendance_date, status) values ($1, $2, $3) on conflict (student_id, attendance_date) do update set status = excluded.status, updated_at = now()", [id, date, st]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      if (e.code === "23503") bad("One or more selected students no longer exist. Refresh the page and try again.");
      throw e;
    } finally { client.release(); }
    res.json({ ok: true, date, saved: map.size });
  }));

  app.delete("/api/attendance/:student_id/:date", needDb, h(async (req, res) => {
    const id = optId(req.params.student_id); if (!id) bad("Invalid student."); const date = must(req.params.date, "date");
    const r = await pool().query("delete from attendance where student_id = $1 and attendance_date = $2", [id, date]);
    if (!r.rowCount) notFound("No attendance was marked for that student on that date.");
    res.json({ ok: true });
  }));

  /* ---------- 3: percentages ---------- */
  app.get("/api/attendance/percentages", needDb, h(async (req, res) => {
    const from = optDate(str(req.query.from), "from date"), to = optDate(str(req.query.to), "to date");
    if (from && to && from > to) bad("'From' date must be before 'To' date.");
    const rows = await studentStats(req, from, to ? nextDay(to) : "");
    res.json({ late_weight: LATE_WEIGHT, low_percent: LOW_PERCENT, rows, overall: tally(rows) });
  }));

  /* ---------- 4: history ---------- */
  app.get("/api/students/:id/history", needDb, h(async (req, res) => {
    const id = optId(req.params.id); if (!id) bad("Invalid student.");
    const st = (await pool().query("select id, roll_no, name, email, phone, department, year from students where id = $1", [id])).rows[0];
    if (!st) notFound("Student not found.");
    const all = (await pool().query("select attendance_date, status from attendance where student_id = $1 order by attendance_date desc", [id])).rows.map(x => ({ date: x.attendance_date, status: x.status }));
    let from = optDate(str(req.query.from), "from date"), to = optDate(str(req.query.to), "to date");
    const month = str(req.query.month), year = str(req.query.year);
    if (month) { if (!isMonth(month)) bad("Choose a valid month."); const [a, b] = monthRange(month); from = from || a; to = to || ymd(new Date(+b.slice(0, 4), +b.slice(5, 7) - 1, 0)); }
    else if (year) { if (!/^\d{4}$/.test(year)) bad("Choose a valid year."); from = from || year + "-01-01"; to = to || year + "-12-31"; }
    if (from && to && from > to) bad("'From' date must be before 'To' date.");
    const inRange = all.filter(x => (!from || x.date >= from) && (!to || x.date <= to));
    const want = normStatus(req.query.status);
    const records = want ? inRange.filter(x => x.status === want) : inRange;
    const cnt = list => { const t = { total: list.length, present: 0, absent: 0, late: 0 }; for (const x of list) t[x.status.toLowerCase()]++; t.percentage = percentage(t.present, t.late, t.total); return t; };
    const byMonth = new Map(), byYear = new Map();
    const selYear = year || (month ? month.slice(0, 4) : String(new Date().getFullYear()));
    for (const x of all) { const y = x.date.slice(0, 4), m = x.date.slice(0, 7); (byYear.get(y) || byYear.set(y, []).get(y)).push(x); if (y === selYear) (byMonth.get(m) || byMonth.set(m, []).get(m)).push(x); }
    const monthly = [...byMonth.keys()].sort().map(m => ({ month: m, label: monthLabel(m), ...cnt(byMonth.get(m)) }));
    const yearly = [...byYear.keys()].sort().reverse().map(y => ({ year: y, ...cnt(byYear.get(y)) }));
    res.json({ student: st, filters: { from, to, status: want || "", month, year }, summary: cnt(inRange), overall: cnt(all), records, monthly, monthly_year: selYear, yearly });
  }));

  /* ---------- 5: monthly report (json / csv / pdf) ---------- */
  async function monthlyReport(req) {
    const month = str(req.query.month); if (!isMonth(month)) bad("Choose a valid month and year.");
    const [from, to] = monthRange(month);
    const students = await studentStats(req, from, to);
    const params = [from, to], dc = [];
    const dept = str(req.query.department || req.query.branch);
    if (dept) { params.push(dept); dc.push("s.department = $3"); }
    const dr = await pool().query("select a.attendance_date d, a.status, count(*) n from attendance a join students s on s.id = a.student_id where a.attendance_date >= $1 and a.attendance_date < $2" + (dc.length ? " and " + dc.join(" and ") : "") + " group by a.attendance_date, a.status order by a.attendance_date", params);
    const dm = new Map();
    for (const r of dr.rows) { const o = dm.get(r.d) || { date: r.d, present: 0, absent: 0, late: 0, total: 0 }; o[r.status.toLowerCase()] += num(r.n); o.total += num(r.n); dm.set(r.d, o); }
    const daily = [...dm.values()].map(o => ({ ...o, percentage: percentage(o.present, o.late, o.total) }));
    const tot = tally(students);
    const bd = new Map();
    for (const s of students) { const o = bd.get(s.department) || { department: s.department, students: 0, total: 0, present: 0, absent: 0, late: 0 }; o.students++; o.total += s.total; o.present += s.present; o.absent += s.absent; o.late += s.late; bd.set(s.department, o); }
    const branches = [...bd.values()].sort((a, b) => a.department.localeCompare(b.department)).map(o => ({ ...o, percentage: percentage(o.present, o.late, o.total) }));
    return { month, label: monthLabel(month), department: dept, late_weight: LATE_WEIGHT, low_percent: LOW_PERCENT,
      summary: { students: students.length, attendance_days: daily.length, records: tot.total, present: tot.present, absent: tot.absent, late: tot.late, percentage: tot.percentage },
      students, branches, daily };
  }
  const fp = v => v == null ? "-" : v + "%";
  app.get("/api/reports/monthly", needDb, h(async (req, res) => res.json(await monthlyReport(req))));

  app.get("/api/reports/monthly.csv", needDb, h(async (req, res) => {
    const r = await monthlyReport(req), L = [];
    L.push(csvLine(["AttendX Monthly Attendance Report", r.label])); L.push(csvLine(["Branch", r.department || "All"]));
    L.push(csvLine(["Late counted as", LATE_WEIGHT === 1 ? "attended (full day)" : LATE_WEIGHT + " of a day"])); L.push("");
    L.push(csvLine(["SUMMARY"])); const s = r.summary;
    L.push(csvLine(["Registered students", s.students])); L.push(csvLine(["Attendance days in month", s.attendance_days]));
    L.push(csvLine(["Present", s.present])); L.push(csvLine(["Absent", s.absent])); L.push(csvLine(["Late", s.late])); L.push(csvLine(["Overall attendance %", s.percentage == null ? "" : s.percentage])); L.push("");
    L.push(csvLine(["BRANCH-WISE"])); L.push(csvLine(["Branch", "Students", "Records", "Present", "Absent", "Late", "Attendance %"]));
    r.branches.forEach(b => L.push(csvLine([b.department, b.students, b.total, b.present, b.absent, b.late, b.percentage == null ? "" : b.percentage]))); L.push("");
    L.push(csvLine(["STUDENT-WISE"])); L.push(csvLine(["Roll No", "Name", "Branch", "Year", "Total days", "Present", "Absent", "Late", "Attendance %"]));
    r.students.forEach(x => L.push(csvLine([x.roll_no, x.name, x.department, x.year, x.total, x.present, x.absent, x.late, x.percentage == null ? "" : x.percentage]))); L.push("");
    L.push(csvLine(["DAY-WISE SUMMARY"])); L.push(csvLine(["Date", "Present", "Absent", "Late", "Total marked", "Attendance %"]));
    r.daily.forEach(d => L.push(csvLine([d.date, d.present, d.absent, d.late, d.total, d.percentage == null ? "" : d.percentage])));
    res.setHeader("Content-Type", "text/csv; charset=utf-8"); res.setHeader("Content-Disposition", 'attachment; filename="attendance-' + r.month + '.csv"');
    res.send("\uFEFF" + L.join("\r\n") + "\r\n");
  }));

  app.get("/api/reports/monthly.pdf", needDb, h(async (req, res) => {
    const r = await monthlyReport(req), s = r.summary;
    const blocks = [
      { type: "heading", text: "Summary" },
      { type: "kv", rows: [["Registered students", s.students], ["Attendance days in month", s.attendance_days], ["Present", s.present], ["Absent", s.absent], ["Late", s.late], ["Overall attendance", fp(s.percentage)],
        ["Late counted as", LATE_WEIGHT === 1 ? "attended (full day)" : LATE_WEIGHT + " of a day"]] },
      { type: "heading", text: "Branch-wise statistics" },
      { type: "table", headers: ["Branch", "Students", "Records", "Present", "Absent", "Late", "Attendance"], widths: [150, 60, 60, 60, 60, 50, 75], rows: r.branches.map(b => [b.department, b.students, b.total, b.present, b.absent, b.late, fp(b.percentage)]) },
      { type: "heading", text: "Student-wise attendance" },
      { type: "table", headers: ["Roll No", "Name", "Branch", "Days", "P", "A", "L", "Attendance"], widths: [62, 128, 118, 36, 32, 32, 32, 75], rows: r.students.map(x => [x.roll_no, x.name, x.department, x.total, x.present, x.absent, x.late, fp(x.percentage)]) },
      { type: "heading", text: "Day-wise summary" },
      { type: "table", headers: ["Date", "Present", "Absent", "Late", "Marked", "Attendance"], widths: [100, 80, 80, 80, 80, 95], rows: r.daily.map(d => [d.date, d.present, d.absent, d.late, d.total, fp(d.percentage)]) }];
    const pdf = buildPdf({ title: "Monthly Attendance Report - " + r.label, subtitle: "Branch: " + (r.department || "All") + "    |    Generated: " + new Date().toLocaleString("en-GB"), blocks });
    res.setHeader("Content-Type", "application/pdf"); res.setHeader("Content-Disposition", 'attachment; filename="attendance-' + r.month + '.pdf"'); res.send(pdf);
  }));

  /* ---------- 6: dashboard ---------- */
  app.get("/api/attendance/dashboard", needDb, h(async (req, res) => {
    const date = req.query.date ? must(str(req.query.date), "date") : ymd(new Date());
    const month = date.slice(0, 7), [mFrom, mTo] = monthRange(month);
    const total = num((await pool().query("select count(*) n from students")).rows[0].n);
    const first = (() => { const [y, m] = month.split("-").map(Number); const d = new Date(y, m - 1 - 5, 1); return ymd(d); })();
    const rows = (await pool().query("select attendance_date d, status, count(*) n from attendance where attendance_date >= $1 and attendance_date < $2 group by attendance_date, status order by attendance_date", [first, mTo])).rows;
    const all = (await pool().query("select " + SUMS.replace(/a\./g, "") + " from attendance")).rows[0];
    const today = { present: 0, absent: 0, late: 0 }, days = new Map(), months = new Map();
    for (const r of rows) {
      const k = r.status.toLowerCase(), n = num(r.n);
      if (r.d === date) today[k] += n;
      if (r.d >= mFrom && r.d < mTo) { const o = days.get(r.d) || { date: r.d, present: 0, absent: 0, late: 0 }; o[k] += n; days.set(r.d, o); }
      const mo = r.d.slice(0, 7), m = months.get(mo) || { month: mo, label: monthLabel(mo), total: 0, present: 0, absent: 0, late: 0 }; m[k] += n; m.total += n; months.set(mo, m);
    }
    today.unmarked = Math.max(0, total - today.present - today.absent - today.late);
    const o = fixStat(all), cur = months.get(month) || { total: 0, present: 0, absent: 0, late: 0 };
    res.json({ date, total_students: total, today, overall: { total: o.total, present: o.present, absent: o.absent, late: o.late, percentage: o.percentage }, late_weight: LATE_WEIGHT,
      month: { month, label: monthLabel(month), total: cur.total, present: cur.present, absent: cur.absent, late: cur.late, percentage: percentage(cur.present, cur.late, cur.total), days: [...days.values()] },
      trend: [...months.values()].sort((a, b) => a.month < b.month ? -1 : 1).map(m => ({ month: m.month, label: m.label.slice(0, 3), total: m.total, percentage: percentage(m.present, m.late, m.total) })) });
  }));
}

async function migrate(pool) {
  await pool.query(fs.readFileSync(path.join(__dirname, "migrations", "001_attendance.sql"), "utf8"));
}
module.exports = { mount, migrate, percentage, LATE_WEIGHT, STATUSES };
