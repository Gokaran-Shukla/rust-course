/* Rust Mastery – interactive widgets: intbits, floatbits, endian, ptrarith, structpad, ascii, utf8, bitops, sortviz, bsearch, bigo, editdist, cachesim, amdahl. */
(function () {
  "use strict";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const args = (s) => { const o = {}; (s || "").split(/\s+/).filter(Boolean).forEach((kv) => { const [k, v] = kv.split("="); o[k] = v === undefined ? true : v; }); return o; };
  const W = {};

  /* -------------------------------------------- integer bits & two's complement */
  W.intbits = (el, a) => {
    let bits = +(a.bits || 8);
    let val = BigInt(a.value || 0);
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Integer bits & two's complement</b></div>
      <div class="w-row">Width <select class="w-width">${[8, 16, 32, 64].map((b) => `<option ${b === bits ? "selected" : ""}>${b}</option>`).join("")}</select>
      Type a number <input class="w-in" type="text" value="${val}" size="14"> <button class="cbtn w-inc">+1</button><button class="cbtn w-dec">−1</button>
      <button class="cbtn w-neg">negate (−x)</button><button class="cbtn w-not">~x</button></div>
      <div class="w-bits"></div><div class="w-read"></div><p class="muted small">Click any bit to flip it. The leftmost bit has weight −2<sup>n−1</sup> for signed types (<code>i8</code>…), +2<sup>n−1</sup> for unsigned (<code>u8</code>…). In debug builds Rust <b>panics</b> on overflow; use <code>wrapping_add</code>, <code>checked_add</code> or <code>saturating_add</code> to choose the behaviour.</p>`;
    const bitsEl = el.querySelector(".w-bits"), read = el.querySelector(".w-read"), inp = el.querySelector(".w-in");
    const mask = () => (1n << BigInt(bits)) - 1n;
    const norm = () => { val = ((val % (1n << BigInt(bits))) + (1n << BigInt(bits))) & mask(); };
    function render() {
      norm();
      const u = val, s = u >= (1n << BigInt(bits - 1)) ? u - (1n << BigInt(bits)) : u;
      let h = "";
      for (let i = bits - 1; i >= 0; i--) {
        const b = (u >> BigInt(i)) & 1n;
        const w = i === bits - 1 ? "−2" : "2";
        h += `<button class="w-bit ${b ? "on" : ""}${i === bits - 1 ? " sign" : ""}${i % 8 === 7 && i !== bits - 1 ? " gap" : ""}" data-i="${i}" title="bit ${i}: weight ${i === bits - 1 ? "−" : ""}2^${i} (signed)"><span class="bv">${b}</span><span class="bw">${w}<sup>${i}</sup></span></button>`;
      }
      bitsEl.innerHTML = h;
      const hex = u.toString(16).toUpperCase().padStart(bits / 4, "0");
      read.innerHTML = `<div><b>unsigned</b> <code>u${bits}</code> = <span class="big">${u}</span></div>
        <div><b>signed</b> <code>i${bits}</code> = <span class="big">${s}</span></div>
        <div><b>hex</b> = <code>0x${hex}</code> &nbsp; <b>range</b> signed [${-(1n << BigInt(bits - 1))}, ${(1n << BigInt(bits - 1)) - 1n}], unsigned [0, ${mask()}]</div>`;
      bitsEl.querySelectorAll(".w-bit").forEach((b) => (b.onclick = () => { val ^= 1n << BigInt(+b.dataset.i); inp.value = val; render(); }));
    }
    inp.oninput = () => { try { let t = inp.value.trim(); val = t.startsWith("-") ? -BigInt(t.slice(1).trim() || 0) : BigInt(t || 0); render(); } catch (e) {} };
    el.querySelector(".w-width").onchange = (e) => { bits = +e.target.value; render(); };
    el.querySelector(".w-inc").onclick = () => { val += 1n; render(); inp.value = val; };
    el.querySelector(".w-dec").onclick = () => { val -= 1n; render(); inp.value = val; };
    el.querySelector(".w-neg").onclick = () => { val = -val; render(); inp.value = val; };
    el.querySelector(".w-not").onclick = () => { val = ~val; render(); inp.value = val; };
    render();
  };

  /* -------------------------------------------- IEEE-754 float */
  W.floatbits = (el, a) => {
    const buf = new DataView(new ArrayBuffer(4));
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>IEEE-754 single precision (float)</b></div>
      <div class="w-row">Value <input class="w-in" type="text" value="${esc(a.value || "0.1")}" size="18">
      ${["0.1", "1", "-2.5", "3.14159", "16777217", "1e-45", "inf", "nan"].map((v) => `<button class="cbtn w-pre">${v}</button>`).join("")}</div>
      <div class="w-bits fbits"></div><div class="w-read"></div><p class="muted small">Click bits to flip them. Blue = sign, orange = 8 exponent bits (bias 127), green = 23 fraction bits.</p>`;
    const bitsEl = el.querySelector(".w-bits"), read = el.querySelector(".w-read"), inp = el.querySelector(".w-in");
    function fromNumber(x) { buf.setFloat32(0, x); render(); }
    function render() {
      const u = buf.getUint32(0), f = buf.getFloat32(0);
      let h = "";
      for (let i = 31; i >= 0; i--) {
        const b = (u >>> i) & 1, cls = i === 31 ? "sign" : i >= 23 ? "exp" : "frac";
        h += `<button class="w-bit f ${cls} ${b ? "on" : ""}${i === 30 || i === 22 ? " gap" : ""}" data-i="${i}"><span class="bv">${b}</span></button>`;
      }
      bitsEl.innerHTML = h;
      const s = u >>> 31, e = (u >>> 23) & 0xff, m = u & 0x7fffff;
      let kind, formula;
      if (e === 255) { kind = m ? "NaN" : (s ? "−infinity" : "+infinity"); formula = "exponent all ones"; }
      else if (e === 0) { kind = m ? "subnormal" : "zero"; formula = `(−1)<sup>${s}</sup> × 0.${m.toString(2).padStart(23, "0").replace(/0+$/, "") || "0"}<sub>2</sub> × 2<sup>−126</sup>`; }
      else { kind = "normal"; formula = `(−1)<sup>${s}</sup> × 1.${m.toString(2).padStart(23, "0").replace(/0+$/, "") || "0"}<sub>2</sub> × 2<sup>${e} − 127 = ${e - 127}</sup>`; }
      read.innerHTML = `<div><b>stored value</b> <span class="big">${Number.isNaN(f) ? "NaN" : f === Infinity ? "inf" : f === -Infinity ? "-inf" : f.toPrecision(9).replace(/\.?0+$/, "")}</span> <span class="muted">(exact: ${Number.isFinite(f) ? esc(f.toPrecision(20)) : "—"})</span></div>
        <div><b>hex</b> <code>0x${u.toString(16).toUpperCase().padStart(8, "0")}</code> · <b>${kind}</b> · sign ${s}, exponent ${e}, fraction 0x${m.toString(16)}</div><div class="formula">${formula}</div>`;
      bitsEl.querySelectorAll(".w-bit").forEach((b) => (b.onclick = () => { buf.setUint32(0, (u ^ (1 << +b.dataset.i)) >>> 0); inp.value = buf.getFloat32(0); render(); }));
    }
    const parse = (t) => { t = t.trim().toLowerCase(); return t === "inf" ? Infinity : t === "-inf" ? -Infinity : t === "nan" ? NaN : parseFloat(t); };
    inp.oninput = () => { const x = parse(inp.value); if (!Number.isNaN(x) || inp.value.trim().toLowerCase() === "nan") fromNumber(x); };
    el.querySelectorAll(".w-pre").forEach((b) => (b.onclick = () => { inp.value = b.textContent; fromNumber(parse(b.textContent)); }));
    fromNumber(parse(inp.value));
  };

  /* -------------------------------------------- endianness */
  W.endian = (el, a) => {
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Byte order (endianness)</b></div>
      <div class="w-row"><code>let x: u32 =</code> <input class="w-in" type="text" value="${esc(a.value || "0x12345678")}" size="14"> stored at address <code>0x1000</code></div>
      <div class="w-endian"></div><p class="muted small">x86-64 and most ARM systems are little-endian: the least significant byte comes first in memory. Network protocols use big-endian ("network byte order").</p>`;
    const out = el.querySelector(".w-endian"), inp = el.querySelector(".w-in");
    function render() {
      let v; try { v = Number(BigInt(inp.value.trim()) & 0xffffffffn); } catch (e) { return; }
      const bytes = [3, 2, 1, 0].map((i) => (v >>> (i * 8)) & 0xff);
      const row = (label, order) => `<div class="w-erow"><span class="w-elabel">${label}</span>` + order.map((b, k) => `<span class="w-byte c${bytes.indexOf(b) === -1 ? 0 : [3, 2, 1, 0][bytes.indexOf(b)]}"><span class="ba">0x${(0x1000 + k).toString(16)}</span>${b.toString(16).padStart(2, "0").toUpperCase()}</span>`).join("") + `</div>`;
      const le = [0, 1, 2, 3].map((i) => (v >>> (i * 8)) & 0xff);
      out.innerHTML = row("big-endian", bytes) + row("little-endian", le);
    }
    inp.oninput = render; render();
  };

  /* -------------------------------------------- pointer arithmetic */
  W.ptrarith = (el, a) => {
    const types = { u8: 1, u16: 2, i32: 4, f64: 8 };
    let t = a.type || "i32", k = 0;
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Raw-pointer arithmetic</b></div>
      <div class="w-row"><code>let a: [<select class="w-type">${Object.keys(types).map((x) => `<option ${x === t ? "selected" : ""}>${x}</option>`).join("")}</select>; 8];</code>
      <code>let p = a.as_ptr().add(</code><input class="w-k" type="range" min="0" max="7" value="0"> <b class="w-kv">0</b></div>
      <div class="w-ptr"></div><div class="w-read"></div>`;
    const out = el.querySelector(".w-ptr"), read = el.querySelector(".w-read");
    function render() {
      const sz = types[t], base = 0x7ffc1000;
      let h = '<div class="w-mem">';
      for (let b = 0; b < 8 * sz && b < 64; b++) {
        const elem = Math.floor(b / sz);
        h += `<span class="w-mb e${elem % 2} ${elem === k ? "sel" : ""}" title="byte ${b}">${b % sz === 0 ? `<span class="w-ei">a[${elem}]</span>` : ""}</span>`;
      }
      h += "</div>";
      out.innerHTML = h;
      read.innerHTML = `<div><code>p = a.as_ptr().add(${k})</code> → address <code>0x${base.toString(16)} + ${k} × size_of::&lt;${t}&gt;() = 0x${base.toString(16)} + ${k * sz} = 0x${(base + k * sz).toString(16)}</code></div>
        <div><code>unsafe { *p }</code> is <code>a[${k}]</code>; <code>p.add(1)</code> skips <b>${sz}</b> byte${sz > 1 ? "s" : ""}; <code>p.byte_add(1)</code> always skips 1 byte. Going past <code>a.as_ptr().add(8)</code> is undefined behaviour.</div>`;
    }
    el.querySelector(".w-type").onchange = (e) => { t = e.target.value; render(); };
    el.querySelector(".w-k").oninput = (e) => { k = +e.target.value; el.querySelector(".w-kv").textContent = k; render(); };
    render();
  };

  /* -------------------------------------------- struct padding */
  W.structpad = (el, a) => {
    const T = { u8: [1, 1], bool: [1, 1], u16: [2, 2], u32: [4, 4], i32: [4, 4], f32: [4, 4], char: [4, 4], u64: [8, 8], f64: [8, 8], usize: [8, 8], "&T": [8, 8], "Box<T>": [8, 8], String: [24, 8] };
    let fields = (a.fields || "u8,u32,u8,f64,u16").split(",").map((t, i) => ({ t, n: String.fromCharCode(97 + i) }));
    let reprC = a.repr === "c";
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Struct layout & padding (x86-64)</b></div>
      <div class="w-fields"></div><div class="w-row"><button class="cbtn w-add">+ field</button>
      <label class="small"><input type="checkbox" class="w-repr"${reprC ? " checked" : ""}> <code>#[repr(C)]</code> (keep declaration order)</label></div>
      <div class="w-layout"></div><div class="w-read"></div>`;
    const fe = el.querySelector(".w-fields"), lay = el.querySelector(".w-layout"), read = el.querySelector(".w-read");
    const colors = ["#4c8bf5", "#f2a93b", "#3fb57a", "#d9534f", "#8e6bd8", "#21a6b8", "#e36fb0", "#8a9a5b"];
    function render() {
      fe.innerHTML = fields.map((f, i) => `<span class="w-field" style="border-color:${colors[i % 8]}">${f.n}: <select data-i="${i}">${Object.keys(T).map((x) => `<option ${x === f.t ? "selected" : ""}>${x.replace("<", "&lt;").replace(">", "&gt;")}</option>`).join("")}</select>, <button class="w-x" data-i="${i}" title="remove">×</button></span>`).join("");
      const order = fields.map((f, i) => i);
      if (!reprC) order.sort((x, y) => T[fields[y].t][1] - T[fields[x].t][1] || x - y);
      let off = 0, al = 1, cells = [], pad = 0;
      order.forEach((i) => {
        const f = fields[i]; const [sz, a2] = T[f.t]; al = Math.max(al, a2);
        while (off % a2) { cells.push({ pad: true }); off++; pad++; }
        for (let b = 0; b < sz; b++) cells.push({ i, first: b === 0 }); off += sz;
      });
      while (off % al) { cells.push({ pad: true }); off++; pad++; }
      lay.innerHTML = '<div class="w-mem wide">' + cells.map((c, b) => `<span class="w-mb ${c.pad ? "pad" : ""}" style="${c.pad ? "" : "background:" + colors[c.i % 8]}" title="offset ${b}">${c.first ? fields[c.i].n : ""}<span class="w-off">${b}</span></span>`).join("") + "</div>";
      read.innerHTML = `<b>size_of = ${off}</b> bytes · align_of = ${al} · <span class="${pad ? "bad" : "good"}">${pad} padding byte${pad === 1 ? "" : "s"}</span>` +
        (reprC ? " · <code>#[repr(C)]</code> keeps the declared order, like C" : " · the default Rust layout may <b>reorder</b> fields to reduce padding (shown: largest alignment first, which is what rustc does today; it is not guaranteed)");
      fe.querySelectorAll("select").forEach((s) => (s.onchange = () => { fields[+s.dataset.i].t = s.value; render(); }));
      fe.querySelectorAll(".w-x").forEach((b) => (b.onclick = () => { fields.splice(+b.dataset.i, 1); render(); }));
    }
    el.querySelector(".w-add").onclick = () => { fields.push({ t: "u8", n: String.fromCharCode(97 + fields.length) }); render(); };
    el.querySelector(".w-repr").onchange = (e) => { reprC = e.target.checked; render(); };
    render();
  };

  /* -------------------------------------------- UTF-8 string explorer */
  W.utf8 = (el, a) => {
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Inside a Rust <code>String</code>: bytes, chars and indices</b></div>
      <div class="w-row">Text <input class="w-in" type="text" value="${(a.text || "héllo, wörld 🦀").replace(/"/g, "&quot;")}" size="28"></div>
      <div class="w-u8"></div><div class="w-read"></div>`;
    const box = el.querySelector(".w-u8"), read = el.querySelector(".w-read"), inp = el.querySelector(".w-in");
    const enc = new TextEncoder();
    const colors = ["#4c8bf5", "#f2a93b", "#3fb57a", "#d9534f", "#8e6bd8", "#21a6b8", "#e36fb0", "#8a9a5b"];
    function render() {
      const t = inp.value; let h = '<div class="w-mem wide">', bytes = 0, chars = 0;
      for (const ch of t) {
        const bs = enc.encode(ch); const col = colors[chars % 8];
        bs.forEach((b, k) => {
          h += `<span class="w-mb" style="background:${col}" title="byte ${bytes}: 0x${b.toString(16).toUpperCase().padStart(2, "0")} ${k ? "(continuation)" : "(starts '" + window.CMEscape(ch) + "')"}">${k === 0 ? window.CMEscape(ch) : "·"}<span class="w-off">${bytes}</span></span>`;
          bytes++;
        });
        chars++;
      }
      box.innerHTML = h + "</div>";
      const starts = []; let i = 0; for (const ch of t) { starts.push(i); i += enc.encode(ch).length; }
      read.innerHTML = `<div><code>s.len()</code> = <b>${bytes}</b> bytes · <code>s.chars().count()</code> = <b>${chars}</b> chars</div>
        <div>Valid slice boundaries (<code>s.is_char_boundary(i)</code>): ${starts.concat([bytes]).join(", ")}. Slicing <code>&amp;s[a..b]</code> at any other index <b>panics</b>.</div>`;
    }
    inp.oninput = render; render();
  };

  /* -------------------------------------------- ASCII table */
  W.ascii = (el) => {
    let h = `<div class="w-head"><span class="w-tag">Widget</span><b>ASCII table</b> <span class="muted small">hover or tap a character</span></div><div class="w-ascii">`;
    const names = { 0: "\\0", 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 13: "\\r", 27: "ESC", 32: "space", 127: "DEL" };
    for (let c = 0; c < 128; c++) {
      const label = names[c] || (c < 32 ? "^" + String.fromCharCode(64 + c) : String.fromCharCode(c));
      const cls = c < 32 || c === 127 ? "ctl" : c >= 48 && c <= 57 ? "dig" : (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ? "let" : "pun";
      h += `<span class="w-ac ${cls}" data-c="${c}"><b>${esc(label)}</b><i>${c}</i></span>`;
    }
    h += `</div><div class="w-read">Point at a character.</div>`;
    el.innerHTML = h;
    const read = el.querySelector(".w-read");
    el.querySelectorAll(".w-ac").forEach((s) => {
      const f = () => { const c = +s.dataset.c; read.innerHTML = `<code>'${c >= 32 && c < 127 ? esc(String.fromCharCode(c)) : esc(s.querySelector("b").textContent)}'</code> = decimal <b>${c}</b> = hex <code>0x${c.toString(16).padStart(2, "0")}</code> = binary <code>${c.toString(2).padStart(8, "0")}</code>${c >= 65 && c <= 90 ? ` · lower case is ${c + 32} ('${String.fromCharCode(c + 32)}'): <code>c | 0x20</code>` : ""}${c >= 48 && c <= 57 ? ` · digit value <code>c - '0'</code> = ${c - 48}` : ""}`; };
      s.onmouseenter = f; s.onclick = f;
    });
  };

  /* -------------------------------------------- bitwise operators */
  W.bitops = (el, a) => {
    let x = +(a.a || 0b10110110), y = +(a.b || 0b01101100), op = a.op || "&", sh = 2;
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Bitwise operators on 8-bit values</b></div>
      <div class="w-row"><code>let a: u8 =</code> <input class="w-a" size="6" value="${x}"> <code>b: u8 =</code> <input class="w-b" size="6" value="${y}">
      operator <select class="w-op">${["&", "|", "^", "~a", "a << n", "a >> n"].map((o) => `<option ${o === op ? "selected" : ""}>${o}</option>`).join("")}</select>
      <span class="w-shw">n = <input class="w-n" type="number" min="0" max="7" value="${sh}" style="width:3.5em"></span></div><div class="w-ops"></div>`;
    const out = el.querySelector(".w-ops");
    const row = (lab, v, cls = "") => `<div class="w-orow ${cls}"><span class="w-olab">${lab}</span>${[...v.toString(2).padStart(8, "0")].map((b) => `<span class="w-ob ${b === "1" ? "on" : ""}">${b}</span>`).join("")}<span class="w-oval">${v} = 0x${v.toString(16).padStart(2, "0")}</span></div>`;
    function render() {
      x = (+el.querySelector(".w-a").value) & 255; y = (+el.querySelector(".w-b").value) & 255; sh = (+el.querySelector(".w-n").value) & 7;
      op = el.querySelector(".w-op").value;
      el.querySelector(".w-shw").hidden = !op.includes("n");
      let r, rows = row("a", x);
      if (op === "&") r = x & y; else if (op === "|") r = x | y; else if (op === "^") r = x ^ y;
      else if (op === "~a") r = ~x & 255; else if (op === "a << n") r = (x << sh) & 255; else r = x >> sh;
      if (["&", "|", "^"].includes(op)) rows += row("b", y);
      rows += row(op === "~a" ? "~a" : op.replace("n", sh), r, "res");
      out.innerHTML = rows + (op === "a << n" ? `<p class="muted small">Shifting left by ${sh} multiplies by ${1 << sh} (mod 256 here, since bits fall off the top).</p>` :
        op === "a >> n" ? `<p class="muted small">Shifting an unsigned value right by ${sh} divides by ${1 << sh}, rounding down.</p>` :
        op === "&" ? '<p class="muted small">AND keeps a bit only where both have 1: use it to <b>test</b> or <b>clear</b> bits (masking).</p>' :
        op === "|" ? '<p class="muted small">OR sets a bit where either has 1: use it to <b>set</b> bits.</p>' :
        op === "^" ? '<p class="muted small">XOR sets a bit where they differ: use it to <b>toggle</b> bits. a ^ a == 0.</p>' : '<p class="muted small">NOT flips every bit.</p>');
    }
    el.querySelectorAll("input,select").forEach((i) => (i.oninput = render));
    render();
  };


  /* -------------------------------------------- sorting visualiser */
  W.sortviz = (el, a) => {
    const ALGS = { insertion: "Insertion sort", selection: "Selection sort", merge: "Merge sort", quick: "Quicksort (Lomuto)", heap: "Heapsort" };
    let alg = ALGS[a.alg] ? a.alg : "insertion", n = +(a.n || 24), data = [], trace = [], pos = 0, timer = null, disp = [];
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Sorting visualiser</b></div>
      <div class="w-row"><select class="sv-alg">${Object.entries(ALGS).map(([k, v]) => `<option value="${k}" ${k === alg ? "selected" : ""}>${v}</option>`).join("")}</select>
      n <select class="sv-n">${[8, 16, 24, 32, 48, 64].map((k) => `<option ${k === n ? "selected" : ""}>${k}</option>`).join("")}</select>
      input <select class="sv-kind"><option value="rand">random</option><option value="rev">reversed</option><option value="near">nearly sorted</option><option value="few">few distinct</option></select>
      <button class="cbtn sv-new">New input</button></div>
      <div class="w-row"><button class="cbtn sv-reset">⏮</button><button class="cbtn sv-step">Step ▶</button><button class="cbtn sv-play">▶ Play</button>
      speed <input class="sv-speed" type="range" min="1" max="60" value="20"> <span class="sv-stat muted small"></span></div>
      <div class="sv-bars"></div><div class="sv-msg small muted"></div>
      <p class="muted small">Yellow = being compared, red = being written or swapped, green = in final position. Count the comparisons: try 64 reversed elements with insertion sort, then with merge sort.</p>`;
    const bars = el.querySelector(".sv-bars"), stat = el.querySelector(".sv-stat"), msg = el.querySelector(".sv-msg");
    function makeData() {
      const kind = el.querySelector(".sv-kind").value;
      data = Array.from({ length: n }, (_, i) => i + 1);
      if (kind === "rev") data.reverse();
      else if (kind === "few") data = data.map(() => 1 + Math.floor(Math.random() * 5) * (n / 5));
      else for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [data[i], data[j]] = [data[j], data[i]]; }
      if (kind === "near") { data.sort((x, y) => x - y); for (let k = 0; k < Math.max(1, n / 12); k++) { const i = Math.floor(Math.random() * (n - 1)); [data[i], data[i + 1]] = [data[i + 1], data[i]]; } }
    }
    function record() {
      const A = data.slice(), T = [];
      const cmp = (i, j) => { T.push({ t: "cmp", i, j }); return A[i] - A[j]; };
      const swap = (i, j) => { T.push({ t: "swap", i, j }); [A[i], A[j]] = [A[j], A[i]]; };
      const set = (i, v) => { T.push({ t: "set", i, v }); A[i] = v; };
      const done = (i) => T.push({ t: "done", i });
      if (alg === "insertion") {
        for (let i = 1; i < n; i++) for (let j = i; j > 0 && cmp(j - 1, j) > 0; j--) swap(j - 1, j);
      } else if (alg === "selection") {
        for (let i = 0; i < n - 1; i++) { let m = i; for (let j = i + 1; j < n; j++) if (cmp(j, m) < 0) m = j; if (m !== i) swap(i, m); done(i); }
      } else if (alg === "merge") {
        const ms = (lo, hi) => { if (hi - lo < 2) return; const mid = (lo + hi) >> 1; ms(lo, mid); ms(mid, hi);
          const aux = A.slice(lo, hi); let i = 0, j = mid - lo, k = lo; const L = mid - lo, R = hi - lo;
          while (i < L && j < R) { T.push({ t: "cmp", i: lo + i, j: lo + j }); set(k++, aux[i] <= aux[j] ? aux[i++] : aux[j++]); }
          while (i < L) set(k++, aux[i++]); while (j < R) set(k++, aux[j++]); };
        ms(0, n);
      } else if (alg === "quick") {
        const qs = (lo, hi) => { if (lo > hi) return; if (lo === hi) { done(lo); return; } let i = lo;
          for (let j = lo; j < hi; j++) if (cmp(j, hi) < 0) { if (i !== j) swap(i, j); i++; }
          if (i !== hi) swap(i, hi); done(i); qs(lo, i - 1); qs(i + 1, hi); };
        qs(0, n - 1);
      } else {
        const sift = (i, end) => { for (;;) { let l = 2 * i + 1, m = i; if (l < end && cmp(l, m) > 0) m = l; if (l + 1 < end && cmp(l + 1, m) > 0) m = l + 1; if (m === i) return; swap(i, m); i = m; } };
        for (let i = (n >> 1) - 1; i >= 0; i--) sift(i, n);
        for (let end = n - 1; end > 0; end--) { swap(0, end); done(end); sift(0, end); }
      }
      for (let i = 0; i < n; i++) T.push({ t: "done", i });
      trace = T;
    }
    function reset() { stop(); makeData(); record(); pos = 0; disp = data.slice(); draw(null); }
    function counts(upto) { let c = 0, w = 0; for (let k = 0; k < upto; k++) { const e = trace[k]; if (e.t === "cmp") c++; else if (e.t === "swap") w += 2; else if (e.t === "set") w++; } return [c, w]; }
    const doneSet = new Set();
    function draw(ev) {
      const mx = Math.max(...disp);
      let h = "";
      for (let i = 0; i < n; i++) {
        let cls = doneSet.has(i) ? "done" : "";
        if (ev && (ev.t === "cmp") && (ev.i === i || ev.j === i)) cls = "cmp";
        if (ev && (ev.t === "swap") && (ev.i === i || ev.j === i)) cls = "wr";
        if (ev && ev.t === "set" && ev.i === i) cls = "wr";
        h += `<div class="sv-bar ${cls}" style="height:${(disp[i] / mx) * 100}%" title="${disp[i]}"></div>`;
      }
      bars.innerHTML = h;
      const [c, w] = counts(pos);
      stat.textContent = `step ${pos}/${trace.length} · comparisons ${c} · writes ${w}`;
      msg.textContent = !ev ? "Press Step or Play." : ev.t === "cmp" ? `compare a[${ev.i}]=${disp[ev.i]} with a[${ev.j}]=${disp[ev.j]}` :
        ev.t === "swap" ? `swap a[${ev.i}] and a[${ev.j}]` : ev.t === "set" ? `write ${ev.v} into a[${ev.i}]` : pos >= trace.length ? `sorted — ${c} comparisons for n = ${n} (n log₂ n ≈ ${Math.round(n * Math.log2(n))}, n²/2 = ${n * n / 2})` : `a[${ev.i}] is in its final position`;
    }
    function step() {
      if (pos >= trace.length) { stop(); return; }
      const ev = trace[pos++];
      if (ev.t === "swap") [disp[ev.i], disp[ev.j]] = [disp[ev.j], disp[ev.i]];
      else if (ev.t === "set") disp[ev.i] = ev.v;
      else if (ev.t === "done") doneSet.add(ev.i);
      draw(ev);
    }
    function stop() { if (timer) clearInterval(timer); timer = null; el.querySelector(".sv-play").textContent = "▶ Play"; }
    function play() { if (timer) { stop(); return; } if (pos >= trace.length) { pos = 0; disp = data.slice(); doneSet.clear(); }
      el.querySelector(".sv-play").textContent = "⏸ Pause";
      timer = setInterval(() => { const k = Math.max(1, Math.round(+el.querySelector(".sv-speed").value / 12)); for (let i = 0; i < k; i++) step(); }, Math.max(15, 600 / +el.querySelector(".sv-speed").value)); }
    el.querySelector(".sv-step").onclick = () => { stop(); step(); };
    el.querySelector(".sv-play").onclick = play;
    el.querySelector(".sv-reset").onclick = () => { stop(); pos = 0; disp = data.slice(); doneSet.clear(); draw(null); };
    el.querySelector(".sv-new").onclick = () => { doneSet.clear(); reset(); };
    el.querySelector(".sv-kind").onchange = () => { doneSet.clear(); reset(); };
    el.querySelector(".sv-alg").onchange = (e) => { alg = e.target.value; stop(); record(); pos = 0; disp = data.slice(); doneSet.clear(); draw(null); };
    el.querySelector(".sv-n").onchange = (e) => { n = +e.target.value; doneSet.clear(); reset(); };
    reset();
  };

  /* -------------------------------------------- binary search (lower bound) */
  W.bsearch = (el, a) => {
    let arr = [], target = 0, lo = 0, hi = 0, mid = -1, log = [], fin = false;
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Binary search: lower_bound</b></div>
      <div class="w-row">find first index with a[i] ≥ <input class="bs-t" type="text" size="5"> <button class="cbtn bs-step">Step ▶</button><button class="cbtn bs-run">Run all</button><button class="cbtn bs-new">New array</button></div>
      <div class="bs-cells"></div><ol class="bs-log small"></ol>
      <p class="muted small">Invariant: every index &lt; lo holds a value &lt; target, every index ≥ hi holds a value ≥ target. The live range [lo, hi) halves each step, so 16 elements need at most 5 steps and a million need 20.</p>`;
    const cells = el.querySelector(".bs-cells"), logEl = el.querySelector(".bs-log"), tin = el.querySelector(".bs-t");
    function newArr() { let v = Math.floor(Math.random() * 5); arr = Array.from({ length: 16 }, () => (v += Math.floor(Math.random() * 7))); target = +(a.target || arr[Math.floor(Math.random() * 16)] + (Math.random() < 0.3 ? 1 : 0)); tin.value = target; restart(); }
    function restart() { lo = 0; hi = arr.length; mid = -1; log = []; fin = false; draw(); }
    function draw() {
      cells.innerHTML = arr.map((v, i) => { const out = i < lo || i >= hi; const tags = [i === lo && !fin ? "lo" : "", i === mid ? "mid" : "", i === hi && !fin ? "hi" : "", fin && i === lo ? "answer" : ""].filter(Boolean).join(" ");
        return `<div class="bs-c ${out ? "out" : ""} ${i === mid ? "mid" : ""} ${fin && i === lo ? "ans" : ""}"><span class="bs-i">${i}</span><b>${v}</b><span class="bs-tag">${tags}</span></div>`; }).join("") +
        `<div class="bs-c end ${fin && lo === arr.length ? "ans" : ""}"><span class="bs-i">${arr.length}</span><b>·</b><span class="bs-tag">${hi === arr.length && !fin ? "hi" : ""}${fin && lo === arr.length ? "answer" : ""}</span></div>`;
      logEl.innerHTML = log.map((l) => `<li>${l}</li>`).join("");
    }
    function step() {
      if (fin) return;
      if (lo >= hi) { fin = true; mid = -1; log.push(`lo == hi == ${lo}: answer index ${lo}${lo < arr.length ? ` (a[${lo}] = ${arr[lo]})` : " (past the end: every element is smaller)"}`); draw(); return; }
      mid = lo + ((hi - lo) >> 1);
      if (arr[mid] < target) { log.push(`mid = ${lo} + (${hi} − ${lo})/2 = ${mid}; a[${mid}] = ${arr[mid]} &lt; ${target} → lo = ${mid + 1}`); lo = mid + 1; }
      else { log.push(`mid = ${lo} + (${hi} − ${lo})/2 = ${mid}; a[${mid}] = ${arr[mid]} ≥ ${target} → hi = ${mid}`); hi = mid; }
      draw();
    }
    tin.oninput = () => { target = +tin.value || 0; restart(); };
    el.querySelector(".bs-step").onclick = step;
    el.querySelector(".bs-run").onclick = () => { let g = 0; while (!fin && g++ < 40) step(); };
    el.querySelector(".bs-new").onclick = newArr;
    newArr();
  };

  /* -------------------------------------------- growth of functions */
  W.bigo = (el) => {
    const F = [["log₂ n", (n) => Math.log2(n), "#3fb57a"], ["n", (n) => n, "#4c8bf5"], ["n log₂ n", (n) => n * Math.log2(n), "#f2a93b"], ["n²", (n) => n * n, "#d9534f"], ["2ⁿ", (n) => Math.pow(2, n), "#8e5bd6"]];
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>How running time grows</b></div>
      <div class="w-row">plot n from 1 to <input class="bo-n" type="range" min="8" max="64" value="32"> <b class="bo-nv"></b>
      <label><input class="bo-log" type="checkbox" checked> logarithmic y-axis</label></div>
      <svg class="bo-svg" viewBox="0 0 640 260" width="640"></svg>
      <div class="w-row">table at n = <select class="bo-sel">${[10, 1000, 1e6, 1e9].map((v) => `<option value="${v}" ${v === 1e6 ? "selected" : ""}>${v.toLocaleString("en")}</option>`).join("")}</select> <span class="muted small">(time assumes 10⁹ simple operations per second)</span></div>
      <table class="bo-tab"></table>`;
    const svg = el.querySelector(".bo-svg");
    const fmtT = (ops) => { const s = ops / 1e9; if (!isFinite(s) || s > 3e17) return "longer than the age of the universe"; if (s < 1e-6) return (s * 1e9).toFixed(0) + " ns"; if (s < 1e-3) return (s * 1e6).toFixed(1) + " µs"; if (s < 1) return (s * 1e3).toFixed(1) + " ms"; if (s < 3600) return s.toFixed(1) + " s"; if (s < 86400 * 365) return (s / 3600).toFixed(1) + " hours"; return (s / 86400 / 365).toExponential(1) + " years"; };
    function render() {
      const N = +el.querySelector(".bo-n").value, lg = el.querySelector(".bo-log").checked; el.querySelector(".bo-nv").textContent = N;
      const top = lg ? Math.log10(Math.pow(2, N)) : N * N * 1.05;
      const X = (n) => 40 + (n - 1) / (N - 1) * 500, Y = (v) => { const t = lg ? Math.log10(Math.max(v, 1)) : Math.min(v, top); return 240 - t / top * 225; };
      let h = `<line x1="40" y1="240" x2="545" y2="240" stroke="currentColor" opacity=".3"/><line x1="40" y1="10" x2="40" y2="240" stroke="currentColor" opacity=".3"/>`;
      if (lg) for (let e = 0; e <= top; e += Math.max(1, Math.round(top / 6))) h += `<text x="36" y="${Y(Math.pow(10, e)) + 4}" text-anchor="end" font-size="10" fill="currentColor" opacity=".55">10${e ? "^" + e : "⁰"}</text><line x1="40" x2="545" y1="${Y(Math.pow(10, e))}" y2="${Y(Math.pow(10, e))}" stroke="currentColor" opacity=".08"/>`;
      const labels = [];
      F.forEach(([name, f, col]) => { let d = ""; for (let n = 1; n <= N; n += 0.25) d += (d ? "L" : "M") + X(n).toFixed(1) + "," + Y(f(n)).toFixed(1);
        h += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.5"/>`; labels.push([Y(f(N)), name, col]); });
      labels.sort((p, q) => q[0] - p[0]);
      for (let i = 1; i < labels.length; i++) if (labels[i - 1][0] - labels[i][0] < 15) labels[i][0] = labels[i - 1][0] - 15;
      labels.forEach(([y, name, col]) => (h += `<text x="550" y="${Math.max(12, y + 4)}" font-size="13" font-weight="700" fill="${col}">${name}</text>`));
      h += `<text x="545" y="256" text-anchor="end" font-size="12" fill="currentColor" opacity=".6">n = ${N}</text>${lg ? "" : '<text x="44" y="22" font-size="12" fill="currentColor" opacity=".6">operations (y-axis clipped at n²)</text>'}`;
      svg.innerHTML = h;
      const n = +el.querySelector(".bo-sel").value;
      el.querySelector(".bo-tab").innerHTML = "<tr><th>complexity</th><th>operations</th><th>time</th></tr>" + F.map(([name, f, col]) => { const v = f(n);
        return `<tr><td style="color:${col};font-weight:700">O(${name})</td><td>${!isFinite(v) || v > 1e300 ? "≈ 10^" + Math.round(n * Math.log10(2)).toLocaleString("en") : v < 1e6 ? Math.round(v).toLocaleString("en") : v.toExponential(2)}</td><td>${fmtT(v)}</td></tr>`; }).join("");
    }
    el.querySelectorAll("input,select").forEach((i) => (i.oninput = render));
    render();
  };

  /* -------------------------------------------- edit distance DP table */
  W.editdist = (el, a) => {
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Dynamic programming: edit distance</b></div>
      <div class="w-row">from <input class="ed-a" type="text" size="10" value="${esc(a.a || "kitten")}"> to <input class="ed-b" type="text" size="10" value="${esc(a.b || "sitting")}">
      <button class="cbtn ed-step">Fill next cell ▶</button><button class="cbtn ed-row">Fill row</button><button class="cbtn ed-all">Fill all</button><button class="cbtn ed-reset">⏮</button></div>
      <div class="ed-wrap"><table class="ed-tab"></table></div><div class="ed-msg small"></div>
      <p class="muted small">D[i][j] = edits to turn the first i letters of the top word into the first j letters of the other. Each cell needs only its three neighbours: ↖ (replace or match), ↑ (delete), ← (insert).</p>`;
    let A, B, D, k, cur;
    const tab = el.querySelector(".ed-tab"), msg = el.querySelector(".ed-msg");
    function init() {
      A = el.querySelector(".ed-a").value.slice(0, 12); B = el.querySelector(".ed-b").value.slice(0, 12);
      D = Array.from({ length: A.length + 1 }, (_, i) => Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : null)));
      k = 0; cur = null; draw("Row 0 and column 0 are filled: turning a prefix into the empty string (or back) costs its length.");
    }
    const cells = () => A.length * B.length;
    function fillOne() {
      if (k >= cells()) return false;
      const i = Math.floor(k / B.length) + 1, j = (k % B.length) + 1; k++;
      const same = A[i - 1] === B[j - 1], d = D[i - 1][j - 1] + (same ? 0 : 1), up = D[i - 1][j] + 1, lf = D[i][j - 1] + 1;
      D[i][j] = Math.min(d, up, lf); cur = [i, j];
      msg.innerHTML = `D[${i}][${j}]: '${esc(A[i - 1])}' vs '${esc(B[j - 1])}' — ↖ ${D[i - 1][j - 1]}${same ? " + 0 (match)" : " + 1 (replace)"} = ${d}, ↑ ${D[i - 1][j]} + 1 = ${up}, ← ${D[i][j - 1]} + 1 = ${lf} → <b>${D[i][j]}</b>`;
      return true;
    }
    function path() { const P = new Set(); if (k < cells()) return P; let i = A.length, j = B.length; P.add(i + "," + j);
      while (i > 0 || j > 0) { if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1)) { i--; j--; } else if (i > 0 && D[i][j] === D[i - 1][j] + 1) i--; else j--; P.add(i + "," + j); } return P; }
    function draw(text) {
      const P = path();
      let h = `<tr><th></th><th>ε</th>${[...B].map((c) => `<th>${esc(c)}</th>`).join("")}</tr>`;
      for (let i = 0; i <= A.length; i++) {
        h += `<tr><th>${i ? esc(A[i - 1]) : "ε"}</th>`;
        for (let j = 0; j <= B.length; j++) {
          let cls = D[i][j] === null ? "empty" : "";
          if (cur && cur[0] === i && cur[1] === j) cls += " cur";
          else if (cur && ((cur[0] - 1 === i && cur[1] - 1 === j) || (cur[0] - 1 === i && cur[1] === j) || (cur[0] === i && cur[1] - 1 === j))) cls += " dep";
          if (P.has(i + "," + j)) cls += " path";
          h += `<td class="${cls}">${D[i][j] === null ? "" : D[i][j]}</td>`;
        }
        h += "</tr>";
      }
      tab.innerHTML = h;
      if (text) msg.innerHTML = text;
      if (k >= cells() && A.length && B.length) msg.innerHTML += `<br><b>Edit distance = ${D[A.length][B.length]}</b>. The highlighted path from the bottom-right corner traces one optimal sequence of edits.`;
    }
    el.querySelector(".ed-step").onclick = () => { fillOne(); draw(); };
    el.querySelector(".ed-row").onclick = () => { const r = Math.floor(k / Math.max(1, B.length)); while (k < cells() && Math.floor(k / B.length) === r) fillOne(); draw(); };
    el.querySelector(".ed-all").onclick = () => { while (fillOne()); cur = null; draw(); };
    el.querySelector(".ed-reset").onclick = init;
    el.querySelectorAll("input").forEach((i) => (i.oninput = init));
    init();
  };


  /* -------------------------------------------- cache simulator for 2D traversal */
  W.cachesim = (el, a) => {
    const R = +(a.rows || 8), C = +(a.cols || 16);
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Cache simulator: traversal order vs. cache hits</b></div>
      <div class="w-row">order <select class="cs-ord"><option value="row">row by row: a[i][j], j inner</option><option value="col">column by column: a[i][j], i inner</option><option value="blk">blocked 4×4 tiles</option></select>
      cache line <select class="cs-line"><option value="4">16 B (4 ints)</option><option value="8">32 B (8 ints)</option><option value="16" selected>64 B (16 ints)</option></select>
      cache holds <select class="cs-cap"><option>2</option><option selected>4</option><option>8</option></select> lines (LRU)</div>
      <div class="w-row"><button class="cbtn cs-reset">⏮</button><button class="cbtn cs-step">Step ▶</button><button class="cbtn cs-play">▶ Play</button><button class="cbtn cs-all">Run all</button> <span class="cs-stat small"></span></div>
      <div class="cs-grid" style="grid-template-columns:repeat(${C},1fr)"></div>
      <div class="cs-cache small"></div>
      <p class="muted small">int a[${R}][${C}] in row-major order: each tint band is one cache line. A <b class="t-bad">miss</b> loads the whole line from memory (~100 ns); later accesses to the same line are <b class="t-good">hits</b> (~1 ns) — until the line is evicted.</p>`;
    let order = [], k = 0, cache = [], hits = 0, misses = 0, state = [], timer = null;
    const grid = el.querySelector(".cs-grid"), stat = el.querySelector(".cs-stat"), cv = el.querySelector(".cs-cache");
    const L = () => +el.querySelector(".cs-line").value, CAP = () => +el.querySelector(".cs-cap").value;
    function build() {
      const o = el.querySelector(".cs-ord").value; order = [];
      if (o === "row") { for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) order.push(i * C + j); }
      else if (o === "col") { for (let j = 0; j < C; j++) for (let i = 0; i < R; i++) order.push(i * C + j); }
      else { for (let bi = 0; bi < R; bi += 4) for (let bj = 0; bj < C; bj += 4) for (let i = bi; i < bi + 4; i++) for (let j = bj; j < bj + 4; j++) order.push(i * C + j); }
      k = 0; cache = []; hits = 0; misses = 0; state = new Array(R * C).fill(""); draw(-1);
    }
    function access() {
      if (k >= order.length) { stop(); return; }
      const idx = order[k++], line = Math.floor(idx / L()), pos = cache.indexOf(line);
      if (pos >= 0) { hits++; cache.splice(pos, 1); cache.push(line); state[idx] = "hit"; }
      else { misses++; cache.push(line); if (cache.length > CAP()) cache.shift(); state[idx] = "miss"; }
      draw(idx);
    }
    function draw(cur) {
      let h = "";
      for (let idx = 0; idx < R * C; idx++) {
        const line = Math.floor(idx / L()), cached = cache.includes(line);
        h += `<div class="cs-c b${line % 2} ${state[idx]} ${cached ? "in" : ""} ${idx === cur ? "cur" : ""}" title="a[${Math.floor(idx / C)}][${idx % C}] · line ${line}"></div>`;
      }
      grid.innerHTML = h;
      const tot = hits + misses;
      stat.innerHTML = `accesses ${tot}/${order.length} · <b class="t-good">hits ${hits}</b> · <b class="t-bad">misses ${misses}</b>${tot ? ` · hit rate ${(100 * hits / tot).toFixed(0)}%` : ""}`;
      cv.innerHTML = "cache (most recently used last): " + (cache.length ? cache.map((l) => `<span class="cs-line">line ${l}: a[${Math.floor(l * L() / C)}][${(l * L()) % C}…${(l * L()) % C + L() - 1}]</span>`).join(" ") : "<i>empty</i>");
    }
    function stop() { if (timer) clearInterval(timer); timer = null; el.querySelector(".cs-play").textContent = "▶ Play"; }
    el.querySelector(".cs-step").onclick = () => { stop(); access(); };
    el.querySelector(".cs-play").onclick = () => { if (timer) { stop(); return; } if (k >= order.length) build(); el.querySelector(".cs-play").textContent = "⏸ Pause"; timer = setInterval(access, 70); };
    el.querySelector(".cs-all").onclick = () => { stop(); while (k < order.length) access(); };
    el.querySelector(".cs-reset").onclick = () => { stop(); build(); };
    el.querySelectorAll("select").forEach((x) => (x.onchange = () => { stop(); build(); }));
    build();
  };


  /* -------------------------------------------- Amdahl's law */
  W.amdahl = (el, a) => {
    el.innerHTML = `<div class="w-head"><span class="w-tag">Widget</span><b>Amdahl's law: how much can threads help?</b></div>
      <div class="w-row">parallel fraction p <input class="am-p" type="range" min="0" max="100" value="${+(a.p || 90)}"> <b class="am-pv"></b>
      threads N <input class="am-n" type="range" min="1" max="64" value="${+(a.n || 8)}"> <b class="am-nv"></b></div>
      <svg class="am-svg" viewBox="0 0 640 250" width="640"></svg><div class="am-out small"></div>
      <p class="muted small">speedup(N) = 1 / ((1 − p) + p / N). The serial part (1 − p) never gets faster, so the speedup can never exceed 1 / (1 − p) — 10× for p = 90%, however many cores you add.</p>`;
    const svg = el.querySelector(".am-svg"), out = el.querySelector(".am-out");
    const sp = (p, n) => 1 / ((1 - p) + p / n);
    function render() {
      const p = +el.querySelector(".am-p").value / 100, N = +el.querySelector(".am-n").value;
      el.querySelector(".am-pv").textContent = Math.round(p * 100) + "%"; el.querySelector(".am-nv").textContent = N;
      const X = (n) => 40 + (n - 1) / 63 * 560, Y = (s) => 230 - (s - 1) / 39 * 210;
      let h = `<line x1="40" y1="230" x2="600" y2="230" stroke="currentColor" opacity=".3"/><line x1="40" y1="20" x2="40" y2="230" stroke="currentColor" opacity=".3"/>`;
      for (const t of [1, 10, 20, 30, 40]) h += `<text x="34" y="${Y(t) + 4}" text-anchor="end" font-size="10" fill="currentColor" opacity=".6">${t}×</text>`;
      for (const t of [1, 16, 32, 48, 64]) h += `<text x="${X(t)}" y="245" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">${t}</text>`;
      h += `<path d="M${X(1)},${Y(1)} L${X(40)},${Y(40)}" stroke="currentColor" opacity=".25" stroke-dasharray="4 4" fill="none"/><text x="${X(38)}" y="${Y(40) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".5">ideal (linear)</text>`;
      const curve = (pp, col, w) => { let d = ""; for (let n = 1; n <= 64; n++) d += (d ? "L" : "M") + X(n).toFixed(1) + "," + Y(Math.min(40, sp(pp, n))).toFixed(1); return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}"/>`; };
      [[0.5, "#999"], [0.75, "#aaa"], [0.95, "#bbb"], [0.99, "#ccc"]].forEach(([pp, c]) => { h += curve(pp, c, 1.2); h += `<text x="604" y="${Y(Math.min(40, sp(pp, 64))) + 4}" font-size="10" fill="currentColor" opacity=".55">${pp * 100}%</text>`; });
      h += curve(p, "#2856b6", 3);
      h += `<circle cx="${X(N)}" cy="${Y(Math.min(40, sp(p, N)))}" r="6" fill="#f2b632" stroke="#2856b6" stroke-width="2"/>`;
      svg.innerHTML = h;
      out.innerHTML = `With p = ${Math.round(p * 100)}% and N = ${N}: speedup <b>${sp(p, N).toFixed(2)}×</b>, efficiency ${(100 * sp(p, N) / N).toFixed(0)}% per thread. Upper limit with infinitely many threads: <b>${p < 1 ? (1 / (1 - p)).toFixed(1) + "×" : "∞"}</b>.`;
    }
    el.querySelectorAll("input").forEach((i) => (i.oninput = render));
    render();
  };

  function init() {
    document.querySelectorAll(".widget").forEach((el) => {
      const f = W[el.dataset.widget];
      if (!f) { el.innerHTML = '<div class="muted">Unknown widget: ' + esc(el.dataset.widget) + "</div>"; return; }
      try { f(el, args(el.dataset.args)); } catch (e) { console.error("[CM] widget", e); el.innerHTML = '<div class="muted">This widget failed to load.</div>'; }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
