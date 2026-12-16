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
      api("/api/admin/events").then(function (events) {
        adm.textContent = "";
        events.sort(function (a, b) { return (a.archived ? 1 : 0) - (b.archived ? 1 : 0); });
        if (!events.length) { adm.textContent = "No events yet. Create one above."; return; }
        events.forEach(function (e) {
          var card = el("article", "event-card" + (e.archived ? " archived" : ""));
          card.appendChild(el("h3", null, (e.archived ? "[Archived] " : "") + e.title));
          card.appendChild(el("p", "event-meta", when(e) + " · " + e.place + " · " + e.taken + " of " + e.slots + " joined"));
          if (e.description) card.appendChild(el("p", null, e.description));
          var box = el("div", "panel-box"); box.hidden = true;
          var tools = el("div", "toolbar");
          tools.appendChild(btn("Volunteers & attendance", "button button-primary", function () { box.hidden = !box.hidden; if (!box.hidden) signups(e, box); }));
          tools.appendChild(btn(e.archived ? "Restore event" : "Archive event", "action-btn", function () {
            api("/api/events/" + e.id + "/archive", { method: "PATCH", body: JSON.stringify({ archived: !e.archived }) }).then(load).catch(function (err) { if (!guard(err)) alert(err.message); });
          }));
          tools.appendChild(btn("Delete permanently", "action-btn delete-btn", function () {
            if (!confirm("Delete permanently? This removes the event AND its attendance and hours from all reports. To keep the records, use Archive instead.")) return;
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
    /* Minimal .xlsx writer (no library): styled header, column widths, frozen header row */
    function buildXlsx(sheet, head, rows) {
      var enc = new TextEncoder();
      var esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ""); };
      var col = function (i) { return String.fromCharCode(65 + i); };
      var widths = head.map(function (h, i) { var m = String(h).length; rows.forEach(function (r) { m = Math.max(m, String(r[i] == null ? "" : r[i]).length); }); return Math.min(50, Math.max(12, m + 4)); });
      var cell = function (v, i, r, st) {
        var ref = col(i) + r;
        if (typeof v === "number" && isFinite(v)) return '<c r="' + ref + '" s="' + st + '"><v>' + v + "</v></c>";
        return '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + "</t></is></c>";
      };
      var sd = '<row r="1" ht="24" customHeight="1">' + head.map(function (h, i) { return cell(h, i, 1, 1); }).join("") + "</row>";
      rows.forEach(function (r, n) { sd += '<row r="' + (n + 2) + '">' + head.map(function (h, i) { return cell(r[i], i, n + 2, typeof r[i] === "number" ? 3 : 2); }).join("") + "</row>"; });
      var lastRef = col(head.length - 1) + (rows.length + 1);
      var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
        widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols><sheetData>" + sd + '</sheetData><autoFilter ref="A1:' + lastRef + '"/></worksheet>';
      var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F4C5C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD5E2DE"/></left><right style="thin"><color rgb="FFD5E2DE"/></right><top style="thin"><color rgb="FFD5E2DE"/></top><bottom style="thin"><color rgb="FFD5E2DE"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
      var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
      var files = [
        ["[Content_Types].xml", X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
        ["_rels/.rels", X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
        ["xl/workbook.xml", X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + esc(sheet) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
        ["xl/_rels/workbook.xml.rels", X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
        ["xl/styles.xml", styles],
        ["xl/worksheets/sheet1.xml", sheetXml]
      ];
      var T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
      var crc = function (b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
      var parts = [], central = [], offset = 0;
      var u16 = function (v) { return [v & 255, (v >>> 8) & 255]; }, u32 = function (v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; };
      files.forEach(function (f) {
        var name = enc.encode(f[0]), data = enc.encode(f[1]), sum = crc(data);
        var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(sum), u32(data.length), u32(data.length), u16(name.length), u16(0));
        parts.push(new Uint8Array(lh), name, data);
        central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(sum), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
        offset += lh.length + name.length + data.length;
      });
      var cdSize = 0; central.forEach(function (p) { cdSize += p.length; });
      var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
      return new Blob(parts.concat(central, [end]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    }
    function save(name, sheet, head, rows) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(buildXlsx(sheet, head, rows)); a.download = name; document.body.appendChild(a); a.click(); a.remove();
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
      $("csvVol").textContent = "Download volunteers Excel"; $("csvEv").textContent = "Download events Excel";
      $("csvVol").onclick = function () { save("volunteers.xlsx", "Volunteers", ["Name", "Email", "Status", "Events joined", "Events attended", "Hours"], vr); };
      $("csvEv").onclick = function () { save("events.xlsx", "Events", ["Event", "Date", "Place", "Joined", "Attended", "Hours"], er); };
    }).catch(function (err) { guard(err); });
    $("printBtn").onclick = function () { window.print(); };
  }
})();
