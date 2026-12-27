/* Rust Mastery – front-end application.
 * Every feature is wrapped so that one failure never breaks the rest of the page. */
(function () {
  "use strict";
  const ROOT = document.body.dataset.root || "";
  const PAGE = document.body.dataset.page || "";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const safe = (name, fn) => { try { fn(); } catch (e) { console.error("[RM] " + name + " failed:", e); } };
  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.CMEscape = escapeHtml;

  /* ------------------------------------------------------------ storage */
  const KEY = "rm-progress-v1";
  let memStore = null;
  const Store = {
    load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return memStore || {}; } },
    save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { memStore = d; } },
    update(fn) { const d = data(); fn(d); this.save(d); return d; },
  };
  function data() {
    const d = Store.load();
    d.quiz = d.quiz || {}; d.done = d.done || {}; d.review = d.review || []; d.code = d.code || {}; d.ex = d.ex || {};
    return d;
  }

  let toastTimer;
  function toast(msg) {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.hidden = false; t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove("show"); setTimeout(() => (t.hidden = true), 300); }, 2200);
  }
  window.CMToast = toast;

  /* ------------------------------------------------------------ chrome */
  safe("theme", () => {
    $("#theme-btn").addEventListener("click", () => {
      const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = cur;
      try { localStorage.setItem("rm-theme", cur); } catch (e) {}
      document.dispatchEvent(new Event("rm-theme"));
    });
  });
  safe("menu", () => {
    const sb = $("#sidebar");
    $("#menu-btn").addEventListener("click", () => sb.classList.toggle("open"));
    document.addEventListener("click", (e) => {
      if (sb.classList.contains("open") && !sb.contains(e.target) && e.target.id !== "menu-btn") sb.classList.remove("open");
    });
  });
  safe("readbar", () => {
    const bar = $("#readbar");
    const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; bar.style.width = (h > 0 ? (scrollY / h) * 100 : 0) + "%"; };
    addEventListener("scroll", upd, { passive: true }); upd();
  });

  /* ------------------------------------------------------------ glossary pop-ups, reading path, glossary filter */
  safe("glossary", () => {
    const pop = $("#glpop"); if (!pop) return;
    let cur = null;
    const hide = () => { pop.hidden = true; cur = null; };
    const show = (b) => {
      const g = (window.CM_GLOSS || {})[b.dataset.g]; if (!g) return;
      pop.innerHTML = `<b>${escapeHtml(g[0])}</b><div>${g[1]}</div><a href="${ROOT}glossary.html#${b.dataset.g}">Open in the glossary</a>`;
      pop.hidden = false; cur = b;
      const r = b.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
      const left = Math.max(10, Math.min(r.left, document.documentElement.clientWidth - w - 10));
      const below = r.bottom + 8 + h < innerHeight;
      pop.style.left = left + "px"; pop.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + "px";
    };
    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest(".gl");
      if (b) { e.preventDefault(); if (cur === b) hide(); else show(b); }
      else if (!pop.contains(e.target)) hide();
    });
    addEventListener("scroll", hide, { passive: true });
    addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  });
  safe("path", () => {
    const bar = $(".pathbar"); if (!bar) return;
    const secs = $$(".msec[data-second='1']");
    const open = (s) => s.classList.remove("folded");
    const apply = (mode) => {
      $$("button", bar).forEach((b) => b.classList.toggle("on", b.dataset.path === mode));
      secs.forEach((s) => s.classList.toggle("folded", mode === "first"));
    };
    secs.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost small unfold"; b.textContent = "Show this section";
      b.addEventListener("click", () => open(s));
      $(".sec-meta", s).after(b);
    });
    let mode = "all";
    try { mode = localStorage.getItem("rm-path") || "all"; } catch (e) {}
    apply(mode);
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      apply(b.dataset.path); try { localStorage.setItem("rm-path", b.dataset.path); } catch (x) {}
    });
    const reveal = () => {
      const h = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      const s = h && h.closest(".msec.folded"); if (s) { open(s); h.scrollIntoView(); }
    };
    addEventListener("hashchange", reveal); reveal();
    $$(".toclist a").forEach((x) => x.addEventListener("click", () => {
      const h = document.getElementById(decodeURIComponent(x.hash.slice(1))), s = h && h.closest(".msec"); if (s) open(s);
    }));
  });
  safe("glfilter", () => {
    const f = $("#gl-filter"); if (!f) return;
    f.addEventListener("input", () => { const q = f.value.trim().toLowerCase(); $$(".gl-row").forEach((r) => { r.hidden = !!q && !r.dataset.t.includes(q); }); });
  });

  /* ------------------------------------------------------------ Rust compiler service
   * Programs are compiled and run on the official Rust Playground (play.rust-lang.org, which also
   * offers Miri, the undefined-behaviour detector). Compiler Explorer (godbolt.org) is the fallback. */
  const EDITION = "2024";
  async function fetchJSON(url, body, timeoutMs) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, body === undefined ? { signal: ctl.signal, headers: { Accept: "application/json" } } : {
        method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const lines = (arr) => (arr || []).map((x) => x.text).join("\n");
  // Split cargo's stderr into compiler diagnostics and the program's own stderr.
  function splitCargo(stderr) {
    const ls = (stderr || "").split("\n");
    const i = ls.findIndex((l) => /^\s+Running `/.test(l));
    const noise = (l) => /^\s+(Compiling|Finished|Checking|Preparing|Blocking|Updating)\b/.test(l) || /^\s*$/.test(l);
    if (i < 0) return { compiled: false, diag: ls.filter((l) => !noise(l)).join("\n").trim(), err: "" };
    return { compiled: true, diag: ls.slice(0, i).filter((l) => !noise(l)).join("\n").trim(), err: ls.slice(i + 1).join("\n") };
  }
  let GB_ID = null;
  const Backends = {
    async playground(src, { miri, timeoutMs }) {
      const url = miri ? "https://play.rust-lang.org/miri" : "https://play.rust-lang.org/execute";
      const body = miri ? { code: src, edition: EDITION, tests: false, aliasingModel: "stacked" }
                        : { channel: "stable", mode: "debug", edition: EDITION, crateType: "bin", tests: false, code: src, backtrace: false };
      const j = await fetchJSON(url, body, timeoutMs);
      if (j.error) throw new Error(j.error);
      const sp = splitCargo(j.stderr);
      const m = /(\d+)/.exec(j.exitDetail || "");
      const code = j.success ? 0 : (m ? +m[1] : 1);
      const backend = miri ? "Miri (Rust Playground)" : "rustc stable (Rust Playground)";
      if (!sp.compiled) return { compiled: false, diag: sp.diag || j.stderr || "Compilation failed.", backend };
      return { compiled: true, diag: sp.diag, out: j.stdout || "", err: sp.err, code,
               timedOut: /timeout|timed out|killed/i.test(j.exitDetail || ""), backend };
    },
    async godbolt(src, { miri, timeoutMs }) {
      if (miri) throw new Error("Miri needs the Rust Playground");
      if (!GB_ID) {
        const list = await fetchJSON("https://godbolt.org/api/compilers/rust?fields=id,name,semver", undefined, 15000);
        const ok = list.filter((c) => /^\d+\.\d+\.\d+$/.test(c.semver || "")).sort((x, y) => {
          const a = x.semver.split(".").map(Number), b = y.semver.split(".").map(Number);
          return b[0] - a[0] || b[1] - a[1] || b[2] - a[2];
        });
        GB_ID = ok.length ? ok[0].id : "r1830";
      }
      const j = await fetchJSON(`https://godbolt.org/api/compiler/${GB_ID}/compile`, {
        source: src, lang: "rust", allowStoreCodeDebug: false,
        options: { userArguments: `--edition ${EDITION} -C debug-assertions=on -C overflow-checks=on`, executeParameters: { args: [], stdin: "" },
          compilerOptions: { executorRequest: true, skipAsm: true, overrides: [] },
          filters: { execute: true, binary: false }, tools: [], libraries: [] },
      }, timeoutMs);
      const b = j.buildResult || {};
      const diag = [lines(b.stdout), lines(b.stderr)].filter(Boolean).join("\n");
      const backend = "rustc (Compiler Explorer)";
      if (!j.didExecute) return { compiled: false, diag: diag || lines(j.stderr) || "Compilation failed.", backend };
      return { compiled: true, diag, out: lines(j.stdout), err: lines(j.stderr), code: j.code, timedOut: !!j.timedOut, backend };
    },
  };
  const CRun = {
    order: ["playground", "godbolt"],
    async run(src, { miri = false, timeoutMs = 60000 } = {}) {
      let lastErr;
      for (const name of this.order) {
        try {
          const r = await Backends[name](src, { miri, timeoutMs });
          if (!miri && name !== this.order[0]) this.order = [name].concat(this.order.filter((x) => x !== name));
          return r;
        } catch (e) { lastErr = e; }
      }
      throw lastErr || new Error("no compiler service reachable");
    },
  };
  window.CMRun = CRun;

  /* ------------------------------------------------------------ output rendering */
  function renderResult(outEl, r, ms) {
    let h = "";
    const diag = (r.diag || "").trim();
    if (!r.compiled) {
      outEl.className = "output err";
      h += `<div class="o-sec o-cerr"><div class="o-title">✗ Compilation failed</div><pre>${escapeHtml(diag)}</pre></div>`;
    } else {
      const crashed = r.code !== 0 || /Undefined Behavior|panicked at/.test(r.err || "");
      outEl.className = "output " + (crashed ? "warnout" : "ok");
      if (diag) h += `<div class="o-sec o-warn"><div class="o-title">⚠ Compiler warnings</div><pre>${escapeHtml(diag)}</pre></div>`;
      h += `<div class="o-sec"><pre class="o-out">${r.out ? escapeHtml(r.out) : '<span class="muted">(no output)</span>'}</pre></div>`;
      if ((r.err || "").trim()) h += `<div class="o-sec o-stderr"><div class="o-title">stderr</div><pre>${escapeHtml(r.err)}</pre></div>`;
      let code = r.code;
      let note = "";
      if (r.timedOut) note = " (time limit exceeded: infinite loop?)";
      else if (code === 101) note = " (the program panicked)";
      else if (code === 139 || code === -11) note = " (segmentation fault)";
      else if (code === 134 || code === -6) note = " (aborted)";
      h += `<div class="o-foot"><span class="exit ${code === 0 ? "good" : "bad"}">exit code ${code}${note}</span>` +
           `<span class="timing">${escapeHtml(r.backend || "")} · ${ms} ms</span></div>`;
    }
    outEl.innerHTML = h;
  }

  /* ------------------------------------------------------------ code blocks */
  function setupCode(block, idx) {
    const raw = $("textarea.raw", block);
    if (!raw) return;
    const original = raw.value;
    const actions = $(".code-actions", block);
    const pre = $("pre", block);
    const mode = block.dataset.mode || "";
    const btn = (label, cls, title) => {
      const b = document.createElement("button");
      b.className = "cbtn " + (cls || ""); b.textContent = label; if (title) b.title = title;
      actions.appendChild(b); return b;
    };
    let editor = null;
    const copyBtn = btn("Copy", "", "Copy code");
    copyBtn.addEventListener("click", async () => {
      const text = editor ? editor.value : original;
      try { await navigator.clipboard.writeText(text); toast("Copied ✓"); }
      catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("Copied ✓"); }
    });
    if (!block.classList.contains("runnable")) return;

    const storeKey = PAGE === "playground" ? "playground" : location.pathname.split("/").pop() + "#" + idx;
    const editBtn = btn("✎ Edit", "", "Edit this code");
    const resetBtn = btn("↺ Reset", "", "Restore the original code"); resetBtn.hidden = true;
    const sanLabel = document.createElement("label");
    sanLabel.className = "san-toggle"; sanLabel.title = "Run under Miri, the interpreter that detects undefined behaviour in unsafe code";
    sanLabel.innerHTML = `<input type="checkbox"${mode === "miri" ? " checked" : ""}> 🔬 Miri`;
    actions.appendChild(sanLabel);
    const sanBox = $("input", sanLabel);
    const runBtn = btn("▶ Run", "run", "Compile and run (Ctrl+Enter)");

    const outEl = document.createElement("div"); outEl.className = "output"; outEl.hidden = true;
    block.appendChild(outEl);

    function openEditor(text) {
      if (editor) return;
      editor = document.createElement("textarea");
      editor.className = "editor"; editor.spellcheck = false; editor.value = text;
      editor.setAttribute("aria-label", "Code editor");
      const fit = () => { editor.style.height = "auto"; editor.style.height = Math.max(90, editor.scrollHeight + 4) + "px"; };
      editor.addEventListener("input", () => { fit(); Store.update((d) => { d.code[storeKey] = editor.value; }); });
      editor.addEventListener("keydown", (e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          const s = editor.selectionStart, en = editor.selectionEnd;
          editor.value = editor.value.slice(0, s) + "    " + editor.value.slice(en);
          editor.selectionStart = editor.selectionEnd = s + 4; fit();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); execute(); }
      });
      pre.hidden = true; block.insertBefore(editor, pre.nextSibling);
      fit(); editBtn.textContent = "✓ Editing"; editBtn.disabled = true; resetBtn.hidden = false;
    }
    const saved = data().code[storeKey];
    if (PAGE === "playground") openEditor(saved != null ? saved : original);
    else if (saved != null && saved !== original) openEditor(saved);
    editBtn.addEventListener("click", () => { openEditor(original); editor.focus(); });
    resetBtn.addEventListener("click", () => {
      if (editor) { editor.value = original; editor.dispatchEvent(new Event("input")); }
      Store.update((d) => { delete d.code[storeKey]; });
      toast("Code reset");
    });
    block.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); execute(); } });
    let busy = false;
    async function execute() {
      if (busy) return;
      busy = true; runBtn.disabled = true;
      outEl.hidden = false; outEl.className = "output running";
      outEl.textContent = sanBox.checked ? "Running under Miri (this can take 10–20 s)…" : "Compiling with rustc and running…";
      const t0 = performance.now();
      try {
        const r = await CRun.run(editor ? editor.value : original, { miri: sanBox.checked });
        renderResult(outEl, r, Math.round(performance.now() - t0));
      } catch (e) {
        outEl.className = "output err";
        outEl.innerHTML = "Could not reach the online compiler (" + escapeHtml(e.message || String(e)) +
          "). Check your connection, or copy the code and run it locally: <code>rustc --edition 2024 main.rs && ./main</code> (or <code>cargo run</code>)";
      } finally { busy = false; runBtn.disabled = false; }
    }
    runBtn.addEventListener("click", execute);
  }
  safe("code", () => $$(".code").forEach((b, i) => safe("code#" + i, () => setupCode(b, i))));

  /* ------------------------------------------------------------ auto-graded exercises */
  let HARNESS = null;
  async function harness() {
    if (HARNESS) return HARNESS;
    const r = await fetch(ROOT + "assets/harness.rs");
    HARNESS = await r.text();
    return HARNESS;
  }
  function parseChecks(out) {
    const res = [];
    let end = null;
    const clean = [];
    out.split("\n").forEach((ln) => {
      let m;
      if ((m = ln.match(/^@@CM:PASS@@(.*)$/))) res.push({ ok: true, expr: m[1] });
      else if ((m = ln.match(/^@@CM:FAIL@@(.*?)@@(.*)$/))) res.push({ ok: false, expr: m[1], msg: m[2] });
      else if ((m = ln.match(/^@@CM:END@@(\d+)\/(\d+)$/))) end = { pass: +m[1], total: +m[2] };
      else clean.push(ln);
    });
    return { res, end, out: clean.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }
  function setupExercise(el) {
    const eid = el.dataset.eid;
    const starter = $("textarea.ex-starter", el).value;
    const tests = $("textarea.ex-tests", el).value;
    const wrap = $(".ex-editor-wrap", el), status = $(".ex-status", el), results = $(".ex-results", el);
    const runBtn = $(".ex-run", el), resetBtn = $(".ex-reset", el);
    const key = "ex:" + eid;
    const ed = document.createElement("textarea");
    ed.className = "editor"; ed.spellcheck = false; ed.setAttribute("aria-label", "Exercise code editor");
    const saved = data().code[key];
    ed.value = saved != null ? saved : starter;
    const fit = () => { ed.style.height = "auto"; ed.style.height = Math.max(120, ed.scrollHeight + 4) + "px"; };
    ed.addEventListener("input", () => { fit(); Store.update((d) => { d.code[key] = ed.value; }); });
    ed.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const st = ed.selectionStart, en = ed.selectionEnd;
        ed.value = ed.value.slice(0, st) + "    " + ed.value.slice(en);
        ed.selectionStart = ed.selectionEnd = st + 4; fit();
      } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); grade(); }
    });
    wrap.appendChild(ed); setTimeout(fit, 0);
    const markSolved = () => { status.textContent = "✓ Solved"; status.className = "ex-status solved"; el.classList.add("solved"); };
    if (data().ex[eid]) markSolved();
    resetBtn.addEventListener("click", () => {
      if (ed.value !== starter && !confirm("Replace your code with the starter code?")) return;
      ed.value = starter; ed.dispatchEvent(new Event("input"));
    });
    let busy = false;
    async function grade() {
      if (busy) return;
      busy = true; runBtn.disabled = true;
      results.hidden = false; results.className = "ex-results running";
      results.textContent = "Compiling your code with the tests (rustc)…";
      try {
        const h = await harness();
        const src = `#![allow(dead_code, unused_imports, unused_macros, unused_variables, unused_mut)] ${ed.value}\n${h}\n${tests}\n`;
        const r = await CRun.run(src, {});
        let html = "";
        if (!r.compiled) {
          html = `<div class="ex-sum bad">Your code does not compile yet.</div><pre class="tb">${escapeHtml(r.diag)}</pre>`;
        } else {
          const p = parseChecks(r.out || "");
          const passed = p.res.filter((x) => x.ok).length;
          const sanit = false;
          const all = p.end && p.end.pass === p.end.total && p.end.total > 0 && r.code === 0 && !sanit;
          if (all) html += `<div class="ex-sum good">🎉 All ${p.end.total} checks passed!</div>`;
          else if (!p.end) html += `<div class="ex-sum bad">The program stopped before finishing the tests (${passed} passed so far) — exit code ${r.code}${r.code === 101 ? " (a panic outside a check)" : ""}${r.timedOut ? ", time limit exceeded" : ""}.</div>`;
          else html += `<div class="ex-sum bad">${p.end.pass} / ${p.end.total} checks passed${sanit ? " — and a sanitizer reported a memory or UB error" : ""}</div>`;
          html += '<ul class="ex-list">' + p.res.map((x) => `<li class="${x.ok ? "pass" : "fail"}"><span class="ex-mark">${x.ok ? "✓" : "✗"}</span><code>${escapeHtml(x.expr.slice(0, 160))}</code>${x.ok ? "" : `<div class="ex-msg">${escapeHtml(x.msg || "")}</div>`}</li>`).join("") + "</ul>";
          if ((r.diag || "").trim()) html += `<div class="ex-out"><div class="col-title">⚠ Compiler warnings (fix these too)</div><pre>${escapeHtml(r.diag)}</pre></div>`;
          if (p.out) html += `<div class="ex-out"><div class="col-title">Your program's own output</div><pre>${escapeHtml(p.out)}</pre></div>`;
          if ((r.err || "").trim()) html += `<div class="ex-out"><div class="col-title">stderr (panic messages appear here)</div><pre class="tb">${escapeHtml(r.err)}</pre></div>`;
          if (all) { Store.update((d) => { d.ex[eid] = Date.now(); }); markSolved(); refreshScores(); toast("🎉 Exercise solved!"); }
        }
        results.className = "ex-results"; results.innerHTML = html;
      } catch (e) {
        results.className = "ex-results err";
        results.textContent = "Could not reach the online compiler (" + (e.message || e) + "). Copy your code and the tests (shown below) into one main.rs and run it locally.";
      } finally { busy = false; runBtn.disabled = false; }
    }
    runBtn.addEventListener("click", grade);
  }
  safe("exercises", () => $$(".exercise").forEach((el) => safe("ex", () => setupExercise(el))));

  /* ------------------------------------------------------------ quizzes */
  function gradeQuiz(el) {
    const opts = $$(".opt", el);
    const chosen = opts.map((o) => $("input", o).checked);
    if (!chosen.some(Boolean)) { toast("Pick an answer first"); return null; }
    const ok = opts.every((o, i) => (o.dataset.correct === "1") === chosen[i]);
    opts.forEach((o, i) => {
      const c = o.dataset.correct === "1";
      o.classList.toggle("correct", c); o.classList.toggle("wrong", chosen[i] && !c);
      o.classList.toggle("missed", !chosen[i] && c && el.dataset.type === "multi");
      $("input", o).disabled = true;
    });
    return ok;
  }
  function showVerdict(el, ok) {
    const v = $(".verdict", el);
    v.textContent = ok ? "✓ Correct!" : el.dataset.type === "multi" ? "✗ Not quite: the correct set is highlighted." : "✗ Not quite.";
    v.className = "verdict " + (ok ? "good" : "bad");
    $(".explain", el).hidden = false; $(".check", el).hidden = true;
    const retry = $(".retry", el); if (retry) retry.hidden = false;
    el.classList.add("answered");
  }
  function resetQuiz(el) {
    $$(".opt", el).forEach((o) => { o.classList.remove("correct", "wrong", "missed"); const i = $("input", o); i.disabled = false; i.checked = false; });
    $(".verdict", el).textContent = ""; $(".explain", el).hidden = true; $(".check", el).hidden = false;
    const retry = $(".retry", el); if (retry) retry.hidden = true;
    el.classList.remove("answered");
  }
  window.CMQuiz = { gradeQuiz, showVerdict, resetQuiz };
  const recordQuiz = (qid, ok) => Store.update((d) => {
    const prev = d.quiz[qid] || { tries: 0 };
    d.quiz[qid] = { ok: prev.ok || ok, first: prev.tries === 0 ? ok : prev.first, tries: prev.tries + 1, t: Date.now() };
    if (!ok && !d.review.includes(qid)) d.review.push(qid);
    if (ok) d.review = d.review.filter((x) => x !== qid);
  });
  safe("quiz", () => {
    $$(".quiz").forEach((el) => {
      const qid = el.dataset.qid;
      $(".check", el).addEventListener("click", () => {
        const ok = gradeQuiz(el); if (ok === null) return;
        showVerdict(el, ok); recordQuiz(qid, ok); refreshScores();
      });
      $(".retry", el).addEventListener("click", () => resetQuiz(el));
      const st = data().quiz[qid]; if (st && st.ok) el.classList.add("was-correct");
    });
  });

  /* ------------------------------------------------------------ progress widgets */
  function modStats(m, d) {
    const exs = m.exercises || [];
    const qok = m.quizzes.filter((q) => d.quiz[q] && d.quiz[q].ok).length;
    const exok = exs.filter((e) => d.ex[e]).length;
    const total = m.quizzes.length + exs.length, ok = qok + exok;
    return { total, ok, qok, exok, qtotal: m.quizzes.length, extotal: exs.length,
             pct: total ? Math.round((ok / total) * 100) : 0, done: !!d.done[m.id] };
  }
  function ring(pct, done) {
    const r = 14, c = 2 * Math.PI * r;
    return `<svg viewBox="0 0 36 36" class="ringsvg${done ? " done" : ""}"><circle cx="18" cy="18" r="${r}" class="bg"/>` +
      `<circle cx="18" cy="18" r="${r}" class="fg" stroke-dasharray="${(c * pct) / 100} ${c}"/><text x="18" y="21.5">${done ? "✓" : pct}</text></svg>`;
  }
  function refreshScores() {
    const M = window.CM_MANIFEST || []; const d = data();
    M.forEach((m) => {
      const s = modStats(m, d);
      $$(`.mprog[data-mod="${m.id}"]`).forEach((e) => { e.textContent = s.done ? "✓" : s.ok ? s.pct + "%" : ""; e.classList.toggle("done", s.done); });
      $$(`.ring[data-mod="${m.id}"]`).forEach((e) => (e.innerHTML = ring(s.pct, s.done)));
      $$(`.mod-score[data-mod="${m.id}"]`).forEach((e) => {
        e.innerHTML = `<div class="meter"><div style="width:${s.pct}%"></div></div><span>${s.qok}/${s.qtotal} quizzes · ${s.exok}/${s.extotal} exercises${s.done ? " · module completed ✓" : ""}</span>`;
      });
    });
    safe("hero", () => {
      const hs = $("#hero-stats"); if (!hs) return;
      const all = M.reduce((a, m) => a + m.quizzes.length, 0);
      const allEx = M.reduce((a, m) => a + (m.exercises || []).length, 0);
      hs.innerHTML = `<div><b>${Object.values(d.quiz).filter((q) => q.ok).length}</b><span>/ ${all} quizzes solved</span></div>` +
        `<div><b>${Object.keys(d.ex).length}</b><span>/ ${allEx} exercises passed</span></div>` +
        `<div><b>${Object.keys(d.done).length}</b><span>/ ${M.length} modules done</span></div><div><b>${d.review.length}</b><span>in review deck</span></div>`;
      const cont = $("#continue-btn");
      if (d.last && cont) {
        const m = M.find((x) => x.id === d.last);
        if (m) { cont.href = "modules/" + m.id + ".html"; cont.textContent = `Continue: ${String(m.num).padStart(2, "0")}. ${m.title} →`; }
      }
    });
  }
  safe("scores", refreshScores);
  safe("lastvisit", () => { const art = $("article.module[data-module]"); if (art) Store.update((d) => (d.last = art.dataset.module)); });
  safe("markdone", () => {
    const b = $("#mark-done"); if (!b) return;
    const mod = b.dataset.mod;
    const upd = () => { const done = !!data().done[mod]; b.textContent = done ? "Completed ✓ (click to undo)" : "Mark module as completed ✓"; b.classList.toggle("ghost", done); };
    b.addEventListener("click", () => {
      Store.update((d) => { if (d.done[mod]) delete d.done[mod]; else d.done[mod] = Date.now(); });
      upd(); refreshScores(); if (data().done[mod]) toast("🎉 Module completed!");
    });
    upd();
  });

  /* ------------------------------------------------------------ search */
  safe("search", () => {
    const inp = $("#search"), box = $("#search-results");
    const docs = window.CM_SEARCH || [];
    let sel = -1;
    function run() {
      const q = inp.value.trim().toLowerCase();
      if (q.length < 2) { box.hidden = true; return; }
      const terms = q.split(/\s+/), res = [];
      for (const d of docs) {
        const t = d.t.toLowerCase(), x = d.x.toLowerCase();
        let score = 0, ok = true;
        for (const term of terms) {
          const inT = t.includes(term), cnt = x.split(term).length - 1;
          if (!inT && !cnt) { ok = false; break; }
          score += (inT ? 20 : 0) + Math.min(cnt, 10);
        }
        if (ok) res.push({ d, score });
      }
      res.sort((a, b) => b.score - a.score);
      sel = -1;
      if (!res.length) { box.innerHTML = '<div class="sr-empty">No results</div>'; box.hidden = false; return; }
      const rx = new RegExp("(" + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
      box.innerHTML = res.slice(0, 12).map(({ d }) => {
        const i = d.x.toLowerCase().indexOf(terms[0]);
        const snip = escapeHtml(d.x.slice(Math.max(0, i - 50), i + 110)).replace(rx, "<mark>$1</mark>");
        return `<a class="sr" href="${ROOT}${d.u || "modules/" + d.m + ".html"}${d.s ? "#" + d.s : ""}"><span class="sr-mod">${escapeHtml(d.mt)}</span><b>${escapeHtml(d.t)}</b><span class="sr-snip">…${snip}…</span></a>`;
      }).join("");
      box.hidden = false;
    }
    let deb; inp.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(run, 120); });
    inp.addEventListener("keydown", (e) => {
      const items = $$(".sr", box);
      if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); e.preventDefault(); }
      else if (e.key === "Enter" && items[Math.max(sel, 0)]) { location.href = items[Math.max(sel, 0)].href; return; }
      else if (e.key === "Escape") { box.hidden = true; inp.blur(); return; }
      items.forEach((it, i) => it.classList.toggle("sel", i === sel));
    });
    document.addEventListener("click", (e) => { if (!box.contains(e.target) && e.target !== inp) box.hidden = true; });
    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement || {}).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "/") { e.preventDefault(); inp.focus(); }
      if (e.key === "n" || e.key === "p") { const a = $(e.key === "n" ? ".prevnext .next" : ".prevnext .prev"); if (a && a.href) location.href = a.href; }
    });
  });

  /* ------------------------------------------------------------ playground */
  safe("playground", () => {
    if (PAGE !== "playground") return;
    const ex = {
      "Hello, world": 'fn main() {\n    println!("Hello, world!");\n}',
      "Ownership and borrowing": 'fn longest<\'a>(a: &\'a str, b: &\'a str) -> &\'a str {\n    if a.len() >= b.len() { a } else { b }\n}\n\nfn main() {\n    let s = String::from("ownership");\n    let t = s;                 // the String MOVES into t\n    // println!("{s}");        // uncomment: error[E0382] use of moved value\n    let r = &t;                // borrow it instead\n    println!("{} {}", r, longest(&t, "borrow"));\n}',
      "Iterators": 'fn main() {\n    let words = ["apple", "bob", "kayak", "rust", "level"];\n    let palindromes: Vec<&str> = words\n        .iter()\n        .copied()\n        .filter(|w| w.chars().eq(w.chars().rev()))\n        .collect();\n    let total: usize = words.iter().map(|w| w.len()).sum();\n    println!("{palindromes:?}, total letters = {total}");\n}',
      "Enums and match": '#[derive(Debug)]\nenum Shape { Circle { r: f64 }, Rect { w: f64, h: f64 }, Triangle(f64, f64, f64) }\n\nfn area(s: &Shape) -> f64 {\n    match *s {\n        Shape::Circle { r } => std::f64::consts::PI * r * r,\n        Shape::Rect { w, h } => w * h,\n        Shape::Triangle(a, b, c) => {\n            let p = (a + b + c) / 2.0;\n            (p * (p - a) * (p - b) * (p - c)).sqrt()\n        }\n    }\n}\n\nfn main() {\n    for s in [Shape::Circle { r: 1.0 }, Shape::Rect { w: 2.0, h: 3.0 }, Shape::Triangle(3.0, 4.0, 5.0)] {\n        println!("{s:?} has area {:.3}", area(&s));\n    }\n}',
      "Threads": 'use std::sync::{Arc, Mutex};\nuse std::thread;\n\nfn main() {\n    let counter = Arc::new(Mutex::new(0));\n    let handles: Vec<_> = (0..8)\n        .map(|_| {\n            let c = Arc::clone(&counter);\n            thread::spawn(move || {\n                for _ in 0..1000 { *c.lock().unwrap() += 1; }\n            })\n        })\n        .collect();\n    for h in handles { h.join().unwrap(); }\n    println!("count = {}", *counter.lock().unwrap());\n}',
      "Undefined behaviour (try Miri)": 'fn main() {\n    let v = vec![1, 2, 3];\n    let p = v.as_ptr();\n    // Reading one element past the end is undefined behaviour.\n    // Normal runs may print garbage; tick 🔬 Miri to catch it.\n    let x = unsafe { *p.add(3) };\n    println!("{x}");\n}',
    };
    const box = $("#pg-examples");
    Object.entries(ex).forEach(([name, code]) => {
      const b = document.createElement("button"); b.className = "btn ghost small"; b.textContent = name;
      b.addEventListener("click", () => {
        const ed = $("#pg .editor"); if (!ed) return;
        ed.value = code; ed.dispatchEvent(new Event("input"));
        ed.focus(); window.scrollTo({ top: 0, behavior: "smooth" });
      });
      box.appendChild(b);
    });
  });

  /* ------------------------------------------------------------ progress page */
  safe("progresspage", () => {
    if (PAGE !== "progress") return;
    const M = window.CM_MANIFEST || [];
    const render = () => {
      const d = data();
      const rows = M.map((m) => {
        const s = modStats(m, d);
        return `<tr><td>${String(m.num).padStart(2, "0")}</td><td><a href="modules/${m.id}.html">${escapeHtml(m.title)}</a></td>` +
          `<td><div class="meter"><div style="width:${s.pct}%"></div></div></td><td>${s.qok}/${s.qtotal}</td><td>${s.exok}/${s.extotal}</td><td>${s.done ? "✓" : ""}</td></tr>`;
      }).join("");
      const all = M.reduce((a, m) => a + m.quizzes.length, 0);
      const ok = Object.values(d.quiz).filter((q) => q.ok).length;
      const first = Object.values(d.quiz).filter((q) => q.first).length, tried = Object.keys(d.quiz).length;
      $("#progress-dash").innerHTML =
        `<div class="stat-row"><div><b>${ok}/${all}</b><span>quizzes solved</span></div>` +
        `<div><b>${tried ? Math.round((first / tried) * 100) : 0}%</b><span>right on first try</span></div>` +
        `<div><b>${Object.keys(d.done).length}/${M.length}</b><span>modules completed</span></div>` +
        `<div><b>${Object.keys(d.ex).length}/${M.reduce((a, m) => a + (m.exercises || []).length, 0)}</b><span>exercises passed</span></div>` +
        `<div><b>${d.review.length}</b><span>questions to review <a href="arena.html#review">→ practise</a></span></div></div>` +
        `<table class="prog-table"><thead><tr><th>#</th><th>Module</th><th>Mastery</th><th>Quizzes</th><th>Exercises</th><th>Done</th></tr></thead><tbody>${rows}</tbody></table>`;
    };
    render();
    $("#export-prog").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(data(), null, 1)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "c-mastery-progress.json"; a.click();
    });
    $("#import-prog").addEventListener("change", async (e) => {
      try { const d = JSON.parse(await e.target.files[0].text()); if (typeof d !== "object" || !d) throw 0; Store.save(d); render(); refreshScores(); toast("Progress imported ✓"); }
      catch (err) { toast("Could not import that file"); }
    });
    $("#reset-prog").addEventListener("click", () => {
      if (confirm("Erase all quiz results, exercises, completed modules and saved code in this browser?")) { Store.save({}); render(); refreshScores(); toast("Progress reset"); }
    });
  });

  /* ------------------------------------------------------------ practice arena */
  safe("arena", () => {
    if (PAGE !== "arena") return;
    const start = () => {
      const bank = window.CM_QUIZBANK, M = window.CM_MANIFEST || [];
      if (!bank) { setTimeout(start, 100); return; }
      const setup = $("#arena-setup"), arena = $("#arena");
      setup.innerHTML =
        `<div class="arena-mods">${M.map((m) => `<label><input type="checkbox" value="${m.id}" checked> ${String(m.num).padStart(2, "0")}. ${escapeHtml(m.title)}</label>`).join("")}</div>` +
        `<div class="arena-opts"><button class="btn ghost small" id="ar-all">All</button><button class="btn ghost small" id="ar-none">None</button>` +
        `<label>Questions <select id="ar-n"><option>10</option><option selected>20</option><option>40</option><option value="9999">All</option></select></label>` +
        `<label>Pool <select id="ar-pool"><option value="all">All questions</option><option value="review">My review deck (got wrong)</option><option value="new">Not answered yet</option><option value="multi">Multiple-answer only</option></select></label>` +
        `<button class="btn" id="ar-go">Start ▶</button></div>`;
      if (location.hash === "#review") $("#ar-pool").value = "review";
      $("#ar-all").onclick = () => $$(".arena-mods input").forEach((i) => (i.checked = true));
      $("#ar-none").onclick = () => $$(".arena-mods input").forEach((i) => (i.checked = false));
      $("#ar-go").onclick = () => {
        const mods = new Set($$(".arena-mods input:checked").map((i) => i.value));
        const d = data(), pool = $("#ar-pool").value;
        let qs = bank.filter((q) => mods.has(q.module));
        if (pool === "review") qs = qs.filter((q) => d.review.includes(q.id));
        if (pool === "new") qs = qs.filter((q) => !d.quiz[q.id]);
        if (pool === "multi") qs = qs.filter((q) => q.type === "multi");
        for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
        qs = qs.slice(0, +$("#ar-n").value);
        if (!qs.length) { toast("No questions match that selection"); return; }
        setup.hidden = true; play(qs, arena);
      };
    };
    function play(qs, arena) {
      let i = 0, score = 0; const results = [];
      const show = () => {
        if (i >= qs.length) return finish();
        const q = qs[i];
        const order = q.options.map((_, k) => k);
        for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
        const inp = q.type === "single" ? "radio" : "checkbox";
        arena.innerHTML = `<div class="arena-top"><span>Question ${i + 1} / ${qs.length}</span><span>Score ${score}</span><div class="meter"><div style="width:${(i / qs.length) * 100}%"></div></div></div>` +
          `<div class="quiz" data-qid="${q.id}" data-type="${q.type}"><div class="quiz-head"><span class="quiz-tag">${escapeHtml(q.moduleTitle)}</span>` +
          `<span class="quiz-badge ${q.type}">${q.type === "single" ? "Single answer" : "Multiple answers — select all that apply"}</span></div>` +
          `<div class="quiz-q">${q.q}</div><div class="opts">${order.map((k) => `<label class="opt" data-correct="${q.correct.includes(k) ? 1 : 0}"><input type="${inp}" name="a"><span class="opt-text">${q.options[k]}</span></label>`).join("")}</div>` +
          `<div class="quiz-actions"><button class="btn check">Check answer</button><button class="btn next-q" hidden>Next →</button><span class="verdict"></span>` +
          `<a class="muted small" href="${ROOT}modules/${q.module}.html">open lesson ↗</a></div><div class="explain" hidden>${q.explain}</div></div>`;
        const el = $(".quiz", arena);
        $(".check", el).onclick = () => {
          const ok = gradeQuiz(el); if (ok === null) return;
          showVerdict(el, ok); $(".next-q", el).hidden = false;
          if (ok) score++;
          results.push({ q, ok }); recordQuiz(q.id, ok); $(".next-q", el).focus();
        };
        $(".next-q", el).onclick = () => { i++; show(); window.scrollTo({ top: 0 }); };
      };
      const finish = () => {
        const pct = Math.round((score / qs.length) * 100);
        const missed = results.filter((r) => !r.ok);
        arena.innerHTML = `<div class="arena-done"><h2>${pct >= 90 ? "🏆" : pct >= 70 ? "🎯" : "📚"} ${score} / ${qs.length} (${pct}%)</h2>` +
          `<p>${pct >= 90 ? "Excellent: you have mastered this material." : pct >= 70 ? "Solid. Review the misses below." : "Revisit the lessons linked below, then try again."}</p>` +
          (missed.length ? `<h3>Review these</h3><ul>${missed.map((r) => `<li><a href="${ROOT}modules/${r.q.module}.html">${escapeHtml(r.q.moduleTitle)}</a>: ${r.q.q.replace(/<[^>]+>/g, "").slice(0, 120)}…</li>`).join("")}</ul>` : "") +
          `<button class="btn" onclick="location.reload()">New round</button></div>`;
        refreshScores();
      };
      show();
    }
    start();
  });
})();
