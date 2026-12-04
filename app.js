(function () {
"use strict";
const DEPTS = ["Computer Science", "Information Technology", "Electronics", "Mechanical", "Civil"];
const $ = s => document.querySelector(s), view = $("#view");
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let tt; function toast(m, bad) { const t = $("#toast"); t.textContent = m; t.style.background = bad ? "#b91c1c" : "#111827"; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), bad ? 5000 : 2200); }

async function api(p, o) {
  o = o || {}; let r;
  try { r = await fetch("/api" + p, { method: o.method || "GET", headers: { "Content-Type": "application/json" }, body: o.body ? JSON.stringify(o.body) : undefined }); }
  catch (e) { throw new Error("Can't reach the app. Make sure the black start.bat window is still open."); }
  let d = {}; try { d = await r.json(); } catch (e) {}
  if (!r.ok) { const x = new Error(d.error || "Something went wrong."); x.code = d.code; throw x; }
  return d;
}

let status = {}, LIST = [], Q = "";
const head = (t, s) => "<h1>" + t + "</h1><p class='sub'>" + s + "</p>";
function setConn() { $("#conn").innerHTML = status.connected ? "<span class='ok'>● Connected</span><br>" + esc(status.host) : "<span style='color:var(--bad)'>● Not connected</span>"; }
function errCard(e) { view.innerHTML = "<div class='card empty'>❌ " + esc(e.message) + "<br><br><button class='btn' id='rt'>Try again</button> <a class='btn ghost' href='#database' style='text-decoration:none;display:inline-block'>Connection settings</a></div>"; $("#rt").onclick = route; }

async function boot() { try { status = await api("/status"); } catch (e) { status = { connected: false, error: e.message }; } setConn(); route(); }
function route() {
  const parts = (location.hash || "#dashboard").slice(1).split("/"), p = parts[0], arg = parts.slice(1).join("/"), page = pages[p] ? p : "dashboard";
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.p === (page === "history" ? "students" : page)));
  if (!status.connected && page !== "database") { pages.database(); return; }
  pages[page](arg); window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* ---------- modal ---------- */
let editId = null;
$("#mDept").innerHTML = DEPTS.map(d => "<option>" + d + "</option>").join("");
function openModal(s) {
  editId = s ? s.id : null; s = s || {};
  $("#mT").textContent = s.id ? "Edit student" : "Add new student";
  $("#mRoll").value = s.roll_no || ""; $("#mName").value = s.name || ""; $("#mEmail").value = s.email || ""; $("#mPhone").value = s.phone || "";
  $("#mDept").value = s.department || DEPTS[0]; $("#mYear").value = s.year || 1; $("#mErr").textContent = "";
  $("#modal").hidden = false; $("#mRoll").focus();
}
const closeModal = () => { $("#modal").hidden = true; };
$("#mCancel").onclick = closeModal;
$("#modal").onclick = e => { if (e.target.id === "modal") closeModal(); };
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });
$("#mSave").onclick = async () => {
  const b = { roll_no: $("#mRoll").value, name: $("#mName").value, email: $("#mEmail").value, phone: $("#mPhone").value, department: $("#mDept").value, year: $("#mYear").value };
  const btn = $("#mSave"); btn.disabled = true; btn.textContent = "Saving…"; $("#mErr").textContent = "";
  try {
    await api(editId ? "/students/" + editId : "/students", { method: editId ? "PUT" : "POST", body: b });
    closeModal(); toast(editId ? "Student updated in cloud database ✔" : "Student added to cloud database ✔"); route();
  } catch (e) { $("#mErr").textContent = e.message; }
  btn.disabled = false; btn.textContent = "Save";
};
async function del(id) {
  const s = LIST.find(x => x.id === id) || {};
  if (!confirm("Delete " + (s.name || "this student") + " from the database? This cannot be undone.")) return;
  try { await api("/students/" + id, { method: "DELETE" }); toast("Student deleted ✔"); load(); } catch (e) { toast(e.message, 1); }
}

/* ---------- pages ---------- */
const trow = s => "<tr><td>" + esc(s.roll_no) + "</td><td><b>" + esc(s.name) + "</b></td><td>" + esc(s.email) + "</td><td>" + esc(s.phone) + "</td><td>" + esc(s.department) + "</td><td>Year " + s.year + "</td>";
const pages = {
async dashboard() {
  view.innerHTML = "<div class='empty'>Loading from cloud database…</div>";
  try {
    const d = await api("/stats"), max = Math.max(1, ...d.departments.map(x => x.n));
    view.innerHTML = head("Dashboard", "Live data from your cloud-hosted PostgreSQL database") +
      "<div class='grid'><div class='card stat'><div class='n'>" + d.total + "</div><div class='l'>Total students</div></div>" +
      "<div class='card stat'><div class='n'>" + d.departments.length + "</div><div class='l'>Departments</div></div>" +
      "<div class='card stat'><div class='n'>" + d.recent + "</div><div class='l'>Added in last 7 days</div></div></div>" +
      "<div id='attdash'></div>" +
      "<div class='grid w'><div class='card'><b>Students by department</b><br><br>" + (d.departments.length ? d.departments.map(x => "<div style='margin-bottom:12px'><div style='display:flex;justify-content:space-between;font-size:13px'><span>" + esc(x.department) + "</span><b>" + x.n + "</b></div><div class='bar'><i style='width:" + x.n / max * 100 + "%'></i></div></div>").join("") : "<div class='empty'>No students yet</div>") + "</div>" +
      "<div class='card'><b>Recently added</b><div class='tw'><table><tbody>" + (d.latest.length ? d.latest.map(s => "<tr><td><b>" + esc(s.name) + "</b></td><td>" + esc(s.roll_no) + "</td><td>" + esc(s.department) + "</td></tr>").join("") : "<tr><td class='empty'>No students yet</td></tr>") + "</tbody></table></div></div></div>" +
      "<button class='btn' id='a'>+ Add new student</button> <a class='btn ghost' href='#students' style='text-decoration:none;display:inline-block'>View all students</a>";
    $("#a").onclick = () => openModal();
    if (ext.dashboardExtra) ext.dashboardExtra($("#attdash"));
  } catch (e) { errCard(e); }
},
students() {
  view.innerHTML = head("Students", "Manage all student records") +
    "<div class='row'><input id='q' placeholder='🔍 Search by name, roll number, email or department…' value='" + esc(Q) + "'><button class='btn' id='a'>+ Add student</button></div>" +
    "<div class='card tw'><table><thead><tr><th>Roll No</th><th>Name</th><th>Email</th><th>Phone</th><th>Department</th><th>Year</th><th>Actions</th></tr></thead><tbody id='tb'><tr><td colspan='7' class='empty'>Loading…</td></tr></tbody></table></div><p class='sub' id='cnt' style='margin-top:12px'></p>";
  let t; $("#q").oninput = e => { Q = e.target.value; clearTimeout(t); t = setTimeout(load, 250); };
  $("#a").onclick = () => openModal(); load();
},
database() {
  const c = status.connected;
  view.innerHTML = head("Database Connection", "Your cloud PostgreSQL database") +
    (c ? "<div class='card' style='margin-bottom:16px'><table><tbody><tr><th>Status</th><td class='ok'>● Connected</td></tr><tr><th>Server</th><td>" + esc(status.host) + "</td></tr><tr><th>Database</th><td>" + esc(status.database) + "</td></tr><tr><th>Table</th><td>students</td></tr></tbody></table><br>" +
      "<button class='btn' id='test'>Test connection</button> <button class='btn ghost' id='demo'>Load demo students</button> <button class='btn ghost' id='chg'>Change connection</button></div>" : "") +
    (!c && status.error ? "<div class='note'>❌ " + esc(status.error) + "</div>" : "") +
    "<div class='card' id='cf' " + (c ? "hidden" : "") + "><h2>Connect your database</h2><ol><li>Open your cloud PostgreSQL dashboard (Neon, AWS RDS, Google Cloud SQL, Supabase…).</li><li>Copy the <b>connection string</b> (it starts with <code>postgresql://</code>).</li><li>Paste it below and click Connect.</li></ol>" +
    "<textarea id='url' rows='3' placeholder='postgresql://user:password@host:5432/dbname?sslmode=require'></textarea><div class='err' id='ue'></div><br><button class='btn' id='go'>Connect &amp; save</button></div>";
  if (c) {
    $("#chg").onclick = () => { $("#cf").hidden = false; $("#url").focus(); };
    $("#test").onclick = async () => { try { await api("/stats"); toast("Connection is working ✔"); } catch (e) { toast(e.message, 1); } };
    $("#demo").onclick = async () => { try { const r = await api("/demo", { method: "POST" }); toast(r.added + " demo student(s) added ✔"); } catch (e) { toast(e.message, 1); } };
  }
  $("#go").onclick = async () => {
    const b = $("#go"); b.disabled = true; b.textContent = "Connecting…"; $("#ue").textContent = "";
    try { await api("/config", { method: "POST", body: { url: $("#url").value } }); status = await api("/status"); setConn(); toast("Connected to cloud database ✔"); location.hash = "#dashboard"; route(); }
    catch (e) { $("#ue").textContent = e.message; }
    b.disabled = false; b.textContent = "Connect & save";
  };
}};
/* attendance module (public/attendance.js) adds: attendance, history, reports pages + dashboard widgets */
const ext = window.AttendXExt ? window.AttendXExt({ api, view, esc, toast, head, $, errCard, DEPTS }) : {};
Object.assign(pages, { attendance: ext.attendance, history: ext.history, reports: ext.reports });
async function load() {
  try {
    LIST = await api("/students?q=" + encodeURIComponent(Q));
    $("#tb").innerHTML = LIST.length ? LIST.map(s => trow(s) + "<td><a class='btn ghost sm' href='#history/" + s.id + "' style='text-decoration:none;display:inline-block'>History</a> <button class='btn ghost sm' data-e='" + s.id + "'>Edit</button> <button class='btn red sm' data-d='" + s.id + "'>Delete</button></td></tr>").join("") : "<tr><td colspan='7' class='empty'>" + (Q ? "No students match your search." : "No students yet. Click “Add student”.") + "</td></tr>";
    $("#cnt").textContent = LIST.length + " student" + (LIST.length === 1 ? "" : "s") + (Q ? " found" : " in database");
    document.querySelectorAll("[data-e]").forEach(b => b.onclick = () => openModal(LIST.find(s => s.id === +b.dataset.e)));
    document.querySelectorAll("[data-d]").forEach(b => b.onclick = () => del(+b.dataset.d));
  } catch (e) { const tb = $("#tb"); if (tb) tb.innerHTML = "<tr><td colspan='7' class='empty'>❌ " + esc(e.message) + "</td></tr>"; }
}
boot();
})();
