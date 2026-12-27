/* Gentle Start progress, and the filter of the Cookbook, the Drills and the Error Clinic. */
(function () {
  "use strict";
  const KEY = "rm-lessons", $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  let done = {}; try { done = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { /* private mode */ }
  const paint = () => $$("[data-lesson]").forEach((a) => { if (a.classList.contains("ls-done")) a.textContent = done[a.dataset.lesson] ? "Done ✓ (tap to undo)" : "I've done this lesson ✓"; else a.classList.toggle("done", !!done[a.dataset.lesson]); });
  $$(".ls-done").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.lesson; if (done[k]) delete done[k]; else done[k] = 1; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) { /* ignore */ } paint(); }));
  paint();
  const f = document.querySelector(".xfilter");
  if (f) {
    const items = $$(".xitem"), text = items.map((i) => i.textContent.toLowerCase()), title = items.map((i) => i.querySelector("summary").textContent.toLowerCase()), count = document.querySelector(".xcount");
    const run = () => {
      const q = f.value.trim().toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
      // an exact error code or a word in a title first; otherwise anywhere in the entry
      const inTitle = title.map((t) => q.every((w) => t.includes(w))), any = inTitle.some(Boolean);
      items.forEach((it, i) => { const ok = !q.length || (any ? inTitle[i] : q.every((w) => text[i].includes(w))); it.hidden = !ok; if (ok) n++; });
      $$("article h2").forEach((h) => { let e = h.nextElementSibling, some = false; while (e && e.tagName !== "H2") { if (e.classList.contains("xitem") && !e.hidden) some = true; e = e.nextElementSibling; } h.hidden = q.length > 0 && !some; });
      count.textContent = n + (n === 1 ? " entry" : " entries"); if (q.length && n === 1) items.find((i) => !i.hidden).open = true;
    };
    f.addEventListener("input", run);
  }
  const open = () => { const id = decodeURIComponent(location.hash.slice(1)); if (!id) return; const e = document.getElementById(id); if (e && e.classList.contains("xitem")) { e.open = true; e.scrollIntoView({ block: "start" }); } };
  addEventListener("hashchange", open); open();
})();
