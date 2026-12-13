/* Hope Foundation - events, attendance and reports (uses api/$/say/goLogin from script.js) */
"use strict";
function mk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
const meta = (e) => `${e.date}${e.time ? " · " + e.time : ""} · ${e.place} · ${e.taken ?? e.signed}/${e.slots} joined`;

/* ---- Public events + sign-up ---- */
if ($("eventList")) {
  api("/api/events").then(list => {
    const box = $("eventList"); box.replaceChildren();
    if (!list.length) { box.textContent = "No upcoming events yet. Please check back soon."; return; }
    list.forEach(e => {
      const card = mk("article", "event-card"), row = mk("div", "event-row"), msg = mk("p", "form-message");
      const inp = mk("input"); inp.type = "email"; inp.placeholder = "Your registered email"; inp.setAttribute("aria-label", "Registered email");
      const btn = mk("button", "button button-primary", "Join event");
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try { await api(`/api/events/${e.id}/signup`, { method: "POST", body: JSON.stringify({ email: inp.value }) }); say(msg, "You are signed up. Thank you!", false); inp.value = ""; }
        catch (err) { say(msg, err.message, true); }
        btn.disabled = false;
      });
      row.append(inp, btn);
      card.append(mk("h3", "", e.title), mk("p", "event-meta", meta(e)), mk("p", "", e.description || ""), row, msg);
      box.appendChild(card);
    });
  }).catch(() => { $("eventList").textContent = "Could not load events."; });
}

/* ---- Admin: events + attendance ---- */
async function loadAdminEvents() {
  const box = $("adminEvents");
  try {
    const list = await api("/api/events");
    box.replaceChildren();
    if (!list.length) { box.textContent = "No events yet. Create the first one above."; return; }
    list.forEach(e => {
      const card = mk("article", "event-card"), bar = mk("div", "toolbar"), panel = mk("div", "panel-box"); panel.hidden = true;
      const open = mk("button", "action-btn edit-btn", "Attendance"), del = mk("button", "action-btn delete-btn", "Delete event");
      open.addEventListener("click", async () => { if (panel.hidden) { await showSignups(e, panel); panel.hidden = false; } else panel.hidden = true; });
      del.addEventListener("click", async () => {
        if (!confirm("Delete this event and its attendance records?")) return;
        try { await api("/api/events/" + e.id, { method: "DELETE" }); loadAdminEvents(); } catch (er) { if (er.status === 401) goLogin(); else alert(er.message); }
      });
      bar.append(open, del);
      card.append(mk("h3", "", e.title), mk("p", "event-meta", meta(e)), bar, panel);
      box.appendChild(card);
    });
  } catch (er) { if (er.status === 401) goLogin(); else box.textContent = er.message; }
}
async function showSignups(e, panel) {
  try {
    const rows = await api(`/api/events/${e.id}/signups`);
    panel.replaceChildren();
    if (!rows.length) { panel.textContent = "No volunteers have joined yet."; return; }
    const wrap = mk("div", "table-scroll"), table = mk("table"), head = mk("tr");
    ["Volunteer", "Phone", "Attended", "Hours", ""].forEach(h => head.appendChild(mk("th", "", h)));
    table.appendChild(head);
    rows.forEach(r => {
      const tr = mk("tr"), chk = mk("input"), hrs = mk("input"), save = mk("button", "action-btn edit-btn", "Save"), note = mk("span", "", "");
      chk.type = "checkbox"; chk.checked = r.attended; hrs.type = "number"; hrs.min = "0"; hrs.max = "24"; hrs.step = "0.5"; hrs.value = r.hours || 0;
      save.addEventListener("click", async () => {
        try { await api(`/api/events/${e.id}/attendance`, { method: "PATCH", body: JSON.stringify({ volunteerId: r.volunteerId, attended: chk.checked, hours: hrs.value || 0 }) }); note.textContent = " Saved"; }
        catch (er) { if (er.status === 401) goLogin(); else note.textContent = " " + er.message; }
      });
      const a = mk("td"), b = mk("td"), c = mk("td"), d = mk("td"), f = mk("td");
      a.textContent = r.name; b.textContent = r.phone; c.appendChild(chk); d.appendChild(hrs); f.append(save, note);
      tr.append(a, b, c, d, f); table.appendChild(tr);
    });
    wrap.appendChild(table); panel.appendChild(wrap);
  } catch (er) { if (er.status === 401) goLogin(); else panel.textContent = er.message; }
}
if ($("adminRoot")) {
  if (!sessionStorage.getItem(TOKEN_KEY)) goLogin(); else loadAdminEvents();
  $("logoutButton").addEventListener("click", async () => { try { await api("/api/logout", { method: "POST" }); } catch (e) {} goLogin(); });
  $("eventForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    try {
      await api("/api/events", { method: "POST", body: JSON.stringify({ title: $("evTitle").value, date: $("evDate").value, time: $("evTime").value, place: $("evPlace").value, slots: $("evSlots").value, description: $("evDesc").value }) });
      $("eventForm").reset(); say($("evMessage"), "Event created.", false); loadAdminEvents();
    } catch (e) { if (e.status === 401) goLogin(); else say($("evMessage"), e.message, true); }
  });
}

/* ---- Report ---- */
function csvCell(c) { let t = String(c ?? ""); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }
function downloadCsv(name, rows) {
  const blob = new Blob([rows.map(r => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
  const a = mk("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
function fillTable(id, rows) { const tb = $(id); tb.replaceChildren(); rows.forEach(r => { const tr = mk("tr"); r.forEach(v => tr.appendChild(mk("td", "", v))); tb.appendChild(tr); }); }
if ($("reportRoot")) {
  if (!sessionStorage.getItem(TOKEN_KEY)) goLogin();
  else api("/api/report").then(r => {
    const t = r.totals;
    $("rVol").textContent = t.volunteers; $("rApproved").textContent = t.approved; $("rEvents").textContent = t.events; $("rHours").textContent = t.hours;
    const rate = t.signups ? Math.round(100 * t.attended / t.signups) + "%" : "0%"; $("rRate").textContent = rate;
    const pv = r.perVolunteer.map(v => [v.name, v.email, v.status, v.signed, v.attended, v.hours]);
    const pe = r.perEvent.map(e => [e.title, e.date, e.place, `${e.signed}/${e.slots}`, e.attended, e.hours]);
    fillTable("volRows", pv); fillTable("evRows", pe);
    $("csvVol").addEventListener("click", () => downloadCsv("volunteer-report.csv", [["Name", "Email", "Status", "Events joined", "Events attended", "Hours"], ...pv]));
    $("csvEv").addEventListener("click", () => downloadCsv("event-report.csv", [["Event", "Date", "Place", "Joined/Slots", "Attended", "Hours"], ...pe]));
    $("printBtn").addEventListener("click", () => window.print());
  }).catch(e => { if (e.status === 401) goLogin(); else alert(e.message); });
}
