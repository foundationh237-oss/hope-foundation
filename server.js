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

const PAGES = ["index.html", "admin.html", "dashboard.html", "style.css", "script.js"];
app.get("/", (q, r) => r.sendFile(path.join(__dirname, "index.html")));
PAGES.forEach(f => app.get("/" + f, (q, r) => r.sendFile(path.join(__dirname, f))));
app.listen(process.env.PORT || 3000, () => console.log("Hope Foundation running on port " + (process.env.PORT || 3000)));
