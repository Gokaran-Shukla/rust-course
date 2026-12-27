#!/usr/bin/env python3
"""Static-site builder for the Rust Mastery course.

Reads content/NN-slug.md and produces a self-contained website in docs/ (GitHub Pages).

Custom syntax on top of Markdown
--------------------------------
Code fences
    ```rust              runnable + editable; must compile warning-free and exit 0 (tools/check.py)
    ```rust error E0382  runnable; must FAIL to compile (the borrow checker / type error is the lesson)
    ```rust panic        runnable; panics on purpose
    ```rust warn         runnable; compiles WITH a warning on purpose
    ```rust miri         runnable with 🔬 Miri pre-ticked: undefined behaviour in unsafe code
    ```rust noexec       runnable; compiles, but runs forever / needs a network (servers)
    ```rust crates       runnable; uses popular crates.io crates the Rust Playground provides
    ```rust norun        display only (fragments, external crates)

Blocks
    :::quiz single|multi       - [ ] wrong / - [x] right / > explanation
    :::answer [summary]        collapsible full solution
    :::note|warn|deep|tip [title]
    :::start                   the "start here" card of a module: "plain: text", "can: text" (repeatable), "words: a, b, c"
    :::books                   further reading: one "bookkey | where | why" per line (keys: content/_books.json)
    :::merge                   "five books, one chapter": "all: text", "bookkey | what it adds" lines, "differ: text"
                               (the chapter numbers come from content/_fivebooks.json; the build checks that they agree)
    :::hint                    inside an exercise prompt: a collapsed hint
    :::exercise Title          prompt, ```rust starter, ```rust solution, ```rust tests, then
                               solution walkthrough (markdown, shown with the solution)
    :::mem Title               step-by-step memory diagram (see parse_mem)
    :::flow [caption]          pipeline diagram: one chain per line, "a -> [tool] -> b"
    :::cells [caption]         array/byte diagram: "int a[5] = 3 7 1 9 4" + options
    :::layout struct Name      struct layout with offsets & padding (x86-64 sizes)
    :::memmap [caption]        process address-space diagram: "label | note"
    :::figure [caption]        raw SVG/HTML figure
    :::widget name [args]      interactive widget (intbits, floatbits, endian, ptrarith, structpad, ascii, bitops, sortviz, bsearch, bigo, editdist, cachesim, amdahl)
"""
from __future__ import annotations

import html
import json
import re
import shutil
import sys
from pathlib import Path

import hashlib as _hashlib

def _asset_version() -> str:
    h = _hashlib.sha1()
    base = Path(__file__).resolve().parent.parent
    for f in sorted(list((base / "assets").glob("*")) + list((base / "content").rglob("*.md"))):
        if f.is_file():
            h.update(f.read_bytes())
    return h.hexdigest()[:10]

ASSET_VER = _asset_version()

import markdown
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import get_lexer_by_name, TextLexer

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
ASSETS = ROOT / "assets"
OUT = ROOT / "docs"

SITE_TITLE = "Rust Mastery"
SITE_TAGLINE = "Learn Rust from first principles: ownership, borrowing, memory, traits, concurrency and systems programming"
MD_EXT = ["tables", "sane_lists", "attr_list", "md_in_html"]
esc = html.escape
BOOKS: dict = json.loads((CONTENT / "_books.json").read_text())
FIVE: dict = json.loads((CONTENT / "_fivebooks.json").read_text())   # book -> [[chapter, title, "section section ..."]]
SHORT = {"trpl": "The Rust Book", "progrust": "Programming Rust", "rustaceans": "Rust for Rustaceans", "atomics": "Atomics and Locks", "inaction": "Rust in Action", "effective": "Effective Rust", "nomicon": "Rustonomicon", "rbe": "Rust by Example", "asyncbook": "Async Book", "perfbook": "Rust Performance Book", "macrobook": "Little Book of Macros", "cmdline": "Command-Line Rust", "zero2prod": "Zero to Production", "samson": "Samson, Async", "handson": "Hands-on Rust", "codepro": "Code Like a Pro in Rust", "embedded": "Embedded Rust Book", "lists": "Too Many Lists", "patterns": "Rust Design Patterns", "refactoring": "Refactoring to Rust"}
READING: list = []          # (module id, book key, where, why), filled while rendering


def load_glossary() -> list[dict]:
    """content/_glossary.md: one entry per line, "term, alias, alias :: definition"."""
    out = []
    for line in (CONTENT / "_glossary.md").read_text().splitlines():
        if " :: " not in line or line.startswith("#"):
            continue
        names, d = line.split(" :: ", 1)
        names = [n.strip() for n in names.split(",") if n.strip()]
        out.append({"id": re.sub(r"[^a-z0-9]+", "-", names[0].lower()).strip("-"), "names": names, "def": d.strip()})
    return out


GLOSSARY = load_glossary()
GLOSS_BY_NAME = {n.lower(): g for g in GLOSSARY for n in g["names"]}



def parse_frontmatter(text: str) -> tuple[dict, str]:
    meta: dict = {}
    if text.startswith("---"):
        _, fm, body = text.split("---", 2)
        for line in fm.strip().splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                v = v.strip()
                if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                    v = v[1:-1]
                meta[k.strip()] = v
        return meta, body
    return meta, text


def slugify(s: str) -> str:
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"[^\w\s.-]", "", s).strip().lower()
    return re.sub(r"[\s.]+", "-", s)


def md_inline(s: str) -> str:
    out = markdown.markdown(s, extensions=MD_EXT)
    if out.startswith("<p>") and out.endswith("</p>") and out.count("<p>") == 1:
        out = out[3:-4]
    return out


# --------------------------------------------------------------------------- diagrams (static SVG)
SIZES = {"u8": (1, 1), "i8": (1, 1), "bool": (1, 1), "u16": (2, 2), "i16": (2, 2), "u32": (4, 4), "i32": (4, 4),
         "f32": (4, 4), "char": (4, 4), "u64": (8, 8), "i64": (8, 8), "f64": (8, 8), "usize": (8, 8), "isize": (8, 8),
         "u128": (16, 16), "i128": (16, 16), "&T": (8, 8), "Box<T>": (8, 8), "&str": (16, 8), "&[T]": (16, 8),
         "String": (24, 8), "Vec<T>": (24, 8), "Option<Box<T>>": (8, 8), "Rc<T>": (8, 8), "ptr": (8, 8)}
PALETTE = ["#4c8bf5", "#f2a93b", "#3fb57a", "#d9534f", "#8e6bd8", "#21a6b8", "#e36fb0", "#8a9a5b"]


def type_size(t: str) -> tuple[int, int]:
    t = t.strip()
    if t.endswith("*"):
        return 8, 8
    return SIZES[t]


def svg_wrap(svg: str, caption: str, cls: str = "") -> str:
    cap = f"<figcaption>{md_inline(caption)}</figcaption>" if caption else ""
    return f'<figure class="diagram dg-{cls}"><div class="svgbox">{svg}</div>{cap}</figure>'


def flow_svg(lines: list[str], caption: str) -> str:
    rows = [[n.strip() for n in ln.split("->")] for ln in lines if ln.strip()]
    rows_svg, y, width = [], 10, 0
    for row in rows:
        x = 10
        parts = []
        for k, node in enumerate(row):
            proc = node.startswith("[") and node.endswith("]")
            label = node[1:-1] if proc else node
            w = max(70, 8.2 * len(label) + 26)
            cls = "fproc" if proc else "ffile"
            rx = 20 if proc else 6
            parts.append(f'<rect class="{cls}" x="{x}" y="{y}" width="{w:.0f}" height="38" rx="{rx}"/>'
                         f'<text class="{cls}-t" x="{x + w / 2:.0f}" y="{y + 24}" text-anchor="middle">{esc(label)}</text>')
            if k < len(row) - 1:
                parts.append(f'<line class="farrow" x1="{x + w + 3:.0f}" y1="{y + 19}" x2="{x + w + 27:.0f}" y2="{y + 19}" marker-end="url(#ah)"/>')
            x += w + 32
        width = max(width, x)
        rows_svg.append("".join(parts))
        y += 56
    defs = '<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ahead"/></marker></defs>'
    svg = f'<svg class="dg" viewBox="0 0 {width:.0f} {y - 8}" width="{width:.0f}" role="img">{defs}{"".join(rows_svg)}</svg>'
    return svg_wrap(svg, caption, "flow")


def cells_svg(lines: list[str], caption: str) -> str:
    """First non-empty line: 'TYPE NAME[N] = v1 v2 ...'   (values separated by spaces; quote with '')
    Options (one per line): base=0x1000 | ptr=NAME:INDEX (repeatable) | hl=INDEX,INDEX | bytes | noaddr"""
    spec = lines[0].strip()
    m = re.match(r"^(.+?)\s+(\w+)\[(\d*)\]\s*=\s*(.*)$", spec)
    if not m:
        raise SyntaxError(f"bad :::cells spec: {spec}")
    typ, name, n, vals = m.group(1), m.group(2), m.group(3), m.group(4)
    values = re.findall(r"'[^']*'|\S+", vals)
    size = type_size(typ)[0] if typ in SIZES or typ.endswith("*") else 4
    base, ptrs, hl, noaddr = 0x1000, [], set(), False
    for o in lines[1:]:
        o = o.strip()
        if o.startswith("base="):
            base = int(o[5:], 0)
        elif o.startswith("ptr="):
            pn, pi = o[4:].split(":")
            ptrs.append((pn, int(pi)))
        elif o.startswith("hl="):
            hl |= {int(x) for x in o[3:].split(",")}
        elif o == "noaddr":
            noaddr = True
    cw, x0, y0 = (66 if noaddr else max(66, 8 * len(hex(base + size * len(values))) + 10)), 70, 34
    W = x0 + cw * len(values) + 20
    H = 118 + (34 if ptrs else 0)
    out = [f'<text class="dlabel" x="8" y="{y0 + 26}">{esc(name)}</text>']
    for i, v in enumerate(values):
        x = x0 + i * cw
        cls = "cell hl" if i in hl else "cell"
        out.append(f'<rect class="{cls}" x="{x}" y="{y0}" width="{cw}" height="40"/>'
                   f'<text class="cellv" x="{x + cw / 2}" y="{y0 + 26}" text-anchor="middle">{esc(v)}</text>'
                   f'<text class="idx" x="{x + cw / 2}" y="{y0 - 8}" text-anchor="middle">[{i}]</text>')
        if not noaddr:
            out.append(f'<text class="addr" x="{x + cw / 2}" y="{y0 + 58}" text-anchor="middle">{hex(base + i * size)}</text>')
    for k, (pn, pi) in enumerate(ptrs):
        x = x0 + pi * cw + cw / 2
        yb = y0 + 104 + (k % 2) * 0
        out.append(f'<line class="parrow" x1="{x}" y1="{yb - 18}" x2="{x}" y2="{y0 + 64 if not noaddr else y0 + 44}" marker-end="url(#ahp)"/>'
                   f'<text class="pname" x="{x}" y="{yb}" text-anchor="middle">{esc(pn)}</text>')
    defs = '<defs><marker id="ahp" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="pahead"/></marker></defs>'
    tag = f'<text class="dnote" x="{x0}" y="14">{esc(name)}: [{esc(typ)}; {n or len(values)}] · {size} byte{"s" if size != 1 else ""} per element</text>'
    svg = f'<svg class="dg" viewBox="0 0 {W} {H}" width="{W}" role="img">{defs}{tag}{"".join(out)}</svg>'
    return svg_wrap(svg, caption, "cells")


def struct_layout(fields: list[tuple[str, str, int]]) -> tuple[list, int, int]:
    """fields: (type, name, count) -> list of (kind, name, type, offset, size), total size, alignment"""
    off, align, items = 0, 1, []
    for typ, name, cnt in fields:
        sz, al = type_size(typ)
        align = max(align, al)
        if off % al:
            pad = al - off % al
            items.append(("pad", "", "", off, pad))
            off += pad
        items.append(("field", name, typ + (f"[{cnt}]" if cnt > 1 else ""), off, sz * cnt))
        off += sz * cnt
    if off % align:
        pad = align - off % align
        items.append(("pad", "(tail)", "", off, pad))
        off += pad
    return items, off, align


def layout_svg(title: str, lines: list[str]) -> str:
    fields = []
    for ln in lines:
        ln = ln.strip().rstrip(";")
        if not ln:
            continue
        m = re.match(r"^(.+?)\s*(\**)\s*(\w+)(?:\[(\d+)\])?$", ln)
        typ = (m.group(1) + ("*" if m.group(2) else "")).strip()
        fields.append((typ, m.group(3), int(m.group(4) or 1)))
    items, total, align = struct_layout(fields)
    bw, x0, y0 = 30, 10, 30
    per_row = 16
    rows = (total + per_row - 1) // per_row
    W = x0 + bw * per_row + 190
    H = y0 + rows * 64 + 40
    out = []
    color_i = 0
    legend = []
    for kind, name, typ, off, sz in items:
        col = PALETTE[color_i % len(PALETTE)] if kind == "field" else None
        if kind == "field":
            color_i += 1
            legend.append((col, f"{typ} {name}", off, sz))
        for b in range(off, off + sz):
            r, c = divmod(b, per_row)
            x, y = x0 + c * bw, y0 + r * 64
            if kind == "pad":
                out.append(f'<rect class="padb" x="{x}" y="{y}" width="{bw}" height="34"/>')
            else:
                out.append(f'<rect class="fieldb" style="fill:{col}" x="{x}" y="{y}" width="{bw}" height="34"/>')
            out.append(f'<text class="boff" x="{x + bw / 2}" y="{y + 48}" text-anchor="middle">{b}</text>')
        r, c = divmod(off, per_row)
        lbl = name if kind == "field" else "pad"
        out.append(f'<text class="blabel" x="{x0 + c * bw + 4}" y="{y0 + r * 64 + 22}">{esc(lbl[: max(1, sz * 4)])}</text>')
    ly = y0
    for col, txt, off, sz in legend:
        out.append(f'<rect x="{x0 + bw * per_row + 14}" y="{ly}" width="12" height="12" style="fill:{col}"/>'
                   f'<text class="leg" x="{x0 + bw * per_row + 32}" y="{ly + 11}">{esc(txt)} @{off} ({sz} B)</text>')
        ly += 18
    out.append(f'<rect class="padb" x="{x0 + bw * per_row + 14}" y="{ly}" width="12" height="12"/>'
               f'<text class="leg" x="{x0 + bw * per_row + 32}" y="{ly + 11}">padding</text>')
    W = max(W, x0 + bw * per_row + 200)
    H = max(H, ly + 30)
    head = f'<text class="dnote" x="{x0}" y="16">{esc(title)}: sizeof = {total} bytes, alignment = {align} (x86-64)</text>'
    svg = f'<svg class="dg" viewBox="0 0 {W} {H}" width="{W}" role="img">{head}{"".join(out)}</svg>'
    pad_total = sum(sz for k, *_r, sz in items if k == "pad")
    cap = f"`{title}` occupies **{total} bytes**, of which **{pad_total}** are padding."
    return svg_wrap(svg, cap, "layout")


def memmap_svg(lines: list[str], caption: str) -> str:
    segs = [tuple(p.strip() for p in ln.split("|")) for ln in lines if ln.strip()]
    W, x0, w, y = 720, 120, 230, 24
    out = ['<text class="addr" x="8" y="20">high addresses</text>']
    colors = {"stack": "#4c8bf5", "heap": "#3fb57a", "data": "#f2a93b", "bss": "#e0b356", "text": "#8e6bd8",
              "kernel": "#7f8896", "gap": "none", "mmap": "#21a6b8", "rodata": "#c58ae0"}
    for seg in segs:
        label = seg[0]
        note = seg[1] if len(seg) > 1 else ""
        key = label.split()[0].lower().strip(".")
        h = 26 if key == "gap" else 46
        col = colors.get(key, "#9aa3b2")
        if key == "gap":
            out.append(f'<rect class="gapseg" x="{x0}" y="{y}" width="{w}" height="{h}"/>'
                       f'<text class="segnote" x="{x0 + w / 2}" y="{y + 17}" text-anchor="middle">{esc(note or "⋮ unused")}</text>')
        else:
            out.append(f'<rect class="seg" style="fill:{col}" x="{x0}" y="{y}" width="{w}" height="{h}"/>'
                       f'<text class="segt" x="{x0 + w / 2}" y="{y + 28}" text-anchor="middle">{esc(label)}</text>'
                       f'<text class="segnote" x="{x0 + w + 12}" y="{y + 28}">{esc(note)}</text>')
        y += h + 2
    out.append(f'<text class="addr" x="8" y="{y + 16}">low addresses</text>')
    svg = f'<svg class="dg" viewBox="0 0 {W} {y + 26}" width="{W}" role="img">{"".join(out)}</svg>'
    return svg_wrap(svg, caption, "memmap")


# --------------------------------------------------------------------------- memory stepper
def parse_target(t: str) -> dict:
    t = t.strip()
    if t == "NULL":
        return {"null": True}
    if t in ("?", "garbage"):
        return {"garbage": True}
    dangling = t.startswith("!")
    return {"to": t.lstrip("!"), "dangling": dangling}


def parse_items(s: str) -> list[dict]:
    items = []
    for part in [p.strip() for p in s.split("|")]:
        it: dict = {}
        if "->" in part:
            lab, tgt = part.split("->", 1)
            it.update(parse_target(tgt))
            if lab.strip():
                it["label"] = lab.strip()
            it["ptr"] = True
        else:
            if re.match(r"^[A-Za-z_]\w*=", part):
                lab, val = part.split("=", 1)
                it["label"] = lab
                part = val
            it["v"] = part
        items.append(it)
    return items


def parse_mem(eid: str, lines: list[str]) -> dict:
    """```c code block (optional), then steps:
        @ LINE | caption          (LINE optional: '@ caption')
        stack NAME                frame (listed outer -> inner)
          var : type = value [*]      value '?' = uninitialised; '*' marks a change
          p : int* -> main.x [*]      pointer; targets: frame.var, frame.var[i], frame.var.f, #blk, #blk[i], NULL, ?, !#blk (dangling)
          a : int[3] = 1 | 2 | 3      array (items may be ptrs: '->#b1' or labelled 'next->#n2')
          s : struct pt = x=1 | y=2   struct
        heap
          #b1 : int[3] = 1 | 2 | 3
          #b2 (freed) : int[2] = ? | ?
        static
          msg : char[3] = 'h' | 'i' | '\\0'
    """
    code: list[str] = []
    i = 0
    if lines and lines[0].startswith("```"):
        i = 1
        while not lines[i].startswith("```"):
            code.append(lines[i]); i += 1
        i += 1
    steps, cur, region = [], None, None
    for ln in lines[i:]:
        if not ln.strip():
            continue
        if ln.startswith("@"):
            body = ln[1:].strip()
            m = re.match(r"^(\d+)\s*\|\s*(.*)$", body)
            line_no, cap = (int(m.group(1)), m.group(2)) if m else (None, body)
            cur = {"line": line_no, "caption": cap, "stack": [], "heap": [], "static": []}
            steps.append(cur); region = None
            continue
        s = ln.strip()
        m = re.match(r"^stack\s+(\w+)$", s)
        if m:
            region = {"name": m.group(1), "vars": []}
            cur["stack"].append(region); continue
        if s in ("heap", "static"):
            region = s; continue
        m = re.match(r"^(#?[\w\"'.\\]+(?: \[[^\]]*\])?)\s*(\(freed\))?\s*:\s*(.+?)\s*(=|->)\s*(.*?)\s*(\*)?$", s)
        if not m:
            raise SyntaxError(f"{eid}: bad mem line: {s}")
        name, freed, typ, op, rest, changed = m.groups()
        cell: dict = {"name": name, "type": typ}
        if freed:
            cell["freed"] = True
        if changed:
            cell["changed"] = True
        if op == "->":
            cell.update(parse_target(rest)); cell["ptr"] = True
        elif "|" in rest or "[" in typ or typ.startswith("struct") or "=" in rest.split("|")[0] and not rest.startswith("'"):
            cell["items"] = parse_items(rest)
        else:
            cell["v"] = rest
        if region == "heap":
            cur["heap"].append(cell)
        elif region == "static":
            cur["static"].append(cell)
        elif isinstance(region, dict):
            region["vars"].append(cell)
        else:
            raise SyntaxError(f"{eid}: mem line outside a region: {s}")
    return {"code": code, "steps": steps}


# --------------------------------------------------------------------------- renderer
class Renderer:
    def __init__(self, module_id: str):
        self.module_id = module_id
        self.placeholders: dict[str, str] = {}
        self.quiz_count = 0
        self.code_count = 0
        self.mem_count = 0
        self.quizzes: list[dict] = []
        self.exercises: list[str] = []
        self.current_concept = ""

    def ph(self, html_str: str) -> str:
        key = f"PHX{len(self.placeholders):05d}X"
        self.placeholders[key] = html_str
        return f"\n\n{key}\n\n"

    def render(self, body: str) -> str:
        text = self.process(body.splitlines())
        out = markdown.markdown(text, extensions=MD_EXT)
        for _ in range(8):
            changed = False
            for k, v in self.placeholders.items():
                if k in out:
                    out = out.replace(f"<p>{k}</p>", v).replace(k, v)
                    changed = True
            if not changed:
                break
        return out

    def process(self, lines: list[str]) -> str:
        out: list[str] = []
        i = 0
        while i < len(lines):
            line = lines[i]
            m = re.match(r"^##\s+(.*)$", line)
            if m:
                self.current_concept = m.group(1).strip()
            fm = re.match(r"^```(\w+)?\s*(\w+)?\s*(E\d{4})?\s*$", line)
            if fm:
                lang, mode = fm.group(1) or "text", fm.group(2) or ""
                j = i + 1
                code_lines = []
                while j < len(lines) and not lines[j].startswith("```"):
                    code_lines.append(lines[j]); j += 1
                i = j + 1
                stdin = None
                # an immediately following ```stdin block feeds this program
                k = i
                while k < len(lines) and not lines[k].strip():
                    k += 1
                if False:
                    j = k + 1
                    sl = []
                    while not lines[j].startswith("```"):
                        sl.append(lines[j]); j += 1
                    stdin = "\n".join(sl) + "\n"
                    i = j + 1
                out.append(self.ph(self.code_block("\n".join(code_lines), lang, mode, stdin)))
                continue
            bm = re.match(r"^:::(\w+)\s*(.*)$", line)
            if bm:
                kind, arg = bm.group(1), bm.group(2).strip()
                depth, j, inner, in_code = 1, i + 1, [], False
                while j < len(lines):
                    l2 = lines[j]
                    if l2.startswith("```"):
                        in_code = not in_code
                    elif not in_code:
                        if re.match(r"^:::\w+", l2):
                            depth += 1
                        elif l2.strip() == ":::":
                            depth -= 1
                            if depth == 0:
                                break
                    inner.append(l2); j += 1
                if depth != 0:
                    raise SyntaxError(f"{self.module_id}: unclosed :::{kind} at line {i + 1}")
                out.append(self.ph(self.block(kind, arg, inner)))
                i = j + 1
                continue
            out.append(line)
            i += 1
        return "\n".join(out)

    def sub_render(self, lines: list[str]) -> str:
        return markdown.markdown(self.process(lines), extensions=MD_EXT)

    def code_block(self, code: str, lang: str, mode: str, stdin: str | None = None) -> str:
        self.code_count += 1
        lex = {"rust": "rust", "text": "text", "bash": "bash", "toml": "toml", "asm": "gas", "c": "c", "python": "python"}.get(lang, lang)
        try:
            lexer = get_lexer_by_name(lex)
        except Exception:
            lexer = TextLexer()
        hl = highlight(code, lexer, HtmlFormatter(nowrap=True))
        lines = hl.rstrip("\n").split("\n")
        body = "".join(f'<span class="ln">{l}\n</span>' for l in lines)
        runnable = lang == "rust" and mode in ("", "error", "warn", "panic", "miri", "noexec", "crates")
        cls = "code" + (" runnable" if runnable else "")
        label = {"rust": "Rust", "text": "Output", "bash": "Shell", "toml": "Cargo.toml", "asm": "Assembly",
                 "c": "C", "python": "Python"}.get(lang, lang)
        label += {"norun": " · display only", "error": " · does not compile, on purpose",
                  "warn": " · triggers a warning on purpose", "panic": " · panics on purpose",
                  "miri": " · undefined behaviour: run it under 🔬 Miri", "noexec": " · runs forever / needs a network: try it locally", "crates": " · uses crates.io crates (available on the Playground)"}.get(mode, "")
        stdin_html = f'<textarea class="stdin-default" hidden>{esc(stdin)}</textarea>' if stdin is not None else ""
        return (f'<div class="{cls}" data-lang="{lang}" data-mode="{mode}">'
                f'<div class="code-head"><span class="code-label">{label}</span><span class="code-actions"></span></div>'
                f'<pre><code>{body}</code></pre><textarea class="raw" hidden>{esc(code)}</textarea>{stdin_html}</div>')

    def block(self, kind: str, arg: str, inner: list[str]) -> str:
        if kind == "quiz":
            return self.quiz(arg or "single", inner)
        if kind == "exercise":
            return self.exercise(arg, inner)
        if kind == "answer":
            summary = esc(arg) if arg else "Show the full answer (line by line)"
            return (f'<details class="answer"><summary>{summary}</summary>'
                    f'<div class="answer-body">{self.sub_render(inner)}</div></details>')
        if kind in ("note", "warn", "deep", "tip"):
            titles = {"note": "Note", "warn": "Watch out", "deep": "Under the hood", "tip": "Pro tip"}
            return (f'<aside class="callout {kind}"><div class="callout-title">{esc(arg) if arg else titles[kind]}</div>'
                    f'{self.sub_render(inner)}</aside>')
        if kind == "start":
            return self.start_card(inner)
        if kind == "books":
            return self.books(inner)
        if kind == "merge":
            return self.merge(inner)
        if kind == "hint":
            return (f'<details class="hintbox"><summary>Need a hint?</summary>'
                    f'<div>{self.sub_render(inner)}</div></details>')
        if kind == "flow":
            return flow_svg(inner, arg)
        if kind == "cells":
            body = [l for l in inner if l.strip()]
            cap = ""
            if body and body[-1].startswith("caption:"):
                cap = body.pop()[8:].strip()
            return cells_svg(body, cap or arg)
        if kind == "layout":
            return layout_svg(arg, inner)
        if kind == "memmap":
            return memmap_svg(inner, arg)
        if kind == "figure":
            return f'<figure class="diagram custom"><div class="svgbox">{chr(10).join(inner)}</div>' + (
                f"<figcaption>{md_inline(arg)}</figcaption>" if arg else "") + "</figure>"
        if kind == "widget":
            parts = arg.split(None, 1)
            return (f'<div class="widget" data-widget="{esc(parts[0])}" data-args="{esc(parts[1] if len(parts) > 1 else "")}">'
                    f'<div class="widget-loading muted">Loading interactive widget…</div></div>')
        if kind == "mem":
            self.mem_count += 1
            data = parse_mem(f"{self.module_id}-mem{self.mem_count}", inner)
            return (f'<div class="memviz" data-title="{esc(arg)}"><script type="application/json">'
                    f'{json.dumps(data).replace("</", "<\\/")}</script>'
                    f'<div class="memviz-loading muted">Loading memory diagram…</div></div>')
        raise SyntaxError(f"{self.module_id}: unknown block :::{kind}")

    def start_card(self, lines: list[str]) -> str:
        plain, can, words = [], [], []
        for l in lines:
            k, _, v = l.partition(":")
            if k == "plain":
                plain.append(v.strip())
            elif k == "can":
                can.append(v.strip())
            elif k == "words":
                words += [w.strip() for w in v.split(",") if w.strip()]
            elif l.strip():
                raise SyntaxError(f"{self.module_id}: bad :::start line: {l[:60]}")
        for w in words:
            if w.lower() not in GLOSS_BY_NAME:
                raise SyntaxError(f"{self.module_id}: :::start word not in the glossary: {w}")
        chips = "".join(f'<button type="button" class="gl chip" data-g="{GLOSS_BY_NAME[w.lower()]["id"]}">{esc(w)}</button>' for w in words)
        return ('<div class="startcard"><div class="sc-h">In plain words</div>' + "".join(f"<p>{md_inline(x)}</p>" for x in plain)
                + '<div class="sc-h">When you finish, you can</div><ul>' + "".join(f"<li>{md_inline(x)}</li>" for x in can) + "</ul>"
                + f'<div class="sc-h">Words you will meet <span class="sc-tip">tap one for its meaning</span></div><div class="chips">{chips}</div></div>')

    def merge(self, lines: list[str]) -> str:
        num = str(int(self.module_id[:2]))
        here: dict = {}
        for key, chs in FIVE.items():
            for n, title, refs in chs:
                secs = [r for r in refs.split() if r.split(".")[0] == num]
                if secs:
                    here.setdefault(key, []).append((n, title, secs))
        common = differ = ""
        rows, seen = [], []
        for l in lines:
            if l.startswith("all:"):
                common = l[4:].strip()
            elif l.startswith("differ:"):
                differ = l[7:].strip()
            elif l.strip():
                key, adds = [x.strip() for x in l.split("|", 1)]
                if key not in SHORT:
                    raise SyntaxError(f"{self.module_id}: :::merge names an unknown book: {key}")
                seen.append(key)
                chips = " ".join(f'<span class="chap" title="{esc(t)}">{"" if n.isalpha() else "Ch. "}{"App. " if n.isalpha() else ""}{n} <span class="muted">→ {", ".join(s)}</span></span>'
                                 for n, t, s in here.get(key, []))
                rows.append(f'<li><a href="../book-map.html#five-{key}"><b>{esc(SHORT[key])}</b></a> {md_inline(adds)}<div class="chaps">{chips}</div></li>')
        if not common or not differ:
            raise SyntaxError(f"{self.module_id}: :::merge incomplete")
        rest = [k for k in here if k not in seen]
        more = ""
        if rest:
            more = (f'<details class="morebooks"><summary>{len(rest)} more book{"s" if len(rest) != 1 else ""} with a chapter on this</summary><ul class="mergelist">'
                    + "".join(f'<li><a href="../book-map.html#five-{k}"><b>{esc(SHORT[k])}</b></a><div class="chaps">'
                              + " ".join(f'<span class="chap">{"Ch. " if n[0].isdigit() else ""}{n}: {esc(t)} <span class="muted">→ {", ".join(s)}</span></span>' for n, t, s in here[k])
                              + "</div></li>" for k in rest) + "</ul></details>")
        return (f'<div class="mergebox"><div class="sc-h">{"What they agree on" if len(rows) > 1 else "The main idea"}</div><p>{md_inline(common)}</p>'
                f'<div class="sc-h">{"What each book adds" if len(rows) > 1 else "What the book adds"}</div><ul class="mergelist">{"".join(rows)}</ul>{more}'
                f'<div class="sc-h">{"Where they differ" if len(rows) > 1 else "Good to know"}</div><p>{md_inline(differ)}</p>'
                f'<p class="small muted">"Ch. 3 → 5.1" means: topics of Chapter 3 of that book are taught in section 5.1 here.</p></div>')

    def books(self, lines: list[str]) -> str:
        items = []
        for l in lines:
            if not l.strip():
                continue
            key, where, why = [x.strip() for x in l.split("|")]
            if key not in BOOKS:
                raise SyntaxError(f"{self.module_id}: unknown book {key}")
            b = BOOKS[key]
            READING.append((self.module_id, key, where, why))
            free = '<span class="pill free">free online</span>' if b.get("free") else ""
            items.append(f'<li><a href="../bookshelf.html#{key}"><b>{esc(b["title"])}</b></a> <span class="muted">{esc(b["by"])}</span> {free}'
                         f'<div>{md_inline(where)}. {md_inline(why)}</div></li>')
        return f'<ul class="booklist">{"".join(items)}</ul>'

    def exercise(self, title: str, lines: list[str]) -> str:
        eid = f"{self.module_id}-ex{len(self.exercises) + 1}"
        self.exercises.append(eid)
        parts: dict[str, list[str]] = {}
        prompt: list[str] = []
        walk: list[str] = []
        i = 0
        while i < len(lines):
            m = re.match(r"^```rust\s+(starter|solution|tests)\s*$", lines[i])
            if m:
                j = i + 1
                body = []
                while not lines[j].startswith("```"):
                    body.append(lines[j]); j += 1
                parts[m.group(1)] = body
                i = j + 1
                continue
            (walk if "solution" in parts else prompt).append(lines[i])
            i += 1
        for need in ("starter", "solution", "tests"):
            if need not in parts:
                raise SyntaxError(f"{eid}: exercise missing ```rust {need} block")
        checks = [l.strip() for l in parts["tests"] if re.match(r"^\s*check", l)]
        test_list = "".join(f"<li><code>{esc(t[:160])}</code></li>" for t in checks)
        sol = self.code_block("\n".join(parts["solution"]), "rust", "norun")
        walk_html = self.sub_render(walk) if any(l.strip() for l in walk) else ""
        return (f'<div class="exercise" data-eid="{eid}">'
                f'<div class="ex-head"><span class="ex-tag">Exercise · auto-graded</span>'
                f'<span class="ex-title">{esc(title)}</span><span class="ex-status">not solved yet</span></div>'
                f'<div class="ex-prompt">{self.sub_render(prompt)}</div>'
                f'<textarea class="ex-starter" hidden>{esc(chr(10).join(parts["starter"]))}</textarea>'
                f'<textarea class="ex-tests" hidden>{esc(chr(10).join(parts["tests"]))}</textarea>'
                f'<div class="ex-editor-wrap"></div>'
                f'<div class="ex-actions"><button class="btn ex-run">▶ Run tests</button>'
                f'<button class="btn ghost ex-reset">↺ Reset</button>'
                f'<span class="hint">Ctrl+Enter runs the tests · compiled with rustc on the Rust Playground · your code is saved in this browser</span></div>'
                f'<div class="ex-results" hidden></div>'
                f'<details class="answer"><summary>The {len(checks)} checks your code must pass</summary>'
                f'<div class="answer-body"><ul>{test_list}</ul>'
                f'{self.code_block(chr(10).join(parts["tests"]), "rust", "norun")}</div></details>'
                f'<details class="answer"><summary>Solution with line-by-line explanation (try first!)</summary>'
                f'<div class="answer-body">{sol}{walk_html}</div></details></div>')

    def quiz(self, qtype: str, lines: list[str]) -> str:
        if qtype not in ("single", "multi"):
            raise SyntaxError(f"{self.module_id}: quiz type must be single|multi")
        self.quiz_count += 1
        qid = f"{self.module_id}-q{self.quiz_count}"
        q_lines, opts, expl, in_code = [], [], [], False
        for l in lines:
            if l.startswith("```"):
                in_code = not in_code
            m = re.match(r"^- \[([ xX])\]\s+(.*)$", l) if not in_code else None
            if m:
                opts.append((m.group(1).lower() == "x", m.group(2)))
            elif not in_code and l.startswith(">"):
                expl.append(l[1:].lstrip())
            elif opts and not in_code and l.strip() == "":
                continue
            elif not opts:
                q_lines.append(l)
            else:
                expl.append(l)
        n_correct = sum(c for c, _ in opts)
        if len(opts) < 2:
            raise SyntaxError(f"{qid}: needs >=2 options")
        if qtype == "single" and n_correct != 1:
            raise SyntaxError(f"{qid}: single quiz must have exactly one [x] (has {n_correct})")
        if qtype == "multi" and n_correct < 1:
            raise SyntaxError(f"{qid}: multi quiz needs >=1 [x]")
        q_html = self.sub_render(q_lines)
        e_html = self.sub_render(expl) if expl else ""
        inp = "radio" if qtype == "single" else "checkbox"
        badge = "Single answer" if qtype == "single" else "Multiple answers — select all that apply"
        opt_html = "".join(f'<label class="opt" data-correct="{int(c)}"><input type="{inp}" name="{qid}">'
                           f'<span class="opt-text">{md_inline(t)}</span></label>' for c, t in opts)
        self.quizzes.append({"id": qid, "type": qtype, "concept": self.current_concept, "q": q_html,
                             "options": [md_inline(t) for _, t in opts],
                             "correct": [k for k, (c, _) in enumerate(opts) if c], "explain": e_html})
        return (f'<div class="quiz" data-qid="{qid}" data-type="{qtype}">'
                f'<div class="quiz-head"><span class="quiz-tag">Quiz</span><span class="quiz-badge {qtype}">{badge}</span></div>'
                f'<div class="quiz-q">{q_html}</div><div class="opts">{opt_html}</div>'
                f'<div class="quiz-actions"><button class="btn check">Check answer</button>'
                f'<button class="btn ghost retry" hidden>Try again</button><span class="verdict" aria-live="polite"></span></div>'
                f'<div class="explain" hidden>{e_html}</div></div>')


# --------------------------------------------------------------------------- page shell
def five_foot(depth: str) -> str:
    """The five core books, named at the foot of every page."""
    links = "".join(f'<li><a href="{depth}book-map.html#five-{k}">{esc(BOOKS[k]["title"])}</a> <span class="muted">{esc(BOOKS[k]["by"])}</span></li>' for k in FIVE)
    return f'<footer class="fivefoot"><details><summary><b>The twenty books behind this course</b></summary><ol>{links}</ol></details></footer>'


def five_home() -> str:
    cards = "".join(f'<a class="fivecard" href="book-map.html#five-{k}"><b>{esc(BOOKS[k]["title"])}</b><span class="muted small">{esc(BOOKS[k]["by"])} · {esc(BOOKS[k]["ed"])}</span>'
                    f'<span class="small">{str(len(FIVE[k])) + " chapters mapped" if FIVE[k] else "merged by topic"}</span></a>' for k in FIVE)
    return (f'<h2 class="section-title">Built on twenty books</h2><p>Each module merges what these books teach about its topic, and ends with a comparison: '
            f'what they agree on, what each adds, and where they differ. <a href="book-map.html">See every chapter mapped</a>.</p><div class="fivecards">{cards}</div>')


def page(title: str, body: str, nav: str, depth: str = "", extra_head: str = "", page_id: str = "") -> str:
    foot = "" if page_id in ("home", "fivebooks") else five_foot(depth)
    return f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} · {SITE_TITLE}</title>
<meta name="description" content="{SITE_TAGLINE}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='22' fill='%23b7410e'/><text x='50' y='72' font-size='64' text-anchor='middle' fill='white' font-family='monospace' font-weight='bold'>R</text></svg>">
<script>try{{var t=localStorage.getItem('rm-theme');if(t)document.documentElement.dataset.theme=t;else if(matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.dataset.theme='dark';}}catch(e){{}}</script>
<link rel="stylesheet" href="{depth}assets/style.css?v={ASSET_VER}">
<link rel="stylesheet" href="{depth}assets/pygments.css?v={ASSET_VER}">
{extra_head}
</head>
<body data-page="{page_id}" data-root="{depth}">
<div class="progress-bar" id="readbar"></div>
<header class="topbar">
  <button class="icon-btn" id="menu-btn" aria-label="Open navigation">☰</button>
  <a class="brand" href="{depth}index.html"><span class="logo">R</span> <span>{SITE_TITLE}</span></a>
  <div class="search-wrap">
    <input id="search" type="search" placeholder="Search the course…  ( / )" autocomplete="off" aria-label="Search">
    <div id="search-results" class="search-results" hidden></div>
  </div>
  <nav class="top-links">
    <a href="{depth}start.html">Gentle Start</a>
    <a href="{depth}drills.html">Drills</a>
    <a href="{depth}cookbook.html">Cookbook</a>
    <a href="{depth}errors.html">Error Clinic</a>
    <a href="{depth}playground.html">Playground</a>
    <a href="{depth}progress.html">Progress</a>
  </nav>
  <button class="icon-btn" id="theme-btn" aria-label="Toggle dark mode">◐</button>
</header>
<div class="layout">
  <aside class="sidebar" id="sidebar">{nav}</aside>
  <main class="content" id="main">{body}{foot}</main>
</div>
<div id="toast" class="toast" hidden></div>
<div id="glpop" class="glpop" role="tooltip" hidden></div>
<script src="{depth}assets/glossary.js?v={ASSET_VER}" defer></script>
<script src="{depth}assets/search-index.js?v={ASSET_VER}" defer></script>
<script src="{depth}assets/memviz.js?v={ASSET_VER}" defer></script>
<script src="{depth}assets/widgets.js?v={ASSET_VER}" defer></script>
<script src="{depth}assets/app.js?v={ASSET_VER}" defer></script>
<script src="{depth}assets/chooser.js?v={ASSET_VER}" defer></script>
<script src="{depth}assets/extra.js?v={ASSET_VER}" defer></script>
</body>
</html>"""


FRIENDLY = [("start", "🌱 Gentle Start", "never programmed? 14 short lessons"), ("drills", "🏋 Drills", "small tasks with solutions"), ("cookbook", "🍳 Cookbook", "how do I …?"),
            ("errors", "🩺 Error Clinic", "what does this message mean?"), ("phrasebook", "🗣 Phrasebook", "from Python, C++, Java, JS"), ("chooser", "🧭 Chooser", "which type should I take?")]


def sidebar(modules: list[dict], active: str, depth: str) -> str:
    items, last = [], None
    for m in modules:
        if m["part"] != last:
            items.append(f'<li class="side-part">{esc(m["part"])}</li>')
            last = m["part"]
        cls = "active" if m["id"] == active else ""
        items.append(f'<li class="{cls}"><a href="{depth}modules/{m["id"]}.html" data-mod="{m["id"]}">'
                     f'<span class="mnum">{m["num"]}</span><span class="mtitle">{esc(m["title"])}</span>'
                     f'<span class="mprog" data-mod="{m["id"]}"></span></a></li>')
    first = "".join(f'<a href="{depth}{u}.html"><b>{t}</b><span>{d}</span></a>' for u, t, d in FRIENDLY)
    return (f'<div class="side-head">Friendly ways in</div><div class="side-friendly">{first}</div><div class="side-head">Course modules</div><ol class="modlist">{"".join(items)}</ol>'
            f'<div class="side-foot"><a href="{depth}index.html#plan">Study plan</a> · '
            f'<a href="{depth}cheatsheet.html">Cheat sheet</a> · <a href="{depth}glossary.html">Glossary</a> · '
            f'<a href="{depth}book-map.html">Book map</a> · <a href="{depth}bookshelf.html">Bookshelf</a> · <a href="{depth}playground.html">Playground</a> · '
            f'<a href="{depth}arena.html">Practice Arena</a> · <a href="{depth}progress.html">Progress</a></div>')


def card_html(m: dict) -> str:
    focus = f'<span class="pill focus">{esc(m["focus"])}</span>' if m["focus"] else ""
    return (f'<a class="card" href="modules/{m["id"]}.html" data-mod="{m["id"]}">'
            f'<div class="card-top"><span class="cnum">{m["num"]:02d}</span>{focus}</div>'
            f'<h3>{esc(m["title"])}</h3><p>{esc(m["tag"] or m["summary"])}</p>'
            f'<div class="card-foot"><span>{len(m["quizzes"])} quizzes · {len(m["exercises"])} exercises · {m["time"]}</span>'
            f'<span class="ring" data-mod="{m["id"]}"></span></div></a>')


def text_of(h: str) -> str:
    t = re.sub(r"<(script|style|textarea|svg)[^>]*>.*?</\1>", " ", h, flags=re.S)
    t = re.sub(r'<a class="anchor"[^>]*>#</a>', "", t)
    t = re.sub(r"<[^>]+>", " ", t)
    return re.sub(r"\s+", " ", html.unescape(t)).strip()


GL_SKIP = {"a", "button", "code", "pre", "textarea", "script", "style", "svg", "h1", "h2", "h3", "h4", "summary", "label", "figure", "th"}
GL_SKIP_CLASS = re.compile(r'class="[^"]*\b(?:quiz|startcard|widget|memviz|code|booklist|mergebox|ex-head|ex-actions)\b')
GL_RE = re.compile(r"(?<![\w-])(" + "|".join(re.escape(n) for n in sorted(GLOSS_BY_NAME, key=len, reverse=True)) + r")(?![\w-])", re.I)
VOID = {"br", "img", "input", "hr", "meta", "link", "source", "wbr", "path", "rect", "line", "circle"}


def add_tooltips(h: str) -> str:
    """Make the first use of each glossary term in a module's prose tappable."""
    seen: set = set()
    out, stack, skip = [], [], 0
    for tok in re.split(r"(<!--.*?-->|<[^>]+>)", h, flags=re.S):
        if tok.startswith("<"):
            m = re.match(r"<(/?)([a-zA-Z][\w-]*)", tok)
            if m and m.group(2).lower() not in VOID and not tok.endswith("/>"):
                t = m.group(2).lower()
                if m.group(1):
                    while stack:
                        t2, sk = stack.pop()
                        skip -= sk
                        if t2 == t:
                            break
                else:
                    sk = int(t in GL_SKIP or bool(GL_SKIP_CLASS.search(tok)))
                    stack.append((t, sk)); skip += sk
            out.append(tok)
            continue
        if skip or not tok.strip():
            out.append(tok)
            continue

        def sub(m):
            g = GLOSS_BY_NAME[m.group(1).lower()]
            acronyms = [n for n in g["names"] if n.isupper() or n in ("NaN", "SoA")]
            if any(n.lower() == m.group(1).lower() for n in acronyms) and m.group(1) not in acronyms:
                return m.group(0)          # "of" is not the overflow flag OF
            if g["id"] in seen:
                return m.group(0)
            seen.add(g["id"])
            return f'<button type="button" class="gl" data-g="{g["id"]}">{m.group(0)}</button>'
        out.append(GL_RE.sub(sub, tok))
    return "".join(out)


def reading_minutes(sec: str) -> int:
    """Rough reading time: prose at 180 words a minute, plus time for each quiz, exercise and program."""
    prose = re.sub(r'<div class="(?:quiz|exercise)".*?(?=<h2|<p>|<div class="(?:quiz|exercise)"|$)', " ", sec, flags=re.S)
    words = len(text_of(prose).split())
    return max(1, round(words / 180 + 1.0 * sec.count('<div class="quiz"') + 12 * sec.count('<div class="exercise"')
                        + 1.5 * sec.count('class="code runnable"') + 2 * sec.count('class="memviz"')))


def friendly_pages(modules: list[dict], nav: str) -> tuple[list, int, dict]:
    """The Gentle Start (content/start/) and the helper pages (content/extra/)."""
    docs, counts = [], {}
    (OUT / "start").mkdir()
    lessons = []
    for f in sorted((CONTENT / "start").glob("*.md")):
        meta, body = parse_frontmatter(f.read_text())
        lessons.append({"id": f.stem, "num": int(f.stem[:2]), **meta, "body": body})
    for i, l in enumerate(lessons):
        r = Renderer("start-" + l["id"])
        h = r.render(l["body"])
        h = re.sub(r"<h2>(.*?)</h2>", lambda m: f'<h2 id="{slugify(m.group(1))}">{m.group(1)}</h2>', h)
        docs.append({"u": f'start/{l["id"]}.html', "mt": f'Gentle Start {l["num"]}', "s": "", "t": l["title"], "x": text_of(h)[:2500]})
        pn = (f'<a class="prev" href="{lessons[i - 1]["id"]}.html">← {lessons[i - 1]["title"]}</a>' if i else '<a class="prev" href="../start.html">← All lessons</a>')
        pn += (f'<a class="next" href="{lessons[i + 1]["id"]}.html">{lessons[i + 1]["title"]} →</a>' if i + 1 < len(lessons) else f'<a class="next" href="../modules/{modules[0]["id"]}.html">On to Module 1 →</a>')
        dots = "".join(f'<a class="{"on" if k == i else ""}" href="{q["id"]}.html" title="{esc(q["title"])}" data-lesson="{q["id"]}">{q["num"]}</a>' for k, q in enumerate(lessons))
        body = (f'<article class="module gentle" data-lesson-id="{l["id"]}"><div class="ls-dots">{dots}</div><div class="module-hero"><div class="kicker">Gentle Start · Lesson {l["num"]} of {len(lessons)} <span class="pill">⏱ {l["time"]}</span></div>'
                f'<h1>{esc(l["title"])}</h1><p class="idea"><b>The idea:</b> {md_inline(l["idea"])}</p></div>{add_tooltips(h)}'
                f'<div class="module-done"><button class="btn ls-done" data-lesson="{l["id"]}">I\'ve done this lesson ✓</button></div><nav class="prevnext">{pn}</nav></article>')
        (OUT / "start" / f'{l["id"]}.html').write_text(page(l["title"], body, nav_depth(modules), "../", page_id="lesson"))
    cards = "".join(f'<a class="ls-card" href="start/{l["id"]}.html" data-lesson="{l["id"]}"><b>{l["num"]}. {esc(l["title"])}</b><span>{md_inline(l["idea"])}</span><span class="muted small">{l["time"]}</span></a>' for l in lessons)
    (OUT / "start.html").write_text(page("Gentle Start", f"""<h1>🌱 Gentle Start</h1>
<p class="lede">Never written a program? Or tried Rust and given up? Begin here. {len(lessons)} short lessons, one idea each, in everyday language. All you need is this page: the programs run in your browser.</p>
<p>One or two lessons a day, and in a week or two you'll have written your first real program. Every lesson has something to run, something to change, a question and a small exercise with an explained solution.</p>
<div class="ls-cards">{cards}</div>
<p>You already know another language? Then the <a href="phrasebook.html">Phrasebook</a> is quicker. You want all the details? Start with <a href="modules/{modules[0]["id"]}.html">Module 1</a>.</p>""", nav, "", page_id="start"))

    META = {"errors": ("🩺 Error Clinic", "Error Clinic", "Filter: type E0382, or a word such as moved, borrowed, usize"), "cookbook": ("🍳 Cookbook", "Cookbook", "Filter: type sort, file, random …"),
            "drills": ("🏋 Drills", "Drills", "Filter: type prime, text, ★★★ …"), "phrasebook": ("🗣 Phrasebook", "Phrasebook", ""), "chooser": ("🧭 Chooser", "Chooser", "")}
    for key, (head, title, flt) in META.items():
        r = Renderer(key)
        h = r.render((CONTENT / "extra" / f"{key}.md").read_text())
        toc = []
        h = re.sub(r"<h2>(.*?)</h2>", lambda m: toc.append(m.group(1)) or f'<h2 id="{slugify(m.group(1))}">{m.group(1)}</h2>', h)
        n = 0
        if key in ("errors", "cookbook"):                       # each h3 section becomes a collapsible entry
            parts = re.split(r"(?=<h3>|<h2 id)", h)
            out, seen = [], {}
            for part in parts:
                m = re.match(r"<h3>(.*?)</h3>(.*)", part, re.S)
                if not m:
                    out.append(part); continue
                n += 1
                sid = slugify(text_of(m.group(1)))
                seen[sid] = seen.get(sid, 0) + 1
                sid += f"-{seen[sid]}" if seen[sid] > 1 else ""
                docs.append({"u": f"{key}.html", "mt": title, "s": sid, "t": text_of(m.group(1)), "x": text_of(m.group(2))[:1200]})
                out.append(f'<details class="xitem" id="{sid}"><summary>{m.group(1)}</summary><div class="xbody">{m.group(2)}</div></details>')
            h = "".join(out)
        elif key == "drills":
            chunks = re.split(r'(?=<div class="exercise")', h)
            out = [chunks[0]]
            for c in chunks[1:]:
                tail = ""
                k = c.find("<h2 id")
                if k >= 0:
                    c, tail = c[:k], c[k:]
                t = re.search(r'class="ex-title">(.*?)</span>', c).group(1)
                eid = re.search(r'data-eid="(.*?)"', c).group(1)
                n += 1
                docs.append({"u": "drills.html", "mt": "Drills", "s": eid, "t": html.unescape(t), "x": text_of(c)[:900]})
                out.append(f'<details class="xitem drill" id="{eid}"><summary>{t} <span class="dr-ok" data-eid="{eid}"></span></summary><div class="xbody">{c}</div></details>{tail}')
            h = "".join(out)
        counts[key] = n
        jump = '<p class="xjump">' + " ".join(f'<a class="chap" href="#{slugify(t)}">{t}</a>' for t in toc) + "</p>" if len(toc) > 2 else ""
        bar = (f'<div class="xbar"><input class="gl-filter xfilter" type="search" placeholder="{flt}" aria-label="Filter"><span class="xcount muted small">{n} entries</span></div>' if flt else "")
        intro, sep, rest = h.partition("<h2 id")
        (OUT / f"{key}.html").write_text(page(title, f'<article class="module" data-extra="{key}"><h1>{head}</h1>{intro}{bar}{jump}{sep}{rest}</article>', nav, "", page_id=key))
    return docs, len(lessons), counts


def nav_depth(modules: list[dict]) -> str:
    return sidebar(modules, "", "../")


def build() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "modules").mkdir(parents=True)
    shutil.copytree(ASSETS, OUT / "assets")
    (OUT / "assets" / "pygments.css").write_text(
        HtmlFormatter(style="friendly").get_style_defs(":root[data-theme=light] .code pre")
        + "\n" + HtmlFormatter(style="monokai").get_style_defs(":root[data-theme=dark] .code pre"))
    (OUT / ".nojekyll").write_text("")

    modules = []
    for f in sorted(CONTENT.glob("[0-9][0-9]-*.md")):
        meta, body = parse_frontmatter(f.read_text())
        modules.append({"id": f.stem, "num": int(f.stem[:2]), "title": meta.get("title", f.stem),
                        "summary": meta.get("summary", ""), "focus": meta.get("focus", ""),
                        "part": meta.get("part", ""), "time": meta.get("time", ""), "body": body,
                        "tag": meta.get("tag", ""), "first": {int(x) for x in re.findall(r"\d+", meta.get("first", ""))}})

    search_docs, quizbank, manifest = [], [], []
    total_quiz = total_mem = 0
    for idx, m in enumerate(modules):
        r = Renderer(m["id"])
        content_html = r.render(m["body"])
        toc = []

        def add_anchor(match):
            level, inner = match.group(1), match.group(2)
            sid = slugify(inner)
            if level == "2":
                toc.append((sid, re.sub(r"<[^>]+>", "", inner)))
            return f'<h{level} id="{sid}"><a class="anchor" href="#{sid}">#</a>{inner}</h{level}>'

        content_html = re.sub(r"<h([23])>(.*?)</h\1>", add_anchor, content_html)
        toc_info, parts_html = {}, []
        for sec in re.split(r'(?=<h2 id=")', content_html):
            hm = re.match(r'<h2 id="([^"]+)">.*?</a>(.*?)</h2>', sec, re.S)
            sid, stitle = (hm.group(1), text_of(hm.group(2))) if hm else ("", m["title"])
            search_docs.append({"m": m["id"], "mt": f'{m["num"]:02d}. {m["title"]}', "s": sid, "t": stitle,
                                "x": text_of(sec)[:2500]})
            if not hm:
                parts_html.append(sec)
                continue
            nm = re.match(rf"{m['num']}\.(\d+)\b", stitle)
            second = bool(nm and m["first"] and int(nm.group(1)) not in m["first"])
            mins = reading_minutes(sec)
            toc_info[sid] = (mins, second)
            meta_line = (f'<div class="sec-meta">about {mins} min' + (' · <span class="second">second reading</span>' if second else "") + "</div>")
            sec = re.sub(r"(</h2>)", lambda _: "</h2>" + meta_line, sec, count=1)
            parts_html.append(f'<section class="msec" data-second="{int(second)}">{sec}</section>')
        content_html = add_tooltips("".join(parts_html))
        for q in r.quizzes:
            q["module"], q["moduleTitle"] = m["id"], m["title"]
        quizbank.extend(r.quizzes)
        total_quiz += r.quiz_count
        total_mem += r.mem_count
        manifest.append({"id": m["id"], "num": m["num"], "title": m["title"], "summary": m["summary"], "tag": m["tag"],
                         "focus": m["focus"], "time": m["time"], "part": m["part"],
                         "quizzes": [q["id"] for q in r.quizzes], "exercises": r.exercises,
                         "concepts": [{"id": s, "title": t} for s, t in toc]})
        prev_m = modules[idx - 1] if idx > 0 else None
        next_m = modules[idx + 1] if idx + 1 < len(modules) else None
        pn = '<nav class="prevnext">'
        pn += (f'<a class="prev" href="{prev_m["id"]}.html">← {prev_m["num"]:02d}. {esc(prev_m["title"])}</a>'
               if prev_m else "<span></span>")
        pn += (f'<a class="next" href="{next_m["id"]}.html">{next_m["num"]:02d}. {esc(next_m["title"])} →</a>'
               if next_m else '<a class="next" href="../progress.html">See your progress →</a>')
        pn += "</nav>"
        toc_html = "".join(f'<li class="{"t2" if toc_info[s][1] else ""}"><a href="#{s}">{esc(html.unescape(t))}</a>'
                           f' <span class="muted small">{toc_info[s][0]} min</span></li>' for s, t in toc)
        lede = (f'<p class="lede">{esc(m["tag"])}</p><details class="covers"><summary>Everything this module covers</summary><p>{esc(m["summary"])}</p></details>'
                if m["tag"] else f'<p class="lede">{esc(m["summary"])}</p>')
        pathbar = ('<div class="pathbar" role="group" aria-label="How much to show"><button type="button" data-path="all">Everything</button>'
                   '<button type="button" data-path="first">First reading only</button></div>'
                   '<p class="small muted">New to Rust? Choose <b>First reading only</b>: the more advanced sections fold away until you want them.</p>'
                   if any(v[1] for v in toc_info.values()) else "")
        focus = f'<span class="pill focus">{esc(m["focus"])}</span>' if m["focus"] else ""
        tm = f'<span class="pill">⏱ {esc(m["time"])}</span>' if m["time"] else ""
        body = f"""
<article class="module" data-module="{m['id']}">
  <div class="module-hero">
    <div class="kicker">Module {m['num']:02d} {focus}{tm}<span class="pill">{r.quiz_count} quizzes</span><span class="pill">{len(r.exercises)} exercises</span><span class="pill">{r.mem_count} memory diagrams</span></div>
    <h1>{esc(m['title'])}</h1>
    {lede}
    <div class="mod-score" data-mod="{m['id']}"></div>
  </div>
  <details class="toc"><summary>In this module: {len(toc)} sections</summary>{pathbar}<ul class="toclist">{toc_html}</ul></details>
  {content_html}
  <div class="module-done"><button class="btn" id="mark-done" data-mod="{m['id']}">Mark module as completed ✓</button></div>
  {pn}
</article>"""
        (OUT / "modules" / f"{m['id']}.html").write_text(
            page(m["title"], body, sidebar(modules, m["id"], "../"), "../", page_id="module"))

    (OUT / "assets" / "search-index.js").write_text(
        "window.CM_SEARCH=" + json.dumps(search_docs, ensure_ascii=False) + ";\n"
        "window.CM_MANIFEST=" + json.dumps(manifest, ensure_ascii=False) + ";\n")
    (OUT / "assets" / "glossary.js").write_text("window.CM_GLOSS=" + json.dumps(
        {g["id"]: [g["names"][0], md_inline(g["def"])] for g in GLOSSARY}, ensure_ascii=False) + ";\n")
    (OUT / "assets" / "quizbank.js").write_text("window.CM_QUIZBANK=" + json.dumps(quizbank, ensure_ascii=False) + ";\n")

    nav = sidebar(modules, "", "")
    extra_docs, n_lessons, counts = friendly_pages(modules, nav)
    search_docs.extend(extra_docs)
    (OUT / "assets" / "search-index.js").write_text(
        "window.CM_SEARCH=" + json.dumps(search_docs, ensure_ascii=False) + ";\n"
        "window.CM_MANIFEST=" + json.dumps(manifest, ensure_ascii=False) + ";\n")
    cards, last_part = [], None
    for m in manifest:
        if m["part"] and m["part"] != last_part:
            cards.append(f'<h3 class="part-title">{esc(m["part"])}</h3>')
            last_part = m["part"]
        cards.append(card_html(m))
    plan = CONTENT / "_plan.md"
    plan_html = Renderer("plan").render(plan.read_text()) if plan.exists() else ""
    n_ex = sum(len(m["exercises"]) for m in manifest)
    index_body = f"""
<section class="hero">
  <h1>Rust Mastery</h1>
  <p class="lede">{SITE_TAGLINE}. {len(modules)} modules, {total_quiz} quizzes, {n_ex} auto-graded exercises,
  {total_mem} step-by-step memory diagrams, and an ambitious project with a line-by-line solution after every module.
  Compile and run every example in your browser.</p>
  <div class="hero-cta">
    <a class="btn big" id="continue-btn" href="modules/{modules[0]['id']}.html">Start the course →</a>
    <a class="btn ghost big" href="playground.html">Open the playground</a>
  </div>
  <div class="hero-stats" id="hero-stats"></div>
</section>
<h2 class="section-title">Where are you starting from?</h2>
<section class="ways">
  <a href="start.html"><b>🌱 I've never programmed</b><span>{n_lessons} short lessons in everyday language, up to your first real program.</span></a>
  <a href="phrasebook.html"><b>🗣 I know another language</b><span>Python, C++, Java or JavaScript on the left, Rust on the right.</span></a>
  <a href="modules/{modules[0]['id']}.html"><b>📚 I want to understand it all</b><span>{len(modules)} modules from the first program to your own database and async runtime.</span></a>
  <a href="drills.html"><b>🏋 I want to practise</b><span>{counts['drills']} small tasks, sorted by topic and difficulty, solutions explained line by line.</span></a>
  <a href="cookbook.html"><b>🍳 I'm building something</b><span>{counts['cookbook']} ready answers to "how do I …?".</span></a>
  <a href="errors.html"><b>🩺 I have an error message</b><span>{counts['errors']} errors in plain words, with the broken and the repaired program.</span></a>
  <a href="chooser.html"><b>🧭 I don't know which type to take</b><span>Answer two questions, get a recommendation.</span></a>
</section>
<section class="features">
  <div><b>▶ Compile & run</b><span>Real rustc on the Rust Playground, plus 🔬 Miri for unsafe code.</span></div>
  <div><b>🧠 See ownership</b><span>Step through stack frames, heap blocks, moves, borrows and drops.</span></div>
  <div><b>✅ Quiz + exercise per concept</b><span>Single- and multiple-answer quizzes, auto-graded coding exercises.</span></div>
  <div><b>🛠 Ambitious projects</b><span>A real program at the end of every module, explained line by line.</span></div>
</section>
{five_home()}
<h2 class="section-title">The modules</h2>
<div class="cards">{"".join(cards)}</div>
<section id="plan" class="plan">{plan_html}</section>
"""
    (OUT / "index.html").write_text(page("Home", index_body, nav, "", page_id="home"))

    pg = """
<h1>Playground</h1>
<p class="lede">Write any Rust program here and press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to compile and run it with rustc (edition 2024).
Tick <b>🔬 Miri</b> to check unsafe code for undefined behaviour. Your code is saved in this browser.</p>
<div class="code runnable playground" data-lang="rust" data-mode="" id="pg">
<div class="code-head"><span class="code-label">Rust · playground</span><span class="code-actions"></span></div>
<pre><code></code></pre>
<textarea class="raw" hidden>fn main() {
    let numbers = vec![4, 8, 15, 16, 23, 42];
    let sum: i32 = numbers.iter().sum();
    let avg = sum as f64 / numbers.len() as f64;
    println!("{} numbers, sum = {sum}, average = {avg:.2}", numbers.len());
}</textarea>
</div>
<h3>Examples to load</h3><div class="examples" id="pg-examples"></div>
<h3>Interactive tools</h3>
<div class="widget" data-widget="intbits" data-args=""></div>
<div class="widget" data-widget="floatbits" data-args=""></div>
<div class="widget" data-widget="structpad" data-args=""></div>
<div class="widget" data-widget="endian" data-args=""></div>
<div class="widget" data-widget="bitops" data-args=""></div>
<div class="widget" data-widget="sortviz" data-args="alg=quick n=48"></div>
<div class="widget" data-widget="bsearch" data-args=""></div>
<div class="widget" data-widget="editdist" data-args=""></div>
"""
    (OUT / "playground.html").write_text(page("Playground", pg, nav, "", page_id="playground"))
    arena = """
<h1>Practice Arena</h1>
<p class="lede">Random questions drawn from the whole course. Choose modules and the number of questions.
Wrong answers go into your <b>review deck</b>.</p>
<div class="arena-setup" id="arena-setup"></div>
<div id="arena"></div>
"""
    (OUT / "arena.html").write_text(page("Practice Arena", arena, nav, "",
                                         extra_head='<script src="assets/quizbank.js?v=' + ASSET_VER + '" defer></script>', page_id="arena"))
    prog = """
<h1>Your progress</h1>
<p class="lede">Your progress is stored only in this browser. Export it to move to another device.</p>
<div id="progress-dash"></div>
<div class="prog-actions">
  <button class="btn" id="export-prog">Export progress</button>
  <label class="btn ghost">Import progress<input type="file" id="import-prog" accept=".json" hidden></label>
  <button class="btn danger" id="reset-prog">Reset everything</button>
</div>
"""
    (OUT / "progress.html").write_text(page("Progress", prog, nav, "", page_id="progress"))
    cs = CONTENT / "_cheatsheet.md"
    if cs.exists():
        (OUT / "cheatsheet.html").write_text(page("Cheat sheet", '<article class="module">' +
                                                  Renderer("cheatsheet").render(cs.read_text()) + "</article>",
                                                  nav, "", page_id="cheatsheet"))
    gl = "".join(f'<div class="gl-row" id="{g["id"]}" data-t="{esc(" ".join(g["names"]).lower())}"><dt>{esc(g["names"][0])}'
                 + (f' <span class="muted small">also: {esc(", ".join(g["names"][1:]))}</span>' if len(g["names"]) > 1 else "")
                 + f'</dt><dd>{md_inline(g["def"])}</dd></div>' for g in sorted(GLOSSARY, key=lambda g: g["names"][0].lower()))
    (OUT / "glossary.html").write_text(page("Glossary", f"""
<h1>Glossary</h1>
<p class="lede">{len(GLOSSARY)} words, each explained in a sentence or two. In the modules, tap any word with a dotted underline to see its meaning without leaving the page.</p>
<input id="gl-filter" class="gl-filter" type="search" placeholder="Filter the words" aria-label="Filter the glossary">
<dl class="glossary">{gl}</dl>""", nav, "", page_id="glossary"))
    mt = {m["id"]: m for m in manifest}
    shelf = []
    for key, b in BOOKS.items():
        rows = "".join(f'<li><a href="modules/{mid}.html">Module {mt[mid]["num"]}: {esc(mt[mid]["title"])}</a>. {md_inline(where)}</li>'
                       for mid, k, where, _ in READING if k == key)
        link = f' · <a href="{esc(b["url"])}" rel="noopener">{"read it free" if b.get("free") else "book page"}</a>' if b.get("url") else ""
        shelf.append(f'<section class="shelfbook" id="{key}"><h3>{esc(b["title"])}</h3>'
                     f'<p class="muted">{esc(b["by"])}, {esc(b["ed"])}{link}</p><p><b>Best for:</b> {md_inline(b["best"])}</p>'
                     + (f'<details><summary>Where it fits in this course</summary><ul>{rows}</ul></details>' if rows else "")
                     + (f'<p><a href="book-map.html#five-{key}">One of the twenty core books: see where it is used in this course</a></p>' if key in FIVE else "") + "</section>")
    sec_title = {}
    for m in manifest:
        for c in m["concepts"]:
            mm = re.match(r"(\d+\.\d+)\s+(.*)", html.unescape(c["title"]))
            if mm:
                sec_title[mm.group(1)] = (m["id"], c["id"], mm.group(2))
    fb, nch = [], 0
    for key, chs in FIVE.items():
        trs = []
        for n, title, refs in chs:
            nch += 1
            links = []
            for r in refs.split():
                if r not in sec_title:
                    raise SyntaxError(f"_fivebooks.json: {key} chapter {n}: section {r} doesn't exist")
                mid, sid, st_ = sec_title[r]
                links.append(f'<a href="modules/{mid}.html#{sid}">{r} {esc(st_)}</a>')
            nm = title if n.isalpha() else f"{n}. {title}"
            trs.append(f'<details class="fbch"><summary><b>{esc(nm)}</b> <span class="muted small">{len(links)} section{"s" if len(links) != 1 else ""}</span></summary>'
                       f'<ul>{"".join(f"<li>{x}</li>" for x in links)}</ul></details>')
        if not chs:
            mods = [m for m in manifest if re.search(rf"^{key} \\|", (CONTENT / f"{m['id']}.md").read_text(), re.M)]
            trs = ['<p class="small">Merged by topic, in: ' + ", ".join(f'<a href="modules/{m["id"]}.html">Module {m["num"]}</a>' for m in mods) + ".</p>"]
        b = BOOKS[key]
        fb.append(f'<section class="shelfbook" id="five-{key}"><h2>{esc(b["title"])}</h2><p class="muted">{esc(b["by"])}, {esc(b["ed"])}</p>'
                  f'<p>{md_inline(b["best"])}</p>{"".join(trs)}</section>')
    fb_md = Renderer("fivebooks").render((CONTENT / "_fivebooks.md").read_text().replace("{chapters}", str(nch)).replace("{modules}", str(len(modules))))
    (OUT / "five-books.html").write_text('<!doctype html><meta charset="utf-8"><title>Book map</title><meta http-equiv="refresh" content="0;url=book-map.html"><a href="book-map.html">Book map</a>')
    (OUT / "book-map.html").write_text(page("Book Map", f'<h1>Twenty books, one course</h1>{fb_md}{"".join(fb)}', nav, "", page_id="fivebooks"))
    shelf_md = Renderer("bookshelf").render((CONTENT / "_bookshelf.md").read_text())
    (OUT / "bookshelf.html").write_text(page("Bookshelf", f'<h1>Bookshelf</h1>{shelf_md}<h2>The books</h2>{"".join(shelf)}', nav, "", page_id="bookshelf"))
    print(f"built {len(modules)} modules, {total_quiz} quizzes, {n_ex} exercises, {total_mem} memory diagrams, "
          f"{sum(1 for q in quizbank if q['type'] == 'multi')} multi-answer → {OUT}")


if __name__ == "__main__":
    try:
        build()
    except SyntaxError as e:
        print("BUILD ERROR:", e, file=sys.stderr)
        sys.exit(1)
