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

const EFILE = path.join(DATA_DIR, "events.json");
const FILES = { volunteers: FILE, events: EFILE };
const cache = {};
let col = null; // MongoDB collection when MONGODB_URI is set
const loadFile = (k) => { try { const d = JSON.parse(fs.readFileSync(FILES[k], "utf8")); return Array.isArray(d) ? d : []; } catch { return []; } };
function save(k, v) {
  cache[k] = v;
  if (col) col.updateOne({ _id: k }, { $set: { data: v } }, { upsert: true }).catch(e => console.error("DB save failed:", e.message));
  else { fs.writeFileSync(FILES[k] + ".tmp", JSON.stringify(v, null, 2)); fs.renameSync(FILES[k] + ".tmp", FILES[k]); }
}
const read = () => cache.volunteers, write = (v) => save("volunteers", v);
const readE = () => cache.events, writeE = (v) => save("events", v);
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
  if (!partial || "age" in b) { o.age = parseInt(b.age, 10); if (!(o.age >= 16 && o.age <= 80)) return { error: "Age must be between 16 and 80." }; }
  if (!partial || "gender" in b) { o.gender = s(b.gender); if (!["Male", "Female", "Other", "Prefer not to say"].includes(o.gender)) return { error: "Choose a gender option." }; }
  if (!partial || "city" in b) { o.city = s(b.city); if (o.city.length < 2 || o.city.length > 60) return { error: "Enter your city or area." }; }
  if (!partial || "area" in b) { o.area = s(b.area); if (!["Education", "Healthcare", "Environment", "Food & Essentials Support", "Events & Fundraising", "Other"].includes(o.area)) return { error: "Choose an interest area." }; }
  if (!partial || "occupation" in b) { o.occupation = s(b.occupation); if (o.occupation.length > 80) return { error: "Occupation is too long (max 80)." }; }
  if (!partial || "experience" in b) { o.experience = s(b.experience); if (o.experience.length > 200) return { error: "Experience is too long (max 200)." }; }
  if (!partial || "emergencyName" in b) { o.emergencyName = s(b.emergencyName); if (o.emergencyName.length < 2 || o.emergencyName.length > 80) return { error: "Enter an emergency contact name." }; }
  if (!partial || "emergencyPhone" in b) { o.emergencyPhone = s(b.emergencyPhone); if (!/^[0-9+()\- ]{8,18}$/.test(o.emergencyPhone)) return { error: "Enter a valid emergency contact phone." }; }
  if (!partial || "languages" in b) { o.languages = s(b.languages); if (o.languages.length > 100) return { error: "Languages list is too long (max 100)." }; }
  if (!partial || "motivation" in b) { o.motivation = s(b.motivation); if (o.motivation.length > 300) return { error: "Reason is too long (max 300 characters)." }; }
  if ("status" in b) { o.status = s(b.status); if (!["Pending", "Approved", "Rejected"].includes(o.status)) return { error: "Invalid status." }; }
  return { value: o };
}


/* ---------- Email (Brevo HTTPS API; Render free blocks SMTP) ---------- */
const MAIL_KEY = process.env.BREVO_API_KEY, MAIL_FROM = process.env.MAIL_FROM, ADMIN_EMAIL = process.env.ADMIN_EMAIL || process.env.MAIL_FROM;
const ORG = "VolunteerHub";
async function sendMail(to, subject, text) {
  if (!MAIL_KEY || !MAIL_FROM || !to) { console.log("Email skipped (BREVO_API_KEY / MAIL_FROM not set):", subject); return; }
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": MAIL_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { name: ORG, email: MAIL_FROM }, to: [{ email: to }], subject, textContent: text })
    });
    if (!r.ok) console.error("Email failed:", r.status, (await r.text()).slice(0, 200));
    else console.log("Email accepted by Brevo:", subject);
  } catch (e) { console.error("Email error:", e.message); }
}
function mailNewVolunteer(v) {
  sendMail(ADMIN_EMAIL, "New volunteer registration", [
    "A new volunteer has registered and is waiting for approval.", "",
    "Name: " + v.name, "Email: " + v.email, "Phone: " + v.phone, "Age: " + (v.age || "-"), "City: " + (v.city || "-"),
    "Interest: " + (v.area || "-"), "Skills: " + v.skills, "Availability: " + v.availability, "",
    "Log in to the admin dashboard to approve or reject this registration."].join("\n"));
}
function mailEventSignup(v, e) {
  sendMail(ADMIN_EMAIL, "Volunteer joined an event", [
    v.name + " has joined an event.", "",
    "Event: " + e.title, "Date: " + e.date + (e.time ? " " + e.time : ""), "Place: " + e.place,
    "Volunteers joined: " + e.signups.length + " of " + e.slots, "",
    "Volunteer email: " + v.email, "Volunteer phone: " + v.phone].join("\n"));
}
async function mailNewEvent(e, siteUrl) {
  const approved = read().filter(v => v.status === "Approved");
  const urgent = /^\s*(urgent|emergency)\b/i.test(e.title);
  console.log("Event created - approved volunteers to email:", approved.length);
  // One at a time, so volunteers never see each other's addresses.
  for (const v of approved) {
    await sendMail(v.email, (urgent ? "" : "New event: ") + e.title, [
      "Hello " + v.name + ",", "", "A new volunteer event has been announced.", "",
      "Event: " + e.title, "Date: " + e.date + (e.time ? " " + e.time : ""), "Place: " + e.place,
      "Volunteer slots: " + e.slots, ...(e.description ? ["", e.description] : []), "",
      "To join, open " + siteUrl + " and enter your registered email under this event.", "",
      "The " + ORG + " Team"].join("\n"));
  }
}
function mailDecision(v, status) {
  if (status === "Approved") sendMail(v.email, "Your volunteer registration is approved", [
    "Hello " + v.name + ",", "", "Good news! Your volunteer registration with " + ORG + " has been APPROVED.",
    "You can now join upcoming events on our website using this email address.", "", "Thank you for offering your time.", "", "The " + ORG + " Team"].join("\n"));
  else if (status === "Rejected") sendMail(v.email, "Update on your volunteer registration", [
    "Hello " + v.name + ",", "", "Thank you for your interest in volunteering with " + ORG + ".",
    "After review, we are unable to approve your registration at this time.", "",
    "You are welcome to contact us if you would like to know more.", "", "The " + ORG + " Team"].join("\n"));
}

app.post("/api/volunteers", (req, res) => {
  const r = clean(req.body || {}, false);
  if (r.error) return res.status(400).json({ error: r.error });
  const list = read();
  if (list.some(v => v.email === r.value.email)) return res.status(409).json({ error: "This email address is already registered." });
  list.push({ id: crypto.randomUUID(), ...r.value, status: "Pending", submittedAt: new Date().toISOString() });
  write(list);
  mailNewVolunteer(list[list.length - 1]);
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
  const oldStatus = list[i].status;
  list[i] = { ...list[i], ...r.value }; write(list);
  if (r.value.status && r.value.status !== oldStatus) mailDecision(list[i], r.value.status);
  res.json(list[i]);
});
app.delete("/api/volunteers/:id", auth, (req, res) => { write(read().filter(v => v.id !== req.params.id)); res.json({ ok: true }); });


/* ---------- Events, attendance, reports ---------- */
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
const pub = (e) => ({ id: e.id, title: e.title, date: e.date, time: e.time, place: e.place, description: e.description, slots: e.slots, taken: e.signups.length, archived: !!e.archived });

app.get("/api/events", (req, res) => res.json([...readE()].filter(e => !e.archived).sort((a, b) => a.date.localeCompare(b.date)).map(pub)));
app.get("/api/admin/events", auth, (req, res) => res.json([...readE()].sort((a, b) => a.date.localeCompare(b.date)).map(pub)));
app.patch("/api/events/:id/archive", auth, (req, res) => {
  const list = readE(), e = list.find(x => x.id === req.params.id);
  if (!e) return res.status(404).json({ error: "Event not found." });
  e.archived = !!(req.body || {}).archived; writeE(list); res.json({ ok: true, archived: e.archived });
});
app.post("/api/events", auth, (req, res) => {
  const r = cleanEvent(req.body || {});
  if (r.error) return res.status(400).json({ error: r.error });
  const event = { id: crypto.randomUUID(), ...r.value, signups: [] };
  const list = readE(); list.push(event); writeE(list);
  mailNewEvent(event, process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || req.protocol + "://" + req.get("host"));
  res.status(201).json({ ok: true });
});
app.delete("/api/events/:id", auth, (req, res) => { writeE(readE().filter(e => e.id !== req.params.id)); res.json({ ok: true }); });

app.post("/api/events/:id/signup", (req, res) => {
  const email = String((req.body || {}).email || "").trim().toLowerCase();
  const list = readE(), e = list.find(x => x.id === req.params.id);
  if (!e || e.archived) return res.status(404).json({ error: "Event not found." });
  const v = read().find(x => x.email === email);
  if (!v) return res.status(404).json({ error: "No volunteer found with that email. Please register first." });
  if (v.status !== "Approved") return res.status(403).json({ error: "Your registration has not been approved yet." });
  if (e.signups.some(s => s.volunteerId === v.id)) return res.status(409).json({ error: "You have already joined this event." });
  if (e.signups.length >= e.slots) return res.status(409).json({ error: "Sorry, this event is full." });
  e.signups.push({ volunteerId: v.id, attended: false, hours: 0 }); writeE(list);
  mailEventSignup(v, e);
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

const PAGES = ["index.html", "admin.html", "dashboard.html", "admin-events.html", "report.html", "style.css", "home.css", "volunteers.svg", "script.js", "events.js", "urgent.js"];
app.get("/", (q, r) => r.sendFile(path.join(__dirname, "index.html")));
PAGES.forEach(f => app.get("/" + f, (q, r) => r.sendFile(path.join(__dirname, f))));
async function start() {
  if (process.env.MONGODB_URI) {
    const { MongoClient } = require("mongodb");
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    col = client.db("hope").collection("store");
    for (const k of Object.keys(FILES)) { const d = await col.findOne({ _id: k }); cache[k] = d && Array.isArray(d.data) ? d.data : []; }
    console.log("Connected to MongoDB - data is permanent.");
  } else {
    for (const k of Object.keys(FILES)) cache[k] = loadFile(k);
    console.log("MONGODB_URI not set - using local files (data is lost on free Render).");
  }
  app.listen(process.env.PORT || 3000, () => console.log("Hope Foundation running on port " + (process.env.PORT || 3000)));
}
start().catch(e => { console.error("Startup failed:", e.message); process.exit(1); });
