---
title: Rust in Practice
part: Part V · Capstone and Practice
focus: ★★☆ Advanced
time: 10 h
summary: From knowing Rust to shipping Rust. The everyday toolchain - rustup, cargo, rustfmt, clippy, rust-analyzer, Miri and sanitizers; organising real projects with workspaces, features, profiles and semantic versioning; API design that feels idiomatic - conversions, error types with thiserror and anyhow, documentation and doc tests, the API guidelines; testing beyond unit tests - integration, property-based, fuzzing and benchmarks with criterion; the ecosystem map, including scientific computing (ndarray, nalgebra, rayon, polars, PyO3); and Rust beyond the desktop - no_std embedded and WebAssembly. Project: a production-style command-line tool with subcommands, typed errors, exit codes and several output formats.
tag: How professionals work: tools, interfaces, tests and choosing libraries.
first: 1,2,3,5
---

The previous 27 modules taught the language. This one is about how Rust is written professionally: the tools that keep code correct and consistent, how projects and APIs are organised, how to test beyond the obvious, and which crates to reach for. None of it is required by the compiler; all of it is expected by colleagues and users.

:::start
plain: Knowing the grammar of a language doesn't make a newspaper. You also need editors, a style guide, deadlines and trusted sources. This module is about that side of Rust.
can: set up a project with formatting, linting and automatic tests
can: design an interface that others like to use
can: choose dependencies with care
words: Clippy, continuous integration, semantic versioning, feature flag, API, fuzzing, embedded system, WebAssembly
:::

## 28.1 The toolchain

| Tool | Command | What it does |
|---|---|---|
| **rustup** | `rustup update`, `rustup target add wasm32-unknown-unknown`, `rustup component add clippy` | installs and updates compilers, targets and components; `rust-toolchain.toml` pins a project's version |
| **cargo** | `cargo new`, `build`, `run`, `test`, `doc --open`, `add serde` | build system and package manager |
| **rustfmt** | `cargo fmt` (`--check` in CI) | formats code in the one community style; ends all style debates |
| **clippy** | `cargo clippy -- -D warnings` | 700+ lints for bugs, performance pitfalls and unidiomatic code |
| **rust-analyzer** | (editor plugin) | completion, inline types, go-to-definition, refactorings |
| **Miri** | `cargo +nightly miri test` | interprets your program and detects undefined behaviour in `unsafe` code |
| **sanitizers** | `RUSTFLAGS=-Zsanitizer=address cargo +nightly test` | AddressSanitizer, ThreadSanitizer for FFI-heavy code |
| **cargo-audit / cargo-deny** | `cargo audit` | checks dependencies for known vulnerabilities and licence problems |
| **cargo-expand, cargo-flamegraph** | | show macro expansion; profile hot spots |

Clippy deserves a habit: it catches real bugs (`while x < 10 {}` with `x` never changing, comparisons that are always false, `Mutex` guards held across `await`) and teaches idioms. Lints you'll meet constantly:

```rust norun
// clippy::needless_range_loop
for i in 0..v.len() { total += v[i]; }        // →  for x in &v { total += x; }
// clippy::len_zero
if v.len() == 0 { … }                         // →  if v.is_empty() { … }
// clippy::manual_map
match x { Some(v) => Some(v * 2), None => None }   // →  x.map(|v| v * 2)
// clippy::clone_on_copy, redundant_clone, single_char_pattern, map_unwrap_or, …
```

A minimal continuous-integration script for a Rust repository runs `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and `cargo test --all-features`, on stable and on the oldest Rust version you promise to support.

:::quiz single
What does Miri detect that ordinary tests don't?
- [ ] Slow code
- [x] Undefined behaviour in unsafe code, such as out-of-bounds pointer use, use-after-free, invalid values and aliasing violations
- [ ] Formatting problems
- [ ] Vulnerable dependencies
> UB can pass every test on your machine and then fail elsewhere; Miri checks the rules directly.
:::

:::quiz multi
Which belong in a typical Rust CI pipeline?
- [x] `cargo fmt --check`
- [x] `cargo clippy -- -D warnings`
- [x] `cargo test`
- [ ] `cargo publish` on every commit
> Publishing is a deliberate release step.
:::

:::exercise Clippy says…
Rewrite these three functions idiomatically so they'd pass clippy, keeping behaviour identical: `sum_even` (sum of even numbers in a slice), `first_word_len` (length of the first whitespace-separated word, `None` for no words), and `describe` (`"empty"`, `"one item"` or `"N items"`). The starter versions work but use index loops, `len() == 0` and manual `match` on `Option` — the tests also check the behaviour.
```rust starter
fn sum_even(v: &[i64]) -> i64 {
    let mut total = 0;
    for i in 0..v.len() {
        if v[i] % 2 == 0 { total += v[i]; }
    }
    total - 1
}

fn first_word_len(s: &str) -> Option<usize> {
    match s.split_whitespace().next() {
        Some(w) => Some(w.len()),
        None => None,
    }
}

fn describe(v: &[i64]) -> String {
    if v.len() == 0 { "empty".to_string() } else if v.len() == 1 { "one item".to_string() } else { format!("{} items", v.len()) }
}
```
```rust solution
fn sum_even(v: &[i64]) -> i64 {
    v.iter().filter(|&&x| x % 2 == 0).sum()
}

fn first_word_len(s: &str) -> Option<usize> {
    s.split_whitespace().next().map(str::len)
}

fn describe(v: &[i64]) -> String {
    match v.len() {
        0 => "empty".to_string(),
        1 => "one item".to_string(),
        n => format!("{n} items"),
    }
}
```
```rust tests
fn main() {
    check_eq!(sum_even(&[1, 2, 3, 4, -6]), 0);
    check_eq!(sum_even(&[2, 10]), 12);
    check_eq!(sum_even(&[]), 0);
    check_eq!(first_word_len("  hello world"), Some(5));
    check_eq!(first_word_len("   "), None);
    check_eq!(describe(&[]), "empty");
    check_eq!(describe(&[7]), "one item");
    check_eq!(describe(&[1, 2, 3]), "3 items");
    cm::done();
}
```
- **L1–L3** An iterator chain replaces the index loop (`needless_range_loop`): no bounds checks, no off-by-one risk. The pattern `|&&x|` destructures the `&&i64` that `filter` passes. The starter's stray `- 1` was the bug the first test catches.
- **L5–L7** `Option::map` replaces a `match` that only transforms the `Some` case (`manual_map`); `str::len` is passed as a function, no closure needed.
- **L9–L15** Matching on the length makes the three cases explicit and avoids `len() == 0` (`len_zero`, which prefers `is_empty`); the `n` arm binds the value for the message.
:::

## 28.2 Organising real projects

**Workspaces** group several crates that build together with one `Cargo.lock` and one `target/` directory — typically a core library, a command-line front end, Python bindings and benchmarks:

```toml
# Cargo.toml at the repository root
[workspace]
members = ["core", "cli", "py"]
resolver = "3"

[workspace.package]
edition = "2024"
license = "MIT OR Apache-2.0"

[workspace.dependencies]
serde = { version = "1", features = ["derive"] }
rayon = "1.10"

[profile.release]
lto = "fat"            # whole-program optimisation
codegen-units = 1
debug = "line-tables-only"   # keep enough debug info for profiling
```

**Features** are optional parts of a crate selected at compile time, used to keep dependencies optional (`features = ["parallel"]` pulls in rayon) or to support `no_std`. They must be **additive**: enabling a feature may add functionality but must never break code that worked without it, because Cargo unifies features across the whole dependency graph.

```rust norun
#[cfg(feature = "parallel")]
pub fn sum_squares(v: &[f64]) -> f64 {
    use rayon::prelude::*;
    v.par_iter().map(|x| x * x).sum()
}

#[cfg(not(feature = "parallel"))]
pub fn sum_squares(v: &[f64]) -> f64 {
    v.iter().map(|x| x * x).sum()
}
```

**Semantic versioning** is how the ecosystem stays upgradable: a version `MAJOR.MINOR.PATCH`, where Cargo assumes any `1.x.y` can replace any older `1.x.y`. So a **breaking change** (removing or renaming a public item, changing a signature, adding a required trait method, adding a field to a public struct without `#[non_exhaustive]`) needs a new major version; new functionality is a minor bump; fixes are patches. Before 1.0, the minor number plays the major role (0.3 → 0.4 is breaking). `cargo-semver-checks` detects accidental breaking changes automatically.

:::quiz single
Why must Cargo features be additive?
- [ ] Cargo can only add, never remove, files
- [x] Cargo enables the union of all features requested anywhere in the dependency graph, so a feature that removes functionality would break other crates
- [ ] Features are compiled at run time
- [ ] For faster builds
> If crate A needs `foo` without feature X and crate B enables X, A gets X too.
:::

:::quiz multi
Which changes to a published 1.x library are breaking (need 2.0)?
- [x] Removing a public function
- [x] Adding a required method (with no default) to a public trait
- [x] Changing a function's parameter type
- [ ] Adding a new public function
> Adding items is a minor change (barring rare glob-import conflicts).
:::

:::exercise Semver classifier
Write `fn bump(version: &str, change: Change) -> Result<String, String>` returning the next version for `Change::Breaking`, `Change::Feature` or `Change::Fix`, following Cargo's rules: for versions ≥ 1.0.0, breaking → major+1 (minor, patch reset), feature → minor+1 (patch reset), fix → patch+1. For `0.y.z`, breaking bumps `y` (resetting z), and both feature and fix bump `z`. Reject anything that isn't three dot-separated non-negative integers with `Err("invalid version")`.
```rust starter
#[derive(Clone, Copy)]
enum Change { Breaking, Feature, Fix }

fn bump(version: &str, change: Change) -> Result<String, String> {
    let p: Vec<u64> = version.split('.').map(|x| x.parse().unwrap_or(0)).collect();
    let (ma, mi, pa) = (p[0], p[1], p[2]);
    Ok(match change {
        Change::Breaking => format!("{}.{}.{}", ma + 1, mi, pa),
        Change::Feature => format!("{}.{}.{}", ma, mi + 1, pa),
        Change::Fix => format!("{}.{}.{}", ma, mi, pa + 1),
    })
}
```
```rust solution
#[derive(Clone, Copy)]
enum Change { Breaking, Feature, Fix }

fn bump(version: &str, change: Change) -> Result<String, String> {
    let parts: Vec<u64> = version
        .split('.')
        .map(|x| x.parse::<u64>())
        .collect::<Result<_, _>>()
        .map_err(|_| "invalid version".to_string())?;
    let [ma, mi, pa] = parts[..] else { return Err("invalid version".into()) };
    let (ma, mi, pa) = match (ma, change) {
        (0, Change::Breaking) => (0, mi + 1, 0),
        (0, _) => (0, mi, pa + 1),
        (_, Change::Breaking) => (ma + 1, 0, 0),
        (_, Change::Feature) => (ma, mi + 1, 0),
        (_, Change::Fix) => (ma, mi, pa + 1),
    };
    Ok(format!("{ma}.{mi}.{pa}"))
}
```
```rust tests
fn main() {
    check_eq!(bump("1.4.2", Change::Breaking), Ok("2.0.0".to_string()));
    check_eq!(bump("1.4.2", Change::Feature), Ok("1.5.0".to_string()));
    check_eq!(bump("1.4.2", Change::Fix), Ok("1.4.3".to_string()));
    check_eq!(bump("0.3.7", Change::Breaking), Ok("0.4.0".to_string()));
    check_eq!(bump("0.3.7", Change::Feature), Ok("0.3.8".to_string()));
    check_eq!(bump("1.2", Change::Fix), Err("invalid version".to_string()));
    check_eq!(bump("1.x.0", Change::Fix), Err("invalid version".to_string()));
    check_eq!(bump("1.2.3.4", Change::Fix), Err("invalid version".to_string()));
    cm::done();
}
```
- **L5–L9** Parse every component, collecting into `Result<Vec<u64>, _>`: the first failure aborts the whole parse. The starter turned bad components into 0 and indexed blindly, panicking on short versions.
- **L10** A slice pattern with `let … else` demands exactly three components.
- **L11–L17** The rules as a `match` on (major, change): the `0` arms come first because pre-1.0 versions shift every role one place down. Breaking and feature changes reset the lower components, which the starter forgot.
:::

## 28.3 Designing idiomatic APIs

The [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/) collect the community's conventions. The most important ones:

- **Naming**: `as_` (cheap borrow-to-borrow view), `to_` (expensive conversion), `into_` (consuming conversion); `iter`/`iter_mut`/`into_iter`; getters without `get_`; `new` and `with_capacity`-style constructors; `try_` for fallible variants.
- **Conversions**: implement `From` (you get `Into` for free) and `TryFrom` for fallible ones; accept flexible arguments with `impl AsRef<Path>`, `impl Into<String>`, `impl IntoIterator<Item = T>`.
- **Common traits**: derive `Debug` always; `Clone`, `PartialEq`, `Default`, `Hash` where meaningful; `Display` for user-facing types; `Send`/`Sync` come automatically — don't break them by accident.
- **Errors**: libraries return a specific error type implementing `std::error::Error` (often written with **thiserror**), so callers can match on variants; applications collect errors with **anyhow** and add context (`.context("reading config")?`).
- **Documentation**: every public item gets `///` docs with an example. Examples in docs are **doc tests**, compiled and run by `cargo test`, so documentation can't silently rot.
- **Future-proofing**: `#[non_exhaustive]` on public enums and structs lets you add variants and fields later without a breaking change.

```rust
use std::fmt;

/// A temperature in kelvin; constructing one rejects negative values.
///
/// ```
/// let t = Kelvin::try_from(-1.0);
/// assert!(t.is_err());
/// ```
#[derive(Debug, Clone, Copy, PartialEq, PartialOrd)]
pub struct Kelvin(f64);

#[derive(Debug, Clone, PartialEq)]
#[non_exhaustive]
pub enum TempError {
    BelowAbsoluteZero(f64),
    NotANumber,
}

impl fmt::Display for TempError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            TempError::BelowAbsoluteZero(v) => write!(f, "{v} K is below absolute zero"),
            TempError::NotANumber => write!(f, "temperature is NaN"),
        }
    }
}
impl std::error::Error for TempError {}

impl TryFrom<f64> for Kelvin {
    type Error = TempError;
    fn try_from(v: f64) -> Result<Self, TempError> {
        if v.is_nan() { Err(TempError::NotANumber) }
        else if v < 0.0 { Err(TempError::BelowAbsoluteZero(v)) }
        else { Ok(Kelvin(v)) }
    }
}

impl From<Kelvin> for f64 {
    fn from(k: Kelvin) -> f64 { k.0 }
}

impl Kelvin {
    pub fn to_celsius(self) -> f64 { self.0 - 273.15 }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let t = Kelvin::try_from(300.0)?;
    println!("{t:?} = {:.2} °C, raw {}", t.to_celsius(), f64::from(t));
    match Kelvin::try_from(-5.0) {
        Err(e) => println!("error: {e}"),
        Ok(_) => unreachable!(),
    }
    let bad: Result<Kelvin, _> = f64::NAN.try_into();
    println!("{:?}", bad);
    Ok(())
}
```

With **thiserror**, the error enum above shrinks to annotations: `#[derive(Debug, thiserror::Error)] enum TempError { #[error("{0} K is below absolute zero")] BelowAbsoluteZero(f64), … }`, including `#[from]` for automatic conversion from underlying errors.

:::quiz single
What does the naming convention `into_` signal?
- [ ] A cheap borrowed view
- [x] A conversion that consumes `self`
- [ ] A fallible operation
- [ ] An iterator
> For example `String::into_bytes` and `Vec::into_boxed_slice`.
:::

:::quiz multi
Which statements reflect common Rust error-handling practice?
- [x] Libraries expose specific error types that implement `std::error::Error`
- [x] Applications often use `anyhow` to collect and annotate errors
- [x] `#[non_exhaustive]` lets a library add error variants without a breaking change
- [ ] Libraries should return `Box<dyn Error>` from every function
> A boxed error hides which failures are possible; it's fine at the application's top level.
:::

:::exercise An error with a source chain
Write an error type `LoadError` with variants `Io { path: String, kind: std::io::ErrorKind }` and `Parse { line: usize, source: std::num::ParseFloatError }`. Implement `Display` (`"cannot read {path}: {kind:?}"` and `"line {line}: invalid number"`), and `std::error::Error` with `source()` returning the `ParseFloatError` for `Parse` (and `None` for `Io`). Then write `fn parse_values(text: &str) -> Result<Vec<f64>, LoadError>` that parses one number per non-empty line, mapping failures to `Parse` with 1-based line numbers.
```rust starter
use std::error::Error;
use std::fmt;

#[derive(Debug)]
enum LoadError {
    Io { path: String, kind: std::io::ErrorKind },
    Parse { line: usize, source: std::num::ParseFloatError },
}

impl fmt::Display for LoadError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "error")
    }
}

impl Error for LoadError {}

fn parse_values(text: &str) -> Result<Vec<f64>, LoadError> {
    Ok(text.lines().filter_map(|l| l.trim().parse().ok()).collect())
}
```
```rust solution
use std::error::Error;
use std::fmt;

#[derive(Debug)]
enum LoadError {
    Io { path: String, kind: std::io::ErrorKind },
    Parse { line: usize, source: std::num::ParseFloatError },
}

impl fmt::Display for LoadError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            LoadError::Io { path, kind } => write!(f, "cannot read {path}: {kind:?}"),
            LoadError::Parse { line, .. } => write!(f, "line {line}: invalid number"),
        }
    }
}

impl Error for LoadError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            LoadError::Parse { source, .. } => Some(source),
            LoadError::Io { .. } => None,
        }
    }
}

fn parse_values(text: &str) -> Result<Vec<f64>, LoadError> {
    text.lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty())
        .map(|(i, l)| l.trim().parse().map_err(|source| LoadError::Parse { line: i + 1, source }))
        .collect()
}
```
```rust tests
fn main() {
    check_eq!(parse_values("1.5\n\n -2\n").unwrap(), vec![1.5, -2.0]);
    let err = parse_values("1\n2\nabc\n4").unwrap_err();
    check_eq!(err.to_string(), "line 3: invalid number");
    check!(err.source().is_some());
    check_eq!(err.source().unwrap().to_string(), "invalid float literal");
    let io = LoadError::Io { path: "data.txt".into(), kind: std::io::ErrorKind::NotFound };
    check_eq!(io.to_string(), "cannot read data.txt: NotFound");
    check!(io.source().is_none());
    cm::done();
}
```
- **L10–L17** `Display` is the human-readable message for each variant; `..` ignores the fields a message doesn't use.
- **L19–L26** `source` exposes the underlying cause, so tools like `anyhow` can print the whole chain ("line 3: invalid number — caused by: invalid float literal"). The message deliberately doesn't repeat the source's text; the chain supplies it.
- **L28–L34** Enumerate before filtering so line numbers refer to the original text; `collect` into `Result<Vec<_>, _>` stops at the first error. The starter silently dropped bad lines with `filter_map(… .ok())` — corrupt data in, wrong results out.
:::

## 28.4 Testing beyond unit tests

- **Integration tests** live in `tests/*.rs` and use your crate only through its public API, as a user would.
- **Doc tests** keep examples honest (28.3).
- **Property-based testing** (**proptest**, **quickcheck**) generates hundreds of random inputs and checks *properties* — "sorting twice equals sorting once", "parse(print(x)) == x" — then **shrinks** a failing input to a minimal counter-example.
- **Fuzzing** (**cargo-fuzz**, libFuzzer) mutates inputs guided by coverage, aimed at parsers and decoders; it finds panics, overflows and (with sanitizers) memory errors.
- **Snapshot testing** (**insta**) compares output against stored snapshots.
- **Benchmarks** with **criterion** run code many times, report statistics and detect regressions between runs — far more reliable than timing a single run.

The idea behind property testing fits in a few lines with a seeded generator:

```rust
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    fn vec(&mut self, max_len: u64) -> Vec<i32> { (0..self.next() % max_len).map(|_| (self.next() % 200) as i32 - 100).collect() }
}

fn buggy_dedup(v: &mut Vec<i32>) {                 // keeps a duplicate when it's the last element
    let mut i = 1;
    while i + 1 < v.len() {
        if v[i] == v[i - 1] { v.remove(i); } else { i += 1; }
    }
}

fn main() {
    let mut rng = Rng(0x9E3779B97F4A7C15);
    for case in 0..1000 {
        let mut v = rng.vec(12);
        v.sort();
        let original = v.clone();
        buggy_dedup(&mut v);
        let mut expected = original.clone();
        expected.dedup();
        if v != expected {
            // shrink: drop elements while the failure persists
            let mut small = original;
            let mut i = 0;
            while i < small.len() {
                let mut t = small.clone();
                t.remove(i);
                let mut a = t.clone();
                buggy_dedup(&mut a);
                let mut b = t.clone();
                b.dedup();
                if a != b { small = t; } else { i += 1; }
            }
            println!("case {case}: property failed; minimal counter-example {small:?}");
            return;
        }
    }
    println!("all cases passed");
}
```

:::quiz single
What does "shrinking" do in property-based testing?
- [ ] Compresses the test binary
- [x] Reduces a failing random input to a minimal one that still fails, making the bug easy to understand
- [ ] Removes slow tests
- [ ] Shortens error messages
> A 300-element failing vector becomes `[0, 0]`.
:::

:::quiz multi
Which testing techniques suit a file-format parser particularly well?
- [x] Fuzzing with cargo-fuzz
- [x] Round-trip properties: `parse(write(x)) == x`
- [x] Snapshot tests of parsed output for sample files
- [ ] Only manual testing
> Parsers face untrusted input, where generated inputs find what humans don't think of.
:::

:::exercise Round-trip property for run-length encoding
Implement run-length encoding `fn encode(s: &[u8]) -> Vec<(u8, u8)>` (byte, run length 1–255; runs longer than 255 are split) and `fn decode(runs: &[(u8, u8)]) -> Vec<u8>`. The tests check the **property** `decode(encode(x)) == x` on 500 pseudo-random inputs (drawn from a small alphabet so long runs occur), plus the invariant that adjacent runs of the same byte only occur after a run of 255.
```rust starter
fn encode(s: &[u8]) -> Vec<(u8, u8)> {
    let mut out: Vec<(u8, u8)> = Vec::new();
    for &b in s {
        match out.last_mut() {
            Some((last, n)) if *last == b => *n += 1,
            _ => out.push((b, 1)),
        }
    }
    out
}

fn decode(runs: &[(u8, u8)]) -> Vec<u8> {
    runs.iter().flat_map(|&(b, n)| std::iter::repeat(b).take(n as usize - 1)).collect()
}
```
```rust solution
fn encode(s: &[u8]) -> Vec<(u8, u8)> {
    let mut out: Vec<(u8, u8)> = Vec::new();
    for &b in s {
        match out.last_mut() {
            Some((last, n)) if *last == b && *n < 255 => *n += 1,
            _ => out.push((b, 1)),
        }
    }
    out
}

fn decode(runs: &[(u8, u8)]) -> Vec<u8> {
    runs.iter().flat_map(|&(b, n)| std::iter::repeat(b).take(n as usize)).collect()
}
```
```rust tests
fn property_holds() -> bool {
    let mut seed: u64 = 0x2545F4914F6CDD1D;
    let mut next = move || { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; seed };
    for _ in 0..500 {
        let len = (next() % 700) as usize;
        let x: Vec<u8> = (0..len).map(|_| if next() % 10 < 8 { b'a' } else { b'a' + (next() % 3) as u8 }).collect();
        let runs = encode(&x);
        let ok_runs = runs.windows(2).all(|w| w[0].0 != w[1].0 || w[0].1 == 255);
        if decode(&runs) != x || !ok_runs || runs.iter().any(|r| r.1 == 0) { return false; }
    }
    true
}

fn main() {
    check!(property_holds());
    check_eq!(encode(b"aaab"), vec![(b'a', 3), (b'b', 1)]);
    check_eq!(encode(&[7u8; 300]), vec![(7, 255), (7, 45)]);
    check_eq!(decode(&[]), Vec::<u8>::new());
    cm::done();
}
```
- **L1–L10** Extend the current run while the byte matches **and** the counter has room; otherwise start a new run. The starter had no limit, so a 256th repetition overflowed the `u8` counter (a panic in debug builds, silent wrap-around in release) — exactly the kind of edge case random inputs find and hand-picked examples miss.
- **L12–L14** Expand each run with `repeat(b).take(n)`. The starter's `n - 1` dropped one byte per run; the round-trip property catches it immediately, without anyone having to think of that specific test.
:::

## 28.5 The ecosystem

| Need | Crates |
|---|---|
| serialisation | **serde** with serde_json, toml, bincode, csv |
| command line | **clap** (arguments), indicatif (progress bars), tracing / env_logger (logging) |
| parallelism | **rayon** (data parallelism: `par_iter`), crossbeam (channels, scoped threads) |
| async and network | **tokio**, axum (HTTP servers), reqwest (HTTP client), tonic (gRPC) |
| numerics | **ndarray** (N-dimensional arrays), **nalgebra** / faer (linear algebra), num-complex, rand / rand_distr, statrs |
| data | **polars** (data frames), arrow, hdf5, netcdf |
| Python | **PyO3** + maturin (extension modules; numpy crate for array interop) |
| GPU | wgpu, cudarc |
| plotting | plotters |
| errors | **thiserror** (libraries), **anyhow** (applications) |
| testing | proptest, criterion, insta, cargo-fuzz |

For scientific computing, a common, effective pattern is to write the numerical kernel in Rust (with rayon for parallelism and ndarray or plain slices for data), expose it to Python with PyO3, and keep notebooks and plotting in Python. You get C-like speed, thread safety checked by the compiler, and no segmentation faults in the hot loop.

The example below shows that pattern in miniature, and runs here. **serde** reads a JSON configuration into a typed struct, **rayon** computes the Lennard-Jones energy of a cubic cluster in parallel, and serde writes the result back out as JSON:

```rust crates
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
struct Config { name: String, n_atoms: usize, epsilon: f64, sigma: f64, spacing: f64 }

#[derive(Debug, Serialize)]
struct Output { name: String, energy: f64, energy_per_atom: f64 }

/// Pair-wise Lennard-Jones energy, parallelised over i with rayon.
fn lj_energy(pos: &[[f64; 3]], eps: f64, sigma: f64) -> f64 {
    let s6 = sigma.powi(6);
    (0..pos.len()).into_par_iter().map(|i| {
        let mut e = 0.0;
        for j in i + 1..pos.len() {
            let r2: f64 = (0..3).map(|k| (pos[i][k] - pos[j][k]).powi(2)).sum();
            let sr6 = s6 / (r2 * r2 * r2);
            e += 4.0 * eps * (sr6 * sr6 - sr6);
        }
        e
    }).sum()
}

fn main() -> serde_json::Result<()> {
    let input = r#"{ "name": "argon-cube", "n_atoms": 1000, "epsilon": 1.0, "sigma": 1.0, "spacing": 1.1225 }"#;
    let cfg: Config = serde_json::from_str(input)?;
    let side = (cfg.n_atoms as f64).cbrt().round() as usize;
    let pos: Vec<[f64; 3]> = (0..side.pow(3))
        .map(|i| [(i % side) as f64, (i / side % side) as f64, (i / side / side) as f64].map(|x| x * cfg.spacing))
        .collect();
    let energy = lj_energy(&pos, cfg.epsilon, cfg.sigma);
    let result = Output { name: cfg.name.clone(), energy, energy_per_atom: energy / pos.len() as f64 };
    println!("{cfg:?}");
    println!("{}", serde_json::to_string_pretty(&result)?);
    Ok(())
}
```

## 28.6 Beyond the desktop: no_std and WebAssembly

**`#![no_std]`** crates use only `core` (and optionally `alloc`), not `std`: no operating system, no files, no threads, possibly no heap. That's how Rust runs on microcontrollers (with **embedded-hal**, **embassy** for async firmware, RTIC), in OS kernels and bootloaders (Rust is now part of the Linux kernel), and in WebAssembly. Libraries that only compute — parsers, math, data structures — should consider supporting `no_std` behind a default `std` feature.

**WebAssembly**: `rustup target add wasm32-unknown-unknown`, then **wasm-bindgen** / **wasm-pack** generate JavaScript bindings, so a Rust simulation can run at near-native speed inside a web page — this is how many interactive scientific demos work.

```rust norun
#![no_std]
#![no_main]

use core::panic::PanicInfo;

#[panic_handler]
fn panic(_: &PanicInfo) -> ! { loop {} }          // no OS to report to: halt

#[unsafe(no_mangle)]
pub extern "C" fn _start() -> ! {
    let uart = 0x1000_0000 as *mut u8;              // memory-mapped serial port on a QEMU RISC-V board
    for &b in b"hello from bare metal\n" {
        unsafe { uart.write_volatile(b) };
    }
    loop {}
}
```

:::quiz single
What does `#![no_std]` remove?
- [ ] The borrow checker
- [x] The standard library, leaving `core` (and optionally `alloc`), so the crate can run without an operating system
- [ ] All macros
- [ ] Generics
> `Option`, `Result`, iterators, slices and traits all live in `core`.
:::

:::quiz multi
Where is `no_std` Rust used?
- [x] Microcontroller firmware
- [x] Operating-system kernels and bootloaders
- [x] Portable computational libraries that also run in WebAssembly
- [ ] Only in unsafe code
> Most `no_std` code is entirely safe.
:::

:::exercise Formatting without the standard library
In `no_std` code there's no `String` and no `format!`. Write `fn fmt_i32(n: i32, buf: &mut [u8; 11]) -> &str` that writes the decimal representation of `n` into the end of `buf` and returns it as a `&str` borrowed from `buf`, using only `core` features: no heap allocation, no `to_string`. It must handle `0`, negative numbers and `i32::MIN` (whose absolute value doesn't fit in an `i32`).
```rust starter
fn fmt_i32(n: i32, buf: &mut [u8; 11]) -> &str {
    let mut v = n.abs();
    let mut i = buf.len();
    while v > 0 {
        i -= 1;
        buf[i] = b'0' + (v % 10) as u8;
        v /= 10;
    }
    core::str::from_utf8(&buf[i..]).unwrap()
}
```
```rust solution
fn fmt_i32(n: i32, buf: &mut [u8; 11]) -> &str {
    let mut v = n.unsigned_abs();
    let mut i = buf.len();
    loop {
        i -= 1;
        buf[i] = b'0' + (v % 10) as u8;
        v /= 10;
        if v == 0 { break; }
    }
    if n < 0 {
        i -= 1;
        buf[i] = b'-';
    }
    core::str::from_utf8(&buf[i..]).unwrap()
}
```
```rust tests
fn main() {
    let mut b = [0u8; 11];
    check_eq!(fmt_i32(0, &mut b), "0");
    check_eq!(fmt_i32(1234, &mut b), "1234");
    check_eq!(fmt_i32(-56, &mut b), "-56");
    check_eq!(fmt_i32(i32::MAX, &mut b), "2147483647");
    check_eq!(fmt_i32(i32::MIN, &mut b), "-2147483648");
    let all_ok = [-1000, -9, 7, 10, 99999].iter().all(|&n| fmt_i32(n, &mut b) == n.to_string());
    check!(all_ok);
    cm::done();
}
```
- **L1** The returned `&str` borrows from `buf` (lifetime elision ties them together), so no allocation is needed. 11 bytes fit the longest value, `-2147483648`.
- **L2** `unsigned_abs` returns the magnitude as a `u32`, which can hold 2147483648. The starter's `abs()` overflows (and panics in debug builds) for `i32::MIN`.
- **L4–L9** Produce digits from least to most significant, filling the buffer backwards. A `loop` with the test at the end always emits at least one digit, so `0` prints as `"0"`; the starter's `while v > 0` printed nothing for zero and also dropped the minus sign.
- **L10–L13** Prepend the sign for negative numbers.
- **L14** The bytes are ASCII digits and `-`, so they are valid UTF-8 and `from_utf8` can't fail; `core::str` works without `std`. (Embedded code often uses `from_utf8_unchecked` here, with a `// SAFETY:` comment.)
:::

## 28.7 Choosing dependencies, and letting go of them

Every dependency is code you didn't write but are responsible for. It brings its own dependencies too. `cargo tree` shows the whole family, and it's often larger than you'd think.

**Before you add one, ask:**

| Question | Where to look |
|---|---|
| Could I write the part I need in 30 lines? | your own judgement |
| Is it maintained? | date of the last release, open issues |
| Do people rely on it? | downloads and "dependents" on crates.io |
| How much comes with it? | `cargo tree`, `cargo add --dry-run` |
| Does it contain unsafe code, or a build script? | the repository, `cargo geiger` |
| May I use it? | the license |
| Are there known problems? | `cargo audit` or `cargo deny check` |

**Then keep it small.** Switch off default features you don't need (`default-features = false`), and wrap the crate in a module of your own, so that only one file changes if you replace it.

**One crate, two versions.** Cargo allows exactly one copy per *compatible* range, but incompatible versions may live side by side. Then `rand 0.8` and `rand 0.9` are different crates to the compiler, and their types don't match. The error message is confusing: "expected `Rng`, found `Rng`". `cargo tree -d` lists such duplicates.

**Compatible** means: the first number that isn't zero is the same.

| Two versions | Compatible? |
|---|---|
| 1.2.0 and 1.9.3 | yes |
| 1.9.3 and 2.0.0 | no |
| 0.8.1 and 0.8.5 | yes |
| 0.8.5 and 0.9.0 | no |
| 0.0.3 and 0.0.4 | no |

**Your promises to others.** Once you publish, everything `pub` is a promise. Some are easy to miss: whether your type is `Send`, whether a trait can be made into a `dyn`, and the *types of your dependencies* if they appear in your signatures. `cargo semver-checks` finds many accidental breaks.

:::quiz single
Your library returns a `chrono::DateTime` from a public function. You update `chrono` from 0.4 to a hypothetical 0.5. What does that mean for your own version?
- [ ] Nothing, it's an internal detail
- [ ] A patch release is enough
- [x] It's a breaking change, because your users' `chrono` 0.4 types no longer match
- [ ] It depends on the number of users
> A type in your public signature is part of your interface, whoever wrote it.
:::

:::exercise Find duplicate crates
Write `fn duplicates(deps: &[(&str, (u32, u32, u32))]) -> Vec<String>`. Given names and versions, return the names (sorted, each once) that occur in **incompatible** versions, by the rule in the table above. Compatible versions of one crate don't count, because Cargo unifies them.
:::hint Hint
Reduce each version to its compatibility key: `(1, 0, 0)` for 1.x, `(0, 8, 0)` for 0.8.x, and the full version for 0.0.x.
:::
```rust starter
use std::collections::{BTreeMap, BTreeSet};

fn duplicates(deps: &[(&str, (u32, u32, u32))]) -> Vec<String> {
    let mut seen: BTreeMap<&str, BTreeSet<(u32, u32, u32)>> = BTreeMap::new();
    for &(name, v) in deps {
        seen.entry(name).or_default().insert(v);
    }
    seen.iter().filter(|(_, vs)| vs.len() > 1).map(|(n, _)| n.to_string()).collect()
}
```
```rust solution
use std::collections::{BTreeMap, BTreeSet};

fn key(v: (u32, u32, u32)) -> (u32, u32, u32) {
    match v {
        (0, 0, patch) => (0, 0, patch),
        (0, minor, _) => (0, minor, 0),
        (major, _, _) => (major, 0, 0),
    }
}

fn duplicates(deps: &[(&str, (u32, u32, u32))]) -> Vec<String> {
    let mut seen: BTreeMap<&str, BTreeSet<(u32, u32, u32)>> = BTreeMap::new();
    for &(name, v) in deps {
        seen.entry(name).or_default().insert(key(v));
    }
    seen.iter().filter(|(_, vs)| vs.len() > 1).map(|(n, _)| n.to_string()).collect()
}
```
```rust tests
fn main() {
    check_eq!(duplicates(&[("rand", (0, 8, 5)), ("rand", (0, 9, 0)), ("log", (0, 4, 1)), ("log", (0, 4, 20))]), vec!["rand"]);
    check_eq!(duplicates(&[("syn", (2, 0, 1)), ("syn", (1, 0, 9)), ("syn", (2, 0, 80))]), vec!["syn"]);
    check_eq!(duplicates(&[("a", (1, 2, 0)), ("a", (1, 9, 3))]), Vec::<String>::new());
    check_eq!(duplicates(&[("z", (0, 0, 3)), ("z", (0, 0, 4)), ("b", (3, 0, 0)), ("b", (4, 0, 0))]), vec!["b", "z"]);
    check_eq!(duplicates(&[]), Vec::<String>::new());
    cm::done();
}
```
- **L3–L9** The first non-zero number decides. The patterns are tried from the most special to the most general.
- **L14** A set of keys instead of versions: compatible versions fall together.
- **L16** A `BTreeMap` gives the names in order, without sorting.
:::

## This module on one page

- `cargo fmt`, `cargo clippy`, `cargo test`: before every commit, and automatically on the server.
- Accept general types, return specific ones.
- Leave room for growth: private fields, `#[non_exhaustive]`, builders.
- Property tests and fuzzing find the cases you didn't think of.
- `no_std` and WebAssembly take the same language to very small and very strange places.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Publishing 1.0 before anyone has used it | stay at 0.x and listen |
| A dependency for one small function | write the function |
| `#[allow(clippy::all)]` | allow single lints, with a reason |

## Module project: a production-style command-line tool

**Goal.** Build `datastat`, a small tool shaped like a real one: subcommands (`summary`, `histogram`, `filter`), flags with values and defaults (`--column`, `--bins`, `--min`, `--format table|csv|json`), a typed error enum with `Display`, a distinct process exit code per error category (usage error 2, data error 65, as in BSD's `sysexits.h`), help text, configuration through an environment variable, and output formatting separated from computation so each is testable. Since the playground has no files or real arguments, the demo runs the tool on built-in data with several simulated command lines, showing both successes and failures with their exit codes.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::HashMap;
use std::fmt;

#[derive(Debug, PartialEq)]
enum CliError {
    Usage(String),
    Data { line: usize, msg: String },
    NoData(String),
}

impl CliError {
    fn exit_code(&self) -> i32 {
        match self {
            CliError::Usage(_) => 2,
            CliError::Data { .. } | CliError::NoData(_) => 65,
        }
    }
}

impl fmt::Display for CliError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            CliError::Usage(m) => write!(f, "usage error: {m}\n{HELP}"),
            CliError::Data { line, msg } => write!(f, "data error on line {line}: {msg}"),
            CliError::NoData(m) => write!(f, "no data: {m}"),
        }
    }
}

impl std::error::Error for CliError {}

const HELP: &str = "usage: datastat <summary|histogram|filter> [--column NAME] [--bins N] [--min X] [--format table|csv|json]";

#[derive(Debug, Clone, Copy, PartialEq)]
enum Format { Table, Csv, Json }

#[derive(Debug, PartialEq)]
enum Command { Summary, Histogram { bins: usize }, Filter { min: f64 } }

#[derive(Debug, PartialEq)]
struct Args { command: Command, column: String, format: Format }

fn parse_args(argv: &[&str], env: &HashMap<&str, &str>) -> Result<Args, CliError> {
    let usage = |m: String| CliError::Usage(m);
    let (&cmd, rest) = argv.split_first().ok_or_else(|| usage("missing subcommand".into()))?;
    let mut flags: HashMap<&str, &str> = HashMap::new();
    let mut it = rest.iter();
    while let Some(&flag) = it.next() {
        let name = flag.strip_prefix("--").ok_or_else(|| usage(format!("unexpected argument '{flag}'")))?;
        if !["column", "bins", "min", "format"].contains(&name) { return Err(usage(format!("unknown flag --{name}"))); }
        let &value = it.next().ok_or_else(|| usage(format!("--{name} needs a value")))?;
        flags.insert(name, value);
    }
    let number = |name: &str, default: &str| -> Result<f64, CliError> {
        let raw = flags.get(name).copied().unwrap_or(default);
        raw.parse().map_err(|_| usage(format!("--{name} expects a number, got '{raw}'")))
    };
    let command = match cmd {
        "summary" => Command::Summary,
        "histogram" => {
            let bins = number("bins", "5")?;
            if bins < 1.0 || bins.fract() != 0.0 { return Err(usage("--bins must be a positive integer".into())); }
            Command::Histogram { bins: bins as usize }
        }
        "filter" => Command::Filter { min: number("min", "0")? },
        other => return Err(usage(format!("unknown subcommand '{other}'"))),
    };
    let format_name = flags.get("format").or(env.get("DATASTAT_FORMAT")).copied().unwrap_or("table");
    let format = match format_name {
        "table" => Format::Table,
        "csv" => Format::Csv,
        "json" => Format::Json,
        f => return Err(usage(format!("unknown format '{f}'"))),
    };
    let column = flags.get("column").copied().unwrap_or("value").to_string();
    Ok(Args { command, column, format })
}

fn read_column(csv: &str, column: &str) -> Result<Vec<f64>, CliError> {
    let mut lines = csv.lines();
    let header = lines.next().ok_or_else(|| CliError::NoData("empty input".into()))?;
    let names: Vec<&str> = header.split(',').map(str::trim).collect();
    let idx = names.iter().position(|n| *n == column)
        .ok_or_else(|| CliError::Usage(format!("no column '{column}' (have: {})", names.join(", "))))?;
    let mut values = Vec::new();
    for (i, line) in lines.enumerate() {
        if line.trim().is_empty() { continue; }
        let fields: Vec<&str> = line.split(',').map(str::trim).collect();
        let field = fields.get(idx).ok_or(CliError::Data { line: i + 2, msg: format!("expected {} fields", names.len()) })?;
        let v = field.parse().map_err(|_| CliError::Data { line: i + 2, msg: format!("'{field}' is not a number") })?;
        values.push(v);
    }
    if values.is_empty() { return Err(CliError::NoData(format!("column '{column}' has no rows"))); }
    Ok(values)
}

type Table = (Vec<String>, Vec<Vec<String>>);

fn compute(cmd: &Command, v: &[f64]) -> Table {
    let n = v.len() as f64;
    match *cmd {
        Command::Summary => {
            let mean = v.iter().sum::<f64>() / n;
            let sd = (v.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (n - 1.0).max(1.0)).sqrt();
            let min = v.iter().copied().fold(f64::INFINITY, f64::min);
            let max = v.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            let rows = [("count", n), ("mean", mean), ("std", sd), ("min", min), ("max", max)];
            (vec!["stat".into(), "value".into()], rows.iter().map(|(k, x)| vec![k.to_string(), format!("{x:.3}")]).collect())
        }
        Command::Histogram { bins } => {
            let min = v.iter().copied().fold(f64::INFINITY, f64::min);
            let max = v.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            let width = ((max - min) / bins as f64).max(f64::MIN_POSITIVE);
            let mut counts = vec![0usize; bins];
            for &x in v { counts[(((x - min) / width) as usize).min(bins - 1)] += 1; }
            let rows = counts.iter().enumerate().map(|(b, &c)| {
                let lo = min + b as f64 * width;
                vec![format!("[{lo:.2}, {:.2})", lo + width), c.to_string(), "#".repeat(c)]
            }).collect();
            (vec!["bin".into(), "count".into(), "bar".into()], rows)
        }
        Command::Filter { min } => {
            let rows = v.iter().enumerate().filter(|&(_, &x)| x >= min).map(|(i, x)| vec![i.to_string(), x.to_string()]).collect();
            (vec!["row".into(), "value".into()], rows)
        }
    }
}

fn render((header, rows): &Table, format: Format) -> String {
    match format {
        Format::Csv => std::iter::once(header).chain(rows).map(|r| r.join(",")).collect::<Vec<_>>().join("\n"),
        Format::Json => {
            let objs: Vec<String> = rows.iter().map(|r| {
                let fields: Vec<String> = header.iter().zip(r).map(|(k, v)| format!("\"{k}\":\"{v}\"")).collect();
                format!("{{{}}}", fields.join(","))
            }).collect();
            format!("[{}]", objs.join(","))
        }
        Format::Table => {
            let widths: Vec<usize> = (0..header.len())
                .map(|c| std::iter::once(header).chain(rows).map(|r| r[c].chars().count()).max().unwrap_or(0))
                .collect();
            let line = |r: &Vec<String>| r.iter().zip(&widths).map(|(s, w)| format!("{s:<w$}")).collect::<Vec<_>>().join("  ").trim_end().to_string();
            let mut out = vec![line(header), widths.iter().map(|w| "-".repeat(*w)).collect::<Vec<_>>().join("  ")];
            out.extend(rows.iter().map(line));
            out.join("\n")
        }
    }
}

fn run(argv: &[&str], env: &HashMap<&str, &str>, input: &str) -> Result<String, CliError> {
    let args = parse_args(argv, env)?;
    let values = read_column(input, &args.column)?;
    Ok(render(&compute(&args.command, &values), args.format))
}

fn main() {
    let data = "time, value, label\n0, 2.5, a\n1, 3.1, b\n2, 2.9, c\n3, 7.4, d\n4, 3.3, e\n5, 2.0, f\n6, 4.8, g\n";
    let mut env = HashMap::new();
    let invocations: [&[&str]; 9] = [
        &["summary"],
        &["histogram", "--bins", "4"],
        &["filter", "--min", "3.2", "--format", "csv"],
        &["summary", "--column", "time", "--format", "json"],
        &[],
        &["summary", "--colour", "red"],
        &["histogram", "--bins", "2.5"],
        &["summary", "--column", "label"],
        &["summary", "--column", "pressure"],
    ];
    for argv in invocations {
        println!("$ datastat {}", argv.join(" "));
        match run(argv, &env, data) {
            Ok(out) => println!("{out}\n[exit 0]\n"),
            Err(e) => println!("{}\n[exit {}]\n", e.to_string().lines().next().unwrap(), e.exit_code()),
        }
    }
    env.insert("DATASTAT_FORMAT", "csv");
    println!("$ DATASTAT_FORMAT=csv datastat filter --min 4\n{}", run(&["filter", "--min", "4"], &env, data).unwrap());
    println!("\n$ datastat summary   (on a file with a bad row)");
    if let Err(e) = run(&["summary"], &HashMap::new(), "value\n1.0\n2.0\nx.5\n") { println!("{e}\n[exit {}]", e.exit_code()); }
}
```
- **L4–L9** One error enum for the whole tool, with structured data rather than pre-formatted strings, so callers (and tests) can match on it.
- **L11–L18** Exit codes are a property of the error category: scripts calling the tool can distinguish "you called me wrong" (2) from "your data is bad" (65).
- **L20–L28** User-facing messages; usage errors append the help text.
- **L30–L32** `Error` makes the type work with `?` into `Box<dyn Error>` and with `anyhow`; the help text is one constant.
- **L34–L41** Parsed arguments are a typed value: after parsing, the rest of the program can't encounter an invalid combination.
- **L43–L53** A small argument parser: split off the subcommand, then read `--name value` pairs, rejecting unknown flags and missing values with precise messages (in a real tool, clap generates all of this from a struct with `#[derive(Parser)]`).
- **L54–L57** Numeric flags are parsed in one place, with the flag name in the error.
- **L58–L67** Subcommands with their own validation; `--bins 2.5` is rejected, not truncated.
- **L68–L76** Precedence for configuration: an explicit flag beats the environment variable, which beats the default — the standard order for command-line tools. The environment is passed in as a map so tests can control it.
- **L79–L95** Reading data: find the column by header name (listing the available ones if it's missing), skip blank lines, and report the exact line of malformed data.
- **L97–L127** Computation returns a plain table (header plus rows of strings), independent of how it will be shown: summary statistics, a histogram with clamped bin indices (so the maximum falls in the last bin) and a guard against zero-width bins, and a filter.
- **L129–L149** Three renderers for the same table: CSV, JSON and an aligned text table whose column widths come from the longest cell.
- **L151–L155** `run` composes the stages and is what tests call; it never prints or exits, so it's fully testable.
- **L157–L182** `main` is the only place that touches the "outside world": it formats errors and reports exit codes (a real tool would call `std::process::exit(e.exit_code())`). The demo covers each subcommand and format, the environment variable, and every error category.

Output:

```text
$ datastat summary
stat   value
-----  -----
count  7.000
mean   3.714
std    1.843
min    2.000
max    7.400
[exit 0]

$ datastat histogram --bins 4
bin           count  bar
------------  -----  -----
[2.00, 3.35)  5      #####
[3.35, 4.70)  0
[4.70, 6.05)  1      #
[6.05, 7.40)  1      #
[exit 0]

$ datastat filter --min 3.2 --format csv
row,value
3,7.4
4,3.3
6,4.8
[exit 0]

$ datastat summary --column time --format json
[{"stat":"count","value":"7.000"},{"stat":"mean","value":"3.000"},{"stat":"std","value":"2.160"},{"stat":"min","value":"0.000"},{"stat":"max","value":"6.000"}]
[exit 0]

$ datastat 
usage error: missing subcommand
[exit 2]

$ datastat summary --colour red
usage error: unknown flag --colour
[exit 2]

$ datastat histogram --bins 2.5
usage error: --bins must be a positive integer
[exit 2]

$ datastat summary --column label
data error on line 2: 'a' is not a number
[exit 65]

$ datastat summary --column pressure
usage error: no column 'pressure' (have: time, value, label)
[exit 2]

$ DATASTAT_FORMAT=csv datastat filter --min 4
row,value
3,7.4
6,4.8

$ datastat summary   (on a file with a bad row)
data error on line 4: 'x.5' is not a number
[exit 65]
```
:::

## Twenty books, one chapter

:::merge
all: Good tools and careful interfaces keep a project alive after the first version works.
trpl | covers profiles, publishing, workspaces and custom commands, and lists useful tools in an appendix.
progrust | explains publishing and workspaces at the end of its chapter on crates.
rustaceans | is about exactly this: interfaces that don't surprise, project structure, testing, and a tour of the ecosystem.
inaction | shows by example how many fields Rust reaches, from the command line to a kernel.
codepro | shows a professional's toolbox at work, from `cargo` tricks and tests to a small REST service.
effective | Dependencies, tooling, and life beyond standard Rust *(Items 21 to 35)*
zero2prod | One service, from an empty folder to production *(the whole book)*
differ: Lists of recommended crates go out of date faster than anything else in a book. Use crates.io, lib.rs and the questions in section 28.7 to check them.
:::
