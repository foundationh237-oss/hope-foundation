/* Urgent events: any event whose title starts with "URGENT" or "EMERGENCY" gets a red alert banner and moves to the top. */
(function () {
  var RX = /^\s*(urgent|emergency)\b[\s:\-–—]*/i;
  var list = document.getElementById("eventList");
  if (!list) return;

  function mark() {
    var cards = Array.prototype.slice.call(list.querySelectorAll(".event-card"));
    var urgent = cards.filter(function (c) {
      var h = c.querySelector("h3,h4,strong");
      return h && RX.test(h.textContent);
    });
    obs.disconnect();
    urgent.slice().reverse().forEach(function (c) {
      c.classList.add("urgent");
      if (list.firstElementChild !== c && !c.dataset.moved) { list.insertBefore(c, list.firstElementChild); }
      c.dataset.moved = "1";
    });
    obs.observe(list, { childList: true });
  }
  var obs = new MutationObserver(mark);
  obs.observe(list, { childList: true });

  fetch("/api/events").then(function (r) { return r.json(); }).then(function (events) {
    var today = new Date().toISOString().slice(0, 10);
    var urgent = events.filter(function (e) { return RX.test(e.title) && e.date >= today; });
    if (!urgent.length) return;
    var box = document.createElement("div");
    box.className = "alert-banner";
    box.setAttribute("role", "alert");
    var tag = document.createElement("span");
    tag.className = "alert-tag";
    tag.textContent = "Urgent";
    box.appendChild(tag);
    urgent.forEach(function (e) {
      var p = document.createElement("p");
      var left = Math.max(0, e.slots - e.taken);
      p.textContent = e.title.replace(RX, "") + " · " + e.place + " · " + e.date + (e.time ? " " + e.time : "") + " · " + left + " place" + (left === 1 ? "" : "s") + " left";
      box.appendChild(p);
    });
    var a = document.createElement("a");
    a.href = "#eventList";
    a.className = "btn btn-gold";
    a.textContent = "Join below";
    box.appendChild(a);
    list.parentNode.insertBefore(box, list);
  }).catch(function () {});
})();
