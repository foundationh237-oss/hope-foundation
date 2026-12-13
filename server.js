"use strict";
const express = require("express"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(DATA_DIR, "volunteers.json");
const ADMIN_USER = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASS = process.env.ADMIN_PASSWORD || "hope123"; // CHANGE via environment variable when deployed
fs.mkdirSync(DATA_DIR, { recursive: true });

const read = () => { try { const d = JSON.parse(fs.readFileSync(FILE, "utf8")); return Array.isArray(d) ? d : []; } catch { return []; } };
const write = (v) => { fs.writeFileSync(FILE + ".tmp", JSON.stringify(v, null, 2)); fs.renameSync(FILE + ".tmp", FILE); };
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(String(a)).digest(), crypto.createHash("sha256").update(String(b)).digest());

const sessions = new Map(), fails = new Map(), SESSION_MS = 8 * 3600e3;
function auth(req, res, next) {
  const t = (req.headers.authorization || "").replace("Bearer ", "");
  const exp = sessions.get(t);
  if (!exp || exp < Date.now()) { sessions.delete(t); return res.status(401).json({ error: "Please log in again." }); }
  req.token = t; next();
}

function clean(b, partial) {
  const s = (v) => String(v ?? "").trim();
  const o = {};
  if (!partial || "name" in b) { o.name = s(b.name); if (o.name.length < 2 || o.name.length > 80) return { error: "Enter a valid name (2-80 characters)." }; }
  if (!partial || "email" in b) { o.email = s(b.email).toLowerCase(); if (o.email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) return { error: "Enter a valid email address." }; }
  if (!partial || "phone" in b) { o.phone = s(b.phone); if (!/^[0-9+()\- ]{8,18}$/.test(o.phone)) return { error: "Enter a valid phone number." }; }
  if (!partial || "skills" in b) { o.skills = s(b.skills); if (!o.skills || o.skills.length > 160) return { error: "Enter your skills (max 160 characters)." }; }
  if (!partial || "availability" in b) { o.availability = s(b.availability); if (!["Weekdays", "Weekends", "Both"].includes(o.availability)) return { error: "Choose Weekdays, Weekends or Both." }; }
  if ("status" in b) { o.status = s(b.status); if (!["Pending", "Approved", "Rejected"].includes(o.status)) return { error: "Invalid status." }; }
  return { value: o };
}

app.post("/api/volunteers", (req, res) => {
  const r = clean(req.body || {}, false);
  if (r.error) return res.status(400).json({ error: r.error });
  const list = read();
  if (list.some(v => v.email === r.value.email)) return res.status(409).json({ error: "This email address is already registered." });
  list.push({ id: crypto.randomUUID(), ...r.value, status: "Pending", submittedAt: new Date().toISOString() });
  write(list);
  res.status(201).json({ ok: true });
});

app.post("/api/login", (req, res) => {
  const ip = req.ip, f = fails.get(ip) || { n: 0, until: 0 };
  if (f.until > Date.now()) return res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
  const { username = "", password = "" } = req.body || {};
  if (same(username, ADMIN_USER) && same(password, ADMIN_PASS)) {
    fails.delete(ip);
    const t = crypto.randomBytes(32).toString("hex");
    sessions.set(t, Date.now() + SESSION_MS);
    return res.json({ token: t });
  }
  f.n++; if (f.n >= 5) { f.n = 0; f.until = Date.now() + 10 * 60e3; }
  fails.set(ip, f);
  res.status(401).json({ error: "Incorrect username or password. Please try again." });
});
app.post("/api/logout", auth, (req, res) => { sessions.delete(req.token); res.json({ ok: true }); });

app.get("/api/volunteers", auth, (req, res) => res.json(read()));
app.patch("/api/volunteers/:id", auth, (req, res) => {
  const list = read(), i = list.findIndex(v => v.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: "Volunteer not found." });
  const r = clean(req.body || {}, true);
  if (r.error) return res.status(400).json({ error: r.error });
  if (r.value.email && list.some(v => v.id !== req.params.id && v.email === r.value.email)) return res.status(409).json({ error: "Another volunteer already uses that email." });
  list[i] = { ...list[i], ...r.value }; write(list); res.json(list[i]);
});
app.delete("/api/volunteers/:id", auth, (req, res) => { write(read().filter(v => v.id !== req.params.id)); res.json({ ok: true }); });


/* ---------- Events, attendance, reports ---------- */
const EFILE = path.join(DATA_DIR, "events.json");
const readE = () => { try { const d = JSON.parse(fs.readFileSync(EFILE, "utf8")); return Array.isArray(d) ? d : []; } catch { return []; } };
const writeE = (v) => { fs.writeFileSync(EFILE + ".tmp", JSON.stringify(v, null, 2)); fs.renameSync(EFILE + ".tmp", EFILE); };
function cleanEvent(b) {
  const s = (v) => String(v ?? "").trim();
  const o = { title: s(b.title), date: s(b.date), time: s(b.time).slice(0, 20), place: s(b.place), description: s(b.description), slots: parseInt(b.slots, 10) };
  if (o.title.length < 3 || o.title.length > 100) return { error: "Enter an event title (3-100 characters)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) return { error: "Choose a valid date." };
  if (o.place.length < 2 || o.place.length > 120) return { error: "Enter the event place." };
  if (o.description.length > 300) return { error: "Description is too long (max 300 characters)." };
  if (!Number.isInteger(o.slots) || o.slots < 1 || o.slots > 1000) return { error: "Slots must be between 1 and 1000." };
  return { value: o };
}
const pub = (e) => ({ id: e.id, title: e.title, date: e.date, time: e.time, place: e.place, description: e.description, slots: e.slots, taken: e.signups.length });

app.get("/api/events", (req, res) => res.json(readE().sort((a, b) => a.date.localeCompare(b.date)).map(pub)));
app.post("/api/events", auth, (req, res) => {
  const r = cleanEvent(req.body || {});
  if (r.error) return res.status(400).json({ error: r.error });
  const list = readE(); list.push({ id: crypto.randomUUID(), ...r.value, signups: [] }); writeE(list);
  res.status(201).json({ ok: true });
});
app.delete("/api/events/:id", auth, (req, res) => { writeE(readE().filter(e => e.id !== req.params.id)); res.json({ ok: true }); });

app.post("/api/events/:id/signup", (req, res) => {
  const email = String((req.body || {}).email || "").trim().toLowerCase();
  const list = readE(), e = list.find(x => x.id === req.params.id);
  if (!e) return res.status(404).json({ error: "Event not found." });
  const v = read().find(x => x.email === email);
  if (!v) return res.status(404).json({ error: "No volunteer found with that email. Please register first." });
  if (v.status !== "Approved") return res.status(403).json({ error: "Your registration has not been approved yet." });
  if (e.signups.some(s => s.volunteerId === v.id)) return res.status(409).json({ error: "You have already joined this event." });
  if (e.signups.length >= e.slots) return res.status(409).json({ error: "Sorry, this event is full." });
  e.signups.push({ volunteerId: v.id, attended: false, hours: 0 }); writeE(list);
  res.status(201).json({ ok: true });
});

app.get("/api/events/:id/signups", auth, (req, res) => {
  const e = readE().find(x => x.id === req.params.id);
  if (!e) return res.status(404).json({ error: "Event not found." });
  const vs = read();
  res.json(e.signups.map(s => { const v = vs.find(x => x.id === s.volunteerId); return v ? { ...s, name: v.name, phone: v.phone } : null; }).filter(Boolean));
});
app.patch("/api/events/:id/attendance", auth, (req, res) => {
  const list = readE(), e = list.find(x => x.id === req.params.id);
  const s = e && e.signups.find(x => x.volunteerId === (req.body || {}).volunteerId);
  if (!s) return res.status(404).json({ error: "Signup not found." });
  const h = Number(req.body.hours);
  s.attended = !!req.body.attended;
  s.hours = s.attended && h >= 0 && h <= 24 ? h : 0;
  writeE(list); res.json(s);
});

app.get("/api/report", auth, (req, res) => {
  const vs = read(), es = readE();
  const perVolunteer = vs.map(v => {
    let signed = 0, attended = 0, hours = 0;
    es.forEach(e => { const s = e.signups.find(x => x.volunteerId === v.id); if (s) { signed++; if (s.attended) { attended++; hours += s.hours || 0; } } });
    return { name: v.name, email: v.email, status: v.status || "Pending", signed, attended, hours };
  });
  const perEvent = es.map(e => ({ title: e.title, date: e.date, place: e.place, slots: e.slots, signed: e.signups.length,
    attended: e.signups.filter(s => s.attended).length, hours: e.signups.reduce((t, s) => t + (s.attended ? s.hours || 0 : 0), 0) }));
  res.json({
    totals: { volunteers: vs.length, approved: vs.filter(v => v.status === "Approved").length, events: es.length,
      signups: perEvent.reduce((t, e) => t + e.signed, 0), attended: perEvent.reduce((t, e) => t + e.attended, 0), hours: perEvent.reduce((t, e) => t + e.hours, 0) },
    perVolunteer, perEvent
  });
});

const PAGES = ["index.html", "admin.html", "dashboard.html", "admin-events.html", "report.html", "style.css", "script.js", "events.js"];
app.get("/", (q, r) => r.sendFile(path.join(__dirname, "index.html")));
PAGES.forEach(f => app.get("/" + f, (q, r) => r.sendFile(path.join(__dirname, f))));
app.listen(process.env.PORT || 3000, () => console.log("Hope Foundation running on port " + (process.env.PORT || 3000)));
