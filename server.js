"use strict";
const path = require("path"), fs = require("fs"), express = require("express");
const ENV = path.join(__dirname, ".env");
require("dotenv").config({ path: ENV });
const { Pool, types } = require("pg");
types.setTypeParser(1082, v => v); // keep DATE columns as plain "YYYY-MM-DD" text (no time-zone shifts)
const attendance = require("./attendance");

const PORT = process.env.PORT || 3000;
const S = { pool: null, host: "", db: "", error: "" };
const DEPTS = ["Computer Science", "Information Technology", "Electronics", "Mechanical", "Civil"];
const DEMO = [
  ["CS2024001", "Aarav Sharma", "aarav.sharma@college.edu", "9876500001", "Computer Science", 2],
  ["CS2024002", "Ananya Verma", "ananya.verma@college.edu", "9876500002", "Computer Science", 2],
  ["IT2024001", "Mohammad Aman", "mohammad.aman@college.edu", "9876500003", "Information Technology", 3],
  ["IT2024002", "Priya Singh", "priya.singh@college.edu", "9876500004", "Information Technology", 1],
  ["EC2024001", "Rohan Gupta", "rohan.gupta@college.edu", "9876500005", "Electronics", 3],
  ["EC2024002", "Sneha Kapoor", "sneha.kapoor@college.edu", "9876500006", "Electronics", 4],
  ["ME2024001", "Zoya Khan", "zoya.khan@college.edu", "9876500007", "Mechanical", 2],
  ["ME2024002", "Karan Mehta", "karan.mehta@college.edu", "9876500008", "Mechanical", 1],
  ["CE2024001", "Ishita Jain", "ishita.jain@college.edu", "9876500009", "Civil", 4],
  ["CS2024003", "Vikram Yadav", "vikram.yadav@college.edu", "9876500010", "Computer Science", 3]
];

/* ---------- database connection ---------- */
const cleanUrl = raw => String(raw || "").trim().replace(/^psql\s+/i, "").replace(/^['"]|['"]$/g, "").trim();
function makeConfig(url) {
  const u = new URL(url);
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error("bad protocol");
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  const noSsl = local || u.searchParams.get("sslmode") === "disable";
  return {
    host: u.hostname, port: +u.port || 5432, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || "postgres",
    ssl: noSsl ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000, idleTimeoutMillis: 30000, max: 5
  };
}
function friendly(e) {
  const m = String((e && e.message) || e);
  if (e && e.code === "ENOTFOUND") return "Can't find the database server. Check the host name in your connection string.";
  if ((e && ["ECONNREFUSED", "ETIMEDOUT", "EHOSTUNREACH", "ECONNRESET"].includes(e.code)) || /timeout|timed out/i.test(m))
    return "Can't reach the database. Check your internet, and that the database allows public connections (AWS RDS: Public access = Yes and the Security Group allows port 5432).";
  if (e && e.code === "28P01") return "Wrong username or password in the connection string.";
  if (e && e.code === "3D000") return "That database name does not exist on the server.";
  if (e && e.code === "28000") return "The server refused this login. Check the user name and SSL settings.";
  return m;
}
async function connect(raw) {
  const url = cleanUrl(raw);
  if (!url) throw new Error("Paste your database connection string first.");
  let cfg;
  try { cfg = makeConfig(url); } catch (e) { throw new Error("That doesn't look like a valid connection string. It must start with postgresql://"); }
  const pool = new Pool(cfg);
  pool.on("error", e => console.error("Database connection error:", e.message));
  try {
    await pool.query("select 1");
    const ex = await pool.query("select to_regclass('public.students') as t");
    const fresh = !ex.rows[0].t;
    await pool.query(`create table if not exists students (
      id serial primary key, roll_no varchar(30) unique not null, name varchar(100) not null,
      email varchar(120), phone varchar(20), department varchar(60) not null, year int not null check (year between 1 and 4),
      created_at timestamptz not null default now())`);
    await attendance.migrate(pool); // creates the attendance table if it is missing (never touches students)
    if (fresh) await insertDemo(pool);
  } catch (e) { pool.end().catch(() => {}); throw new Error(friendly(e)); }
  if (S.pool) S.pool.end().catch(() => {});
  S.pool = pool; S.host = cfg.host; S.db = cfg.database; S.error = "";
  console.log("Connected to cloud database:", cfg.host, "/", cfg.database);
}
async function insertDemo(pool) {
  let n = 0;
  for (const d of DEMO) {
    const r = await pool.query("insert into students(roll_no,name,email,phone,department,year) values($1,$2,$3,$4,$5,$6) on conflict (roll_no) do nothing", d);
    n += r.rowCount;
  }
  return n;
}

/* ---------- web server ---------- */
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
const bad = m => { const e = new Error(m); e.status = 400; throw e; };
const h = fn => (req, res) => fn(req, res).catch(e => {
  if (e.status) return res.status(e.status).json({ error: e.message });
  if (e.code === "23505") return res.status(409).json({ error: "A student with this roll number already exists." });
  console.error("Request failed:", e.message);
  res.status(503).json({ error: friendly(e), code: "DB_ERROR" });
});
const needDb = (req, res, next) => S.pool ? next() : res.status(503).json({ error: S.error || "The database is not connected yet.", code: "NO_DB" });
const str = v => String(v == null ? "" : v).trim();
function check(b) {
  const v = { roll_no: str(b.roll_no), name: str(b.name), email: str(b.email), phone: str(b.phone), department: str(b.department), year: parseInt(b.year, 10) };
  if (!v.roll_no || !v.name) bad("Name and roll number are required.");
  if (v.roll_no.length > 30 || v.name.length > 100) bad("Name or roll number is too long.");
  if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) bad("Enter a valid email address.");
  if (v.phone && !/^[0-9+\-\s]{7,15}$/.test(v.phone)) bad("Enter a valid phone number (7-15 digits).");
  if (!DEPTS.includes(v.department)) bad("Choose a department.");
  if (!(v.year >= 1 && v.year <= 4)) bad("Year must be between 1 and 4.");
  return [v.roll_no, v.name, v.email, v.phone, v.department, v.year];
}

app.get("/api/status", (req, res) => res.json({
  configured: !!(S.pool || process.env.DATABASE_URL), connected: !!S.pool, host: S.host, database: S.db, error: S.error
}));
app.post("/api/config", h(async (req, res) => {
  const url = cleanUrl(req.body && req.body.url);
  await connect(url).catch(e => { e.status = 400; throw e; });
  fs.writeFileSync(ENV, 'DATABASE_URL="' + url.replace(/"/g, "") + '"\n');
  res.json({ ok: true, host: S.host, database: S.db });
}));
app.get("/api/stats", needDb, h(async (req, res) => {
  const t = (await S.pool.query("select count(*)::int total, count(*) filter (where created_at > now() - interval '7 days')::int recent from students")).rows[0];
  const d = (await S.pool.query("select department, count(*)::int n from students group by department order by n desc")).rows;
  const r = (await S.pool.query("select * from students order by created_at desc, id desc limit 5")).rows;
  res.json({ total: t.total, recent: t.recent, departments: d, latest: r });
}));
app.get("/api/students", needDb, h(async (req, res) => {
  const q = str(req.query.q);
  const r = q
    ? await S.pool.query("select * from students where name ilike $1 or roll_no ilike $1 or email ilike $1 or department ilike $1 order by name limit 1000", ["%" + q + "%"])
    : await S.pool.query("select * from students order by name limit 1000");
  res.json(r.rows);
}));
app.post("/api/students", needDb, h(async (req, res) => {
  const r = await S.pool.query("insert into students(roll_no,name,email,phone,department,year) values($1,$2,$3,$4,$5,$6) returning *", check(req.body || {}));
  res.status(201).json(r.rows[0]);
}));
app.put("/api/students/:id", needDb, h(async (req, res) => {
  const id = parseInt(req.params.id, 10); if (!id) bad("Invalid student.");
  const r = await S.pool.query("update students set roll_no=$1,name=$2,email=$3,phone=$4,department=$5,year=$6 where id=$7 returning *", [...check(req.body || {}), id]);
  if (!r.rowCount) { const e = new Error("Student not found (maybe already deleted)."); e.status = 404; throw e; }
  res.json(r.rows[0]);
}));
app.delete("/api/students/:id", needDb, h(async (req, res) => {
  const id = parseInt(req.params.id, 10); if (!id) bad("Invalid student.");
  const r = await S.pool.query("delete from students where id=$1", [id]);
  if (!r.rowCount) { const e = new Error("Student not found (maybe already deleted)."); e.status = 404; throw e; }
  res.json({ ok: true });
}));
app.post("/api/demo", needDb, h(async (req, res) => res.json({ added: await insertDemo(S.pool) })));

attendance.mount(app, { pool: () => S.pool, needDb, h, bad, str });

const server = app.listen(PORT, "127.0.0.1", () => {
  console.log("\n  Student Database System is running.");
  console.log("  Open:  http://localhost:" + PORT + "\n  (Keep this window open. Close it to stop the app.)\n");
});
server.on("error", e => {
  console.error(e.code === "EADDRINUSE" ? "\nThe app is already running (port " + PORT + " is busy). Close the other black window first." : e.message);
  process.exit(1);
});
if (process.env.DATABASE_URL) connect(process.env.DATABASE_URL).catch(e => { S.error = e.message; console.error("Could not connect to the database:", e.message); });
else console.log("  No database set up yet - the web page will ask you for the connection string.");
