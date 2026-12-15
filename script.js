/* Hope Foundation - front end (talks to server.js API) */
"use strict";
const TOKEN_KEY = "hopeAdminToken";
const $ = (id) => document.getElementById(id);

async function api(url, opts = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const res = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }
  });
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) { const err = new Error(data.error || "Something went wrong. Please try again."); err.status = res.status; throw err; }
  return data;
}
function say(el, text, isError) { el.textContent = text; el.classList.toggle("error", !!isError); }

/* Volunteer registration */
const volunteerForm = $("volunteerForm");
if (volunteerForm) {
  volunteerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!volunteerForm.reportValidity()) return;
    const msg = $("formMessage"), btn = volunteerForm.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      await api("/api/volunteers", { method: "POST", body: JSON.stringify({
        name: $("name").value, email: $("email").value, phone: $("phone").value,
        skills: $("skills").value, availability: $("availability").value,
        age: $("age").value, gender: $("gender").value, city: $("city").value, area: $("area").value,
        occupation: $("occupation").value, experience: $("experience").value,
        languages: $("languages").value, motivation: $("motivation").value, emergencyName: $("emergencyName").value, emergencyPhone: $("emergencyPhone").value
      }) });
      volunteerForm.reset();
      say(msg, "Thank you! Your registration has been submitted.", false);
    } catch (e) { say(msg, e.message, true); }
    btn.disabled = false;
  });
}

/* Admin login */
const loginForm = $("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const d = await api("/api/login", { method: "POST", body: JSON.stringify({ username: $("username").value.trim(), password: $("password").value }) });
      sessionStorage.setItem(TOKEN_KEY, d.token);
      window.location.href = "dashboard.html";
    } catch (e) { say($("loginMessage"), e.message, true); }
  });
}

/* Dashboard */
let volunteers = [];
function goLogin() { sessionStorage.removeItem(TOKEN_KEY); window.location.replace("admin.html"); }
async function loadDashboard() {
  try { volunteers = await api("/api/volunteers"); renderDashboard(); }
  catch (e) { if (e.status === 401) goLogin(); else alert(e.message); }
}
async function change(fn) {
  try { await fn(); await loadDashboard(); }
  catch (e) { if (e.status === 401) goLogin(); else alert(e.message); }
}
function renderDashboard() {
  const list = $("volunteerList");
  $("totalCount").textContent = volunteers.length;
  $("pendingCount").textContent = volunteers.filter(v => (v.status || "Pending") === "Pending").length;
  $("approvedCount").textContent = volunteers.filter(v => v.status === "Approved").length;
  $("rejectedCount").textContent = volunteers.filter(v => v.status === "Rejected").length;
  const q = ($("searchVolunteer").value || "").toLowerCase().trim();
  const rows = volunteers.filter(v => [v.name, v.email, v.phone, v.age, v.city, v.area, v.skills, v.availability, v.status].join(" ").toLowerCase().includes(q));
  list.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = 10; td.className = "empty-state";
    td.textContent = volunteers.length ? "No matching volunteers found." : "No registrations yet. Volunteer applications will appear here.";
    tr.appendChild(td); list.appendChild(tr); return;
  }
  rows.forEach(v => {
    const tr = document.createElement("tr");
    [v.name, v.email, v.phone, v.age, v.city, v.area, v.skills, v.availability].forEach(val => {
      const td = document.createElement("td"); td.textContent = val || "—"; tr.appendChild(td);
    });
    const sTd = document.createElement("td"), sel = document.createElement("select");
    sel.className = "status-select";
    ["Pending", "Approved", "Rejected"].forEach(s => { const o = document.createElement("option"); o.value = o.textContent = s; sel.appendChild(o); });
    sel.value = v.status || "Pending";
    sel.addEventListener("change", () => change(() => api("/api/volunteers/" + v.id, { method: "PATCH", body: JSON.stringify({ status: sel.value }) })));
    sTd.appendChild(sel); tr.appendChild(sTd);
    const aTd = document.createElement("td");
    const edit = document.createElement("button"); edit.className = "action-btn edit-btn"; edit.textContent = "Edit";
    edit.addEventListener("click", () => editVolunteer(v));
    const del = document.createElement("button"); del.className = "action-btn delete-btn"; del.textContent = "Delete";
    del.addEventListener("click", () => { if (confirm("Are you sure you want to delete this volunteer?")) change(() => api("/api/volunteers/" + v.id, { method: "DELETE" })); });
    const info = document.createElement("button"); info.className = "action-btn edit-btn"; info.textContent = "Details";
    info.addEventListener("click", () => alert([
      "Name: " + v.name, "Email: " + v.email, "Phone: " + v.phone, "Age: " + (v.age || "-"), "Gender: " + (v.gender || "-"),
      "City: " + (v.city || "-"), "Interest: " + (v.area || "-"), "Occupation: " + (v.occupation || "-"),
      "Languages spoken: " + (v.languages || "-"), "Why they volunteer: " + (v.motivation || "-"), "Skills: " + v.skills, "Experience: " + (v.experience || "-"), "Availability: " + v.availability,
      "Emergency contact: " + (v.emergencyName || "-") + " (" + (v.emergencyPhone || "-") + ")", "Registered: " + (v.submittedAt || "-").slice(0, 10)
    ].join("\n")));
    aTd.append(info, edit, del); tr.appendChild(aTd); list.appendChild(tr);
  });
}
function editVolunteer(v) {
  const name = prompt("Edit full name:", v.name); if (name === null) return;
  const email = prompt("Edit email address:", v.email); if (email === null) return;
  const phone = prompt("Edit phone number:", v.phone); if (phone === null) return;
  const skills = prompt("Edit skills:", v.skills); if (skills === null) return;
  const availability = prompt("Availability (Weekdays, Weekends, Both):", v.availability); if (availability === null) return;
  change(() => api("/api/volunteers/" + v.id, { method: "PATCH", body: JSON.stringify({ name, email, phone, skills, availability: availability.trim() }) }));
}
if ($("dashboardRoot")) {
  if (!sessionStorage.getItem(TOKEN_KEY)) goLogin(); else loadDashboard();
  $("searchVolunteer").addEventListener("input", renderDashboard);
  $("logoutButton").addEventListener("click", async () => { try { await api("/api/logout", { method: "POST" }); } catch (e) {} goLogin(); });
}

/* Mobile menu + footer year */
const menuToggle = $("menuToggle");
if (menuToggle) {
  menuToggle.addEventListener("click", () => { const open = $("mainNav").classList.toggle("open"); menuToggle.setAttribute("aria-expanded", String(open)); });
  document.querySelectorAll("#mainNav a").forEach(a => a.addEventListener("click", () => { $("mainNav").classList.remove("open"); menuToggle.setAttribute("aria-expanded", "false"); }));
}
if ($("year")) $("year").textContent = new Date().getFullYear();
