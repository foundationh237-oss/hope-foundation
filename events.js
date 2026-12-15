/* VolunteerHub - events, attendance and reports (uses api(), say(), $, goLogin from script.js) */
"use strict";
(function () {
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, fn) { var b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function when(e) { return e.date + (e.time ? " at " + e.time : ""); }
  function guard(err) { if (err && err.status === 401) { goLogin(); return true; } return false; }

  /* ---------- Public site: upcoming events ---------- */
  var pub = $("eventList");
  if (pub) {
    api("/api/events").then(function (events) {
      var today = new Date().toISOString().slice(0, 10);
      var upcoming = events.filter(function (e) { return e.date >= today; });
      pub.textContent = "";
      if (!upcoming.length) { pub.textContent = "No upcoming events yet. Please check back soon."; return; }
      upcoming.forEach(function (e) {
        var card = el("article", "event-card");
        card.appendChild(el("h3", null, e.title));
        card.appendChild(el("p", "event-meta", when(e) + " · " + e.place + " · " + e.taken + " of " + e.slots + " places taken"));
        if (e.description) card.appendChild(el("p", null, e.description));
        var full = e.taken >= e.slots;
        var row = el("div", "event-row");
        var email = el("input"); email.type = "email"; email.placeholder = "Your registered email"; email.setAttribute("aria-label", "Your registered email");
        var msg = el("p", "form-message"); msg.setAttribute("role", "status");
        var join = btn(full ? "Event full" : "Join this event", "btn btn-dark", function () {
          if (!email.value.trim()) { say(msg, "Please enter your registered email.", true); return; }
          join.disabled = true;
          api("/api/events/" + e.id + "/signup", { method: "POST", body: JSON.stringify({ email: email.value }) })
            .then(function () { say(msg, "You have joined this event. Thank you!"); email.value = ""; })
            .catch(function (err) { say(msg, err.message, true); })
            .then(function () { join.disabled = full; });
        });
        join.disabled = full;
        row.appendChild(email); row.appendChild(join);
        card.appendChild(row); card.appendChild(msg);
        pub.appendChild(card);
      });
    }).catch(function () { pub.textContent = "Events could not be loaded right now."; });
  }

  /* ---------- Admin: create events, mark attendance ---------- */
  var adm = $("adminEvents");
  if (adm) {
    if (!sessionStorage.getItem(TOKEN_KEY)) { goLogin(); return; }
    var lo = $("logoutButton");
    if (lo) lo.addEventListener("click", function () { api("/api/logout", { method: "POST" }).catch(function () {}).then(goLogin); });

    var form = $("eventForm"), fm = $("evMessage");
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      api("/api/events", { method: "POST", body: JSON.stringify({ title: $("evTitle").value, date: $("evDate").value, time: $("evTime").value, place: $("evPlace").value, slots: $("evSlots").value, description: $("evDesc").value }) })
        .then(function () { say(fm, "Event created."); form.reset(); $("evSlots").value = 10; load(); })
        .catch(function (err) { if (!guard(err)) say(fm, err.message, true); });
    });

    function signups(e, box) {
      box.textContent = "Loading...";
      api("/api/events/" + e.id + "/signups").then(function (list) {
        box.textContent = "";
        if (!list.length) { box.textContent = "No volunteers have joined yet."; return; }
        list.forEach(function (s) {
          var row = el("div", "event-row");
          row.appendChild(el("strong", null, s.name + " (" + s.phone + ")"));
          var chk = el("input"); chk.type = "checkbox"; chk.checked = !!s.attended; chk.style.width = "auto"; chk.setAttribute("aria-label", "Attended");
          var hrs = el("input"); hrs.type = "number"; hrs.min = 0; hrs.max = 24; hrs.step = "0.5"; hrs.value = s.hours || 0; hrs.style.width = "80px"; hrs.setAttribute("aria-label", "Hours");
          var save = btn("Save", "action-btn", function () {
            api("/api/events/" + e.id + "/attendance", { method: "PATCH", body: JSON.stringify({ volunteerId: s.volunteerId, attended: chk.checked, hours: hrs.value }) })
              .then(function () { save.textContent = "Saved"; setTimeout(function () { save.textContent = "Save"; }, 1500); })
              .catch(function (err) { if (!guard(err)) alert(err.message); });
          });
          row.appendChild(el("span", null, "Attended")); row.appendChild(chk);
          row.appendChild(el("span", null, "Hours")); row.appendChild(hrs); row.appendChild(save);
          box.appendChild(row);
        });
      }).catch(function (err) { if (!guard(err)) box.textContent = err.message; });
    }

    function load() {
      api("/api/events").then(function (events) {
        adm.textContent = "";
        if (!events.length) { adm.textContent = "No events yet. Create one above."; return; }
        events.forEach(function (e) {
          var card = el("article", "event-card");
          card.appendChild(el("h3", null, e.title));
          card.appendChild(el("p", "event-meta", when(e) + " · " + e.place + " · " + e.taken + " of " + e.slots + " joined"));
          if (e.description) card.appendChild(el("p", null, e.description));
          var box = el("div", "panel-box"); box.hidden = true;
          var tools = el("div", "toolbar");
          tools.appendChild(btn("Volunteers & attendance", "button button-primary", function () { box.hidden = !box.hidden; if (!box.hidden) signups(e, box); }));
          tools.appendChild(btn("Delete event", "action-btn delete-btn", function () {
            if (!confirm("Delete this event and its attendance records?")) return;
            api("/api/events/" + e.id, { method: "DELETE" }).then(load).catch(function (err) { if (!guard(err)) alert(err.message); });
          }));
          card.appendChild(tools); card.appendChild(box); adm.appendChild(card);
        });
      }).catch(function (err) { if (!guard(err)) adm.textContent = err.message; });
    }
    load();
  }

  /* ---------- Admin: report ---------- */
  var rep = $("reportRoot");
  if (rep) {
    if (!sessionStorage.getItem(TOKEN_KEY)) { goLogin(); return; }
    function csv(name, head, rows) {
      var safe = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      var text = [head].concat(rows).map(function (r) { return r.map(safe).join(","); }).join("\r\n");
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = name; a.click();
    }
    function fill(tbody, rows) {
      tbody.textContent = "";
      if (!rows.length) { var tr = el("tr"), td = el("td", "empty-state", "Nothing to show yet."); td.colSpan = 6; tr.appendChild(td); tbody.appendChild(tr); return; }
      rows.forEach(function (r) { var tr = el("tr"); r.forEach(function (c) { tr.appendChild(el("td", null, c)); }); tbody.appendChild(tr); });
    }
    api("/api/report").then(function (d) {
      var t = d.totals;
      $("rVol").textContent = t.volunteers; $("rApproved").textContent = t.approved; $("rEvents").textContent = t.events;
      $("rRate").textContent = (t.signups ? Math.round(t.attended / t.signups * 100) : 0) + "%"; $("rHours").textContent = t.hours;
      var vr = d.perVolunteer.map(function (v) { return [v.name, v.email, v.status, v.signed, v.attended, v.hours]; });
      var er = d.perEvent.map(function (e) { return [e.title, e.date, e.place, e.signed, e.attended, e.hours]; });
      fill($("volRows"), vr); fill($("evRows"), er);
      $("csvVol").onclick = function () { csv("volunteers.csv", ["Name", "Email", "Status", "Events joined", "Events attended", "Hours"], vr); };
      $("csvEv").onclick = function () { csv("events.csv", ["Event", "Date", "Place", "Joined", "Attended", "Hours"], er); };
    }).catch(function (err) { guard(err); });
    $("printBtn").onclick = function () { window.print(); };
  }
})();
