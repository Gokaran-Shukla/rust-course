#!/usr/bin/env python3
"""Compile and run every Rust example in the course, validate exercises, and check **Ln** references.

Code-fence modes:
  ```rust            must compile with no warnings and exit 0
  ```rust error E0382  must FAIL to compile (optionally with that error code)
  ```rust panic      compiles cleanly, then panics / exits non-zero
  ```rust warn       compiles with a warning (the warning is the lesson), runs
  ```rust miri       compiles cleanly; meant to be run under Miri (UB demo) — run is not checked
  ```rust noexec     must compile cleanly; not run (servers, endless loops)
  ```rust crates     uses crates.io crates available on the Rust Playground (serde, rayon, tokio, …);
                     built with cargo against CRATES_TOML, must be warning-free and exit 0
  ```rust norun      display only (fragments, crates the Playground lacks)

usage: tools/check.py [glob]
"""
from __future__ import annotations
import re, subprocess, sys, tempfile, os
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent.parent
HARNESS = (ROOT / "assets" / "harness.rs").read_text()
PRELUDE = "#![allow(dead_code, unused_imports, unused_macros, unused_variables, unused_mut)] "
RUSTC = ["rustc", "--edition", "2024", "-C", "debug-assertions=on", "-C", "overflow-checks=on"]


def compile_run(src: str, run: bool = True, timeout: int = 30):
    with tempfile.TemporaryDirectory() as d:
        c, exe = Path(d) / "main.rs", Path(d) / "main"
        c.write_text(src)
        cp = subprocess.run(RUSTC + [str(c), "-o", str(exe)], capture_output=True, text=True, cwd=d)
        if cp.returncode != 0:
            return {"compiled": False, "cerr": cp.stderr}
        if not run:
            return {"compiled": True, "cerr": cp.stderr, "code": 0, "out": "", "err": ""}
        try:
            rp = subprocess.run([str(exe)], capture_output=True, text=True, timeout=timeout, cwd=d)
            return {"compiled": True, "cerr": cp.stderr, "code": rp.returncode, "out": rp.stdout, "err": rp.stderr}
        except subprocess.TimeoutExpired:
            return {"compiled": True, "cerr": cp.stderr, "code": "timeout", "out": "", "err": ""}


CRATES_TOML = """[package]
name = "ex"
version = "0.1.0"
edition = "2024"

[dependencies]
serde = { version = "1", features = ["derive"] }
serde_json = "1"
rayon = "1"
tokio = { version = "1", features = ["full"] }
anyhow = "1"
thiserror = "2"
rand = "0.9"
regex = "1"
itertools = "0.14"
"""
CRATES_TARGET = Path(tempfile.gettempdir()) / "rm-crates-target"


def cargo_run(src: str, timeout: int = 120):
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / "src").mkdir()
        (Path(d) / "Cargo.toml").write_text(CRATES_TOML)
        (Path(d) / "src" / "main.rs").write_text(src)
        env = dict(os.environ, CARGO_TARGET_DIR=str(CRATES_TARGET))
        try:
            cp = subprocess.run(["cargo", "run", "-q"], capture_output=True, text=True, cwd=d, env=env, timeout=600)
        except subprocess.TimeoutExpired:
            return {"code": "timeout", "out": "", "err": ""}
        return {"code": cp.returncode, "out": cp.stdout, "err": cp.stderr}


def blocks(text: str):
    lines = text.splitlines()
    i = 0
    out, exercises = [], []
    while i < len(lines):
        l = lines[i]
        if l.startswith(":::exercise"):
            j = i + 1; parts = {}; depth = 0          # :::hint blocks may be nested in the prompt
            while depth or lines[j].strip() != ":::":
                if re.match(r"^:::\w+", lines[j]):
                    depth += 1
                elif lines[j].strip() == ":::":
                    depth -= 1
                m = re.match(r"^```rust\s+(starter|solution|tests)\s*$", lines[j])
                if m:
                    k = j + 1; body = []
                    while not lines[k].startswith("```"):
                        body.append(lines[k]); k += 1
                    parts[m.group(1)] = "\n".join(body); j = k + 1; continue
                j += 1
            exercises.append((l[11:].strip(), parts, i + 1))
            i = j + 1; continue
        if l.startswith(":::mem"):
            while lines[i].strip() != ":::":
                i += 1
            i += 1; continue
        m = re.match(r"^```(\w+)?\s*(\w+)?\s*(E\d{4})?\s*$", l)
        if m:
            lang, mode, ecode = m.group(1) or "", m.group(2) or "", m.group(3) or ""
            j = i + 1; body = []
            while not lines[j].startswith("```"):
                body.append(lines[j]); j += 1
            out.append((lang, mode, ecode, "\n".join(body), i + 1))
            i = j + 1; continue
        i += 1
    return out, exercises


def check_refs(fname: str, text: str) -> list[str]:
    warns = []
    text = re.sub(r"^:::hint[^\n]*\n.*?^:::[ ]*\n", "", text, flags=re.S | re.M)
    for m in re.finditer(r"^:::(answer|exercise)[^\n]*\n(.*?)^:::\s*$", text, re.S | re.M):
        body = m.group(2)
        if m.group(1) == "exercise":
            cm = re.search(r"```rust solution\n(.*?)\n```", body, re.S)
        else:
            cm = re.search(r"```rust(?: \w+)?\n(.*?)\n```", body, re.S)
        if not cm:
            continue
        tail = body[cm.end():]
        code = cm.group(1).split("\n")
        for r in re.finditer(r"\*\*L(\d+)(?:[–-]L?(\d+))?\*\*", tail):
            a = int(r.group(1)); b = int(r.group(2) or a)
            for n in (a, b):
                if n < 1 or n > len(code):
                    warns.append(f"{fname}: L{n} out of range ({len(code)} lines) in block '{code[0][:40]}'")
                elif not code[n - 1].strip():
                    warns.append(f"{fname}: L{n} -> blank line in block '{code[0][:40]}'")
    return warns


def assemble(user: str, tests: str) -> str:
    return f"{PRELUDE}{user}\n{HARNESS}\n{tests}\n"


def check_block(args):
    fname, lang, mode, ecode, code, ln = args
    where = f"{fname}:{ln}"
    if mode in ("", "panic", "warn"):
        r = compile_run(code)
        if not r["compiled"]:
            return f"{where}: compile error\n{r['cerr'][:3000]}"
        has_warn = "warning" in r["cerr"]
        if mode == "warn" and not has_warn:
            return f"{where}: expected a compiler warning"
        if mode != "warn" and has_warn:
            return f"{where}: unexpected warning\n{r['cerr'][:2000]}"
        if mode == "panic":
            if r["code"] in (0, "timeout"):
                return f"{where}: expected a panic / non-zero exit, got {r['code']}"
        elif r["code"] != 0:
            return f"{where}: run failed (exit {r['code']})\n{r['out'][-600:]}\n{r['err'][-1200:]}"
    elif mode in ("miri", "noexec"):
        r = compile_run(code, run=False)
        if not r["compiled"] or "warning" in r["cerr"]:
            return f"{where}: must compile cleanly\n{r['cerr'][:2500]}"
    elif mode == "crates":
        r = cargo_run(code)
        if r["code"] != 0:
            return f"{where}: crates example failed (exit {r['code']})\n{r['err'][-2500:]}"
        if "src/main.rs" in r["err"]:          # (cargo also warns about unused crates of the shared template)
            return f"{where}: crates example has warnings\n{r['err'][:2000]}"
    elif mode == "error":
        r = compile_run(code, run=False)
        if r["compiled"]:
            return f"{where}: expected a compile error, but it compiled"
        if ecode and ecode not in r["cerr"]:
            return f"{where}: expected error {ecode}, got\n{r['cerr'][:1500]}"
    return None


def check_ex(args):
    fname, title, parts, ln = args
    where = f"{fname}:{ln} exercise '{title}'"
    if not all(k in parts for k in ("starter", "solution", "tests")):
        return f"{where}: missing parts"
    r = compile_run(assemble(parts["solution"], parts["tests"]))
    if not r["compiled"]:
        return f"{where}: solution does not compile\n{r['cerr'][:3000]}"
    if "warning" in r["cerr"]:
        return f"{where}: solution compiles with warnings\n{r['cerr'][:2000]}"
    if r["code"] != 0 or "@@CM:FAIL@@" in r["out"] or "@@CM:END@@" not in r["out"]:
        return f"{where}: solution fails its tests (exit {r['code']})\n{r['out'][-1200:]}\n{r['err'][-1200:]}"
    r2 = compile_run(assemble(parts["starter"], parts["tests"]))
    if not r2["compiled"]:
        return f"{where}: the STARTER must compile (so learners see failing tests)\n{r2['cerr'][:2000]}"
    if r2["code"] == 0 and "@@CM:FAIL@@" not in r2["out"]:
        return f"{where}: the STARTER already passes all tests"
    return None


def main():
    pat = sys.argv[1] if len(sys.argv) > 1 else "*"
    files = sorted((ROOT / "content").glob(f"{pat}.md"))
    if pat == "*":                                          # everything: also the Gentle Start and the helper pages
        files += sorted((ROOT / "content" / "start").glob("*.md")) + sorted((ROOT / "content" / "extra").glob("*.md"))
    bjobs, ejobs, warns = [], [], []
    for f in files:
        text = f.read_text()
        bl, exs = blocks(text)
        for lang, mode, ecode, code, ln in bl:
            if lang == "rust" and mode != "norun":
                bjobs.append((f.name, lang, mode, ecode, code, ln))
        for title, parts, ln in exs:
            ejobs.append((f.name, title, parts, ln))
        warns += check_refs(f.name, text)
    crate_jobs = [j for j in bjobs if j[2] == "crates"]
    other_jobs = [j for j in bjobs if j[2] != "crates"]
    bres = [check_block(j) for j in crate_jobs]
    with ThreadPoolExecutor(max_workers=4) as ex:
        bres += list(ex.map(check_block, other_jobs))
        eres = list(ex.map(check_ex, ejobs))
    fails = [x for x in bres + eres if x]
    for x in fails:
        print("✗", x, "\n")
    for w in warns:
        print("⚠", w)
    print(f"{sum(1 for x in eres if not x)}/{len(ejobs)} exercises validated")
    print(f"{sum(1 for x in bres if not x)}/{len(bjobs)} code blocks OK, {len(warns)} line-ref warnings")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
