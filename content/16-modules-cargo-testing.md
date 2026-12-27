---
title: Modules, Crates, Cargo, Testing and Documentation
part: Part III · Abstraction and Real Programs
focus: ★★☆ Core
time: 10 h
summary: Organising real programs. The module system - mod, files and directories, paths, use, pub and pub(crate), re-exports and designing a public API; packages, crates, Cargo.toml, dependencies, features, profiles and workspaces; unit tests, integration tests, should_panic and Result-returning tests; documentation comments, doctests and rustdoc; and property-based testing with shrinking. Project: your own cargo-test-style test runner, with panic capture, timing and a report.
tag: From one file to a real project: modules, dependencies, tests and documentation.
first: 1,2,3,5
---

A single file is fine for small programs. Real projects need structure: modules to group code and hide details, crates to share it, tests to keep it correct, and documentation to explain it. Rust's tooling for all four is built in.

:::start
plain: A module is a room with a door: things inside are private until you mark them `pub`. A crate is a house. Cargo is the builder who fetches the material, puts it together and runs the inspections.
can: organise code in modules and files
can: add dependencies and understand version numbers
can: write unit, integration and documentation tests
words: module system, crate, visibility, Cargo, dependency, semantic versioning, unit test, integration test, test double
:::

## 16.1 Modules, paths and visibility

A **module** is a namespace that groups items (functions, types, constants, other modules) and controls what's visible outside. Everything is **private by default**: visible to its own module and that module's children, and nowhere else.

```rust
mod shop {
    pub mod catalog {
        #[derive(Debug)]
        pub struct Item {
            pub name: String,         // public field
            price_cents: u64,         // private: only code inside `catalog` can touch it
        }

        impl Item {
            pub fn new(name: &str, price_cents: u64) -> Item {
                Item { name: name.to_string(), price_cents }
            }
            pub fn price(&self) -> u64 { self.price_cents }
        }

        pub(crate) fn discount(price: u64, percent: u64) -> u64 {   // visible within this crate only
            price - price * percent / 100
        }
    }

    pub mod checkout {
        use super::catalog::{self, Item};    // `super` = the parent module; `self` imports `catalog` itself

        pub fn total(items: &[Item], percent_off: u64) -> u64 {
            items.iter().map(|i| catalog::discount(i.price(), percent_off)).sum()
        }
    }

    pub use catalog::Item;                   // re-export: users can write shop::Item
}

use shop::checkout::total;

fn main() {
    let basket = vec![shop::Item::new("tea", 450), shop::catalog::Item::new("cake", 300)];
    println!("{} items, total {} cents", basket.len(), total(&basket, 10));
    println!("{}", basket[0].name);
    // println!("{}", basket[0].price_cents);   // error[E0616]: field is private
}
```

| Visibility | Visible to |
|---|---|
| (nothing) | the current module and its descendants |
| `pub` | everyone who can reach the parent module |
| `pub(crate)` | the whole current crate, but not other crates |
| `pub(super)` | the parent module |
| `pub(in path)` | a specific ancestor module |

Paths: `crate::a::b` (absolute, from the crate root), `super::x` (the parent), `self::x` (the current module). `use` brings names into scope; `pub use` **re-exports** them, so a crate can present a flat, convenient public API (`shop::Item`) while keeping its internal structure (`shop::catalog::Item`) free to change.

**Modules in files.** `mod catalog;` (with a semicolon) tells the compiler to load the module from `catalog.rs`, or from `catalog/mod.rs`, next to the current file:

```text
src/
├── main.rs          // mod shop;
├── shop.rs          // pub mod catalog; pub mod checkout; pub use catalog::Item;
└── shop/
    ├── catalog.rs
    └── checkout.rs
```

:::quiz single
Without any `pub`, who can call a function defined in `mod a::b`?
- [ ] Anyone in the crate
- [x] Code in `b` itself and in modules nested inside `b`
- [ ] Code in module `a` only
- [ ] Nobody
> Privacy is relative to the defining module. A child can see its ancestors' private items, but not the other way round.
:::

:::quiz multi
Which statements are true?
- [x] `pub use inner::Thing;` makes `Thing` available at the outer path too
- [x] Struct fields are private unless marked `pub`, even if the struct is `pub`
- [x] `pub(crate)` items can't be used by other crates
- [ ] Every module must be in its own file
> Inline `mod name { … }` blocks are common for small modules and for tests.
:::

:::exercise Design a module's public API
Complete `mod bank` so that the tests (outside the module) can use `bank::Account` (re-exported from `bank::account`) with `Account::open(owner: &str) -> Account`, `deposit(&mut self, cents: u64)`, `withdraw(&mut self, cents: u64) -> Result<(), String>` (error `"insufficient funds"`) and `balance(&self) -> u64`. The balance must be a **private** field, so it can only change through these methods, and withdrawing must never let the balance go negative.
```rust starter
mod bank {
    pub mod account {
        pub struct Account {
            pub owner: String,
            balance: u64,
        }
        impl Account {
            pub fn open(owner: &str) -> Account { Account { owner: owner.into(), balance: 0 } }
            pub fn deposit(&mut self, cents: u64) { self.balance += cents; }
            pub fn withdraw(&mut self, cents: u64) -> Result<(), String> {
                self.balance = self.balance.saturating_sub(cents);
                Ok(())
            }
            pub fn balance(&self) -> u64 { self.balance }
        }
    }
    pub use account::Account;
}
```
```rust solution
mod bank {
    pub mod account {
        pub struct Account {
            pub owner: String,
            balance: u64,
        }

        impl Account {
            pub fn open(owner: &str) -> Account {
                Account { owner: owner.into(), balance: 0 }
            }
            pub fn deposit(&mut self, cents: u64) {
                self.balance += cents;
            }
            pub fn withdraw(&mut self, cents: u64) -> Result<(), String> {
                if cents > self.balance {
                    return Err("insufficient funds".to_string());
                }
                self.balance -= cents;
                Ok(())
            }
            pub fn balance(&self) -> u64 {
                self.balance
            }
        }
    }

    pub use account::Account;
}
```
```rust tests
use bank::Account;

fn main() {
    let mut a = Account::open("Ana");
    a.deposit(5_000);
    check_eq!(a.withdraw(1_500), Ok(()));
    check_eq!(a.balance(), 3_500);
    check_eq!(a.withdraw(10_000), Err("insufficient funds".to_string()));
    check_eq!(a.balance(), 3_500);
    check_eq!(a.owner.as_str(), "Ana");
    cm::done();
}
```
- **L3–L6** The struct and its `owner` field are public; `balance` is private, so code outside `bank::account` can't write `a.balance = 1_000_000`.
- **L15–L21** The only way to reduce the balance checks the funds first. The starter's `saturating_sub` silently emptied the account and **reported success**, so the caller believed £100 had been paid out of £35.
- **L28** The re-export lets users write `bank::Account`, hiding the inner module layout.
:::

## 16.2 Packages, crates and Cargo

- A **crate** is a compilation unit: a library (`src/lib.rs`) or a binary (`src/main.rs`, or each file in `src/bin/`).
- A **package** is one `Cargo.toml` describing one library and any number of binaries.
- A **workspace** is several packages built together, sharing one `Cargo.lock` and `target/` directory.

```toml
[package]
name = "weather-station"
version = "0.3.1"
edition = "2024"
rust-version = "1.85"                    # the minimum supported compiler
description = "Collects and summarises sensor readings"
license = "MIT OR Apache-2.0"

[dependencies]
serde = { version = "1.0", features = ["derive"] }
chrono = { version = "0.4", default-features = false, features = ["clock"] }
plotters = { version = "0.3", optional = true }       # only built when a feature asks for it
sensor-core = { path = "../sensor-core" }               # a local crate
rand = { git = "https://github.com/rust-random/rand" }  # straight from a repository

[dev-dependencies]                                      # only for tests, examples and benchmarks
proptest = "1"

[features]
default = []
charts = ["dep:plotters"]                               # `cargo build --features charts`

[profile.release]
opt-level = 3
lto = "thin"                                            # link-time optimisation
codegen-units = 1
panic = "abort"
debug = 1                                               # line tables, for profiling
```

| Concept | What it means |
|---|---|
| Version requirement `"1.0"` | caret semantics: `>= 1.0.0, < 2.0.0` (Module 1's exercise) |
| `Cargo.lock` | exact versions resolved; commit it for applications |
| Features | compile-time switches, additive; code checks them with `#[cfg(feature = "charts")]` |
| Profiles | `dev` (debug) and `release` settings: optimisation, debug info, overflow checks, panic strategy |
| `cargo tree` | shows the dependency graph; `cargo update` refreshes the lock file |
| `cargo publish` | uploads a library to crates.io (versions are permanent; yanking hides one from new resolutions) |

Conditional compilation uses `#[cfg(...)]` attributes and the `cfg!` macro:

```rust
#[cfg(target_os = "linux")]
fn platform() -> &'static str { "Linux" }
#[cfg(not(target_os = "linux"))]
fn platform() -> &'static str { "not Linux" }

fn main() {
    println!("running on {} ({}-bit), debug assertions: {}",
             platform(), usize::BITS, cfg!(debug_assertions));
}
```

:::quiz single
What does `charts = ["dep:plotters"]` in `[features]` do?
- [ ] Always compiles `plotters`
- [x] Defines a feature `charts` that, when enabled, pulls in the optional `plotters` dependency
- [ ] Renames `plotters` to `charts`
- [ ] Disables `plotters`
> Features let users opt into heavy dependencies they need, and keep builds small for everyone else.
:::

:::quiz multi
Which statements about Cargo are true?
- [x] `[dev-dependencies]` are used only for tests, examples and benchmarks
- [x] A workspace shares one lock file between packages
- [x] `#[cfg(feature = "x")]` includes code only when feature `x` is enabled
- [ ] Features can be used to remove functionality enabled by another crate
> Features are additive: if any crate in the build enables one, it's on for everyone, so a feature must never break code that doesn't use it.
:::

:::exercise Parse a dependency line
Write `fn parse_dep(line: &str) -> Option<Dep>` for `Cargo.toml` dependency lines of two forms: `name = "1.2"` and `name = { version = "1.0", features = ["a", "b"] }`. Return `Dep { name, version, features }` (with `features` empty for the short form). Anything else — no `=`, no version, a missing quote — returns `None`. You don't need a full TOML parser: use `split_once`, `strip_prefix`, `strip_suffix`, `find` and `split`.
```rust starter
fn parse_dep(line: &str) -> Option<Dep> {
    let (name, rest) = line.split_once('=')?;
    let version = rest.trim().trim_matches('"').to_string();
    Some(Dep { name: name.trim().to_string(), version, features: vec![] })
}
```
```rust solution
fn quoted(s: &str) -> Option<&str> {
    s.trim().strip_prefix('"')?.strip_suffix('"')
}

fn parse_dep(line: &str) -> Option<Dep> {
    let (name, rest) = line.split_once('=')?;
    let name = name.trim();
    let rest = rest.trim();
    if name.is_empty() {
        return None;
    }
    if let Some(table) = rest.strip_prefix('{').and_then(|r| r.strip_suffix('}')) {
        let v_start = table.find("version")?;
        let after = table[v_start + "version".len()..].trim_start().strip_prefix('=')?;
        let after = after.trim_start().strip_prefix('"')?;
        let version = &after[..after.find('"')?];
        let mut features = Vec::new();
        if let Some(f_start) = table.find("features") {
            let list = &table[f_start..];
            let open = list.find('[')?;
            let close = list.find(']')?;
            for f in list[open + 1..close].split(',').filter(|f| !f.trim().is_empty()) {
                features.push(quoted(f)?.to_string());
            }
        }
        Some(Dep { name: name.to_string(), version: version.to_string(), features })
    } else {
        Some(Dep { name: name.to_string(), version: quoted(rest)?.to_string(), features: vec![] })
    }
}
```
```rust tests
#[derive(Debug, PartialEq)]
struct Dep { name: String, version: String, features: Vec<String> }
fn d(n: &str, v: &str, f: &[&str]) -> Option<Dep> {
    Some(Dep { name: n.into(), version: v.into(), features: f.iter().map(|s| s.to_string()).collect() })
}

fn main() {
    check_eq!(parse_dep(r#"rand = "0.9""#), d("rand", "0.9", &[]));
    check_eq!(parse_dep(r#"serde = { version = "1.0", features = ["derive", "rc"] }"#), d("serde", "1.0", &["derive", "rc"]));
    check_eq!(parse_dep(r#"tokio={version="1",features=[]}"#), d("tokio", "1", &[]));
    check_eq!(parse_dep(r#"log = { features = ["std"], version = "0.4" }"#), d("log", "0.4", &["std"]));
    check_eq!(parse_dep(r#"bad = { features = ["x"] }"#), None);
    check_eq!(parse_dep("no equals sign"), None);
    check_eq!(parse_dep(r#"half = "1.0"#), None);
    cm::done();
}
```
- **L1–L3** A small helper strips one pair of surrounding quotes, or fails with `None`.
- **L5–L11** Split at the first `=` into the name and the rest.
- **L12** An inline table is enclosed in braces.
- **L13–L16** Find `version`, skip to its `=`, and take the quoted text up to the closing quote. The order of keys inside the table doesn't matter.
- **L17–L25** Features, if present, are the quoted items between `[` and `]`; an empty list is fine.
- **L28** The short form is just a quoted version. The starter treated the whole inline table as a version string and accepted text with a missing quote.
:::

## 16.3 Unit and integration tests

Tests are ordinary functions annotated with `#[test]`. `cargo test` compiles a special test binary, runs every test in parallel threads, and reports failures:

```rust norun
pub fn add(a: i32, b: i32) -> i32 { a + b }

#[cfg(test)]                      // compiled only for `cargo test`
mod tests {
    use super::*;                 // the tests can see the parent module's private items

    #[test]
    fn adds_small_numbers() {
        assert_eq!(add(2, 3), 5);
    }

    #[test]
    fn negative_numbers() {
        assert_eq!(add(-2, -3), -5, "sum of negatives should be negative");
    }

    #[test]
    #[should_panic(expected = "attempt to add with overflow")]
    fn overflow_panics_in_debug() {
        add(i32::MAX, 1);
    }

    #[test]
    fn parse_works() -> Result<(), std::num::ParseIntError> {   // `?` inside a test
        assert_eq!("42".parse::<i32>()?, 42);
        Ok(())
    }

    #[test]
    #[ignore = "slow: run with `cargo test -- --ignored`"]
    fn exhaustive_check() { /* … */ }
}
```

```text
$ cargo test
running 5 tests
test tests::adds_small_numbers ... ok
test tests::negative_numbers ... ok
test tests::overflow_panics_in_debug - should panic ... ok
test tests::parse_works ... ok
test tests::exhaustive_check ... ignored, slow: run with `cargo test -- --ignored`

test result: ok. 4 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

- **Unit tests** live next to the code in a `#[cfg(test)] mod tests` and can test private functions.
- **Integration tests** live in the `tests/` directory; each file is a separate crate that can only use your library's **public** API, exactly like a user would.
- `cargo test name_fragment` runs only matching tests; `-- --nocapture` shows `println!` output; `-- --test-threads=1` runs them one at a time.
- `assert!`, `assert_eq!`, `assert_ne!` and `debug_assert!` take optional format arguments for the failure message.

Good tests check **behaviour and edge cases** (empty input, one element, maximum values, invalid input), not implementation details, and each failing test should point to one specific problem.

:::quiz single
Why can unit tests call private functions while integration tests can't?
- [ ] Integration tests run in release mode
- [x] Unit tests are a child module of the code (`use super::*`), and children can see their ancestors' private items; integration tests are separate crates
- [ ] Private functions are made public in test builds
- [ ] They can't: neither can
> That's also why integration tests are the right place to check that the public API is usable.
:::

:::quiz multi
Which statements about `cargo test` are true?
- [x] Tests run in parallel by default
- [x] `#[should_panic]` passes only if the test panics
- [x] A test returning `Result` fails if it returns `Err`
- [ ] Test output from `println!` is always shown
> Output is captured and shown only for failing tests, unless you pass `--nocapture`.
:::

:::exercise Word wrap, tested by its properties
Write `fn wrap(text: &str, width: usize) -> Vec<String>`: greedy word wrapping where each line holds as many whole words (separated by single spaces) as fit within `width` characters; a single word longer than `width` goes on a line of its own. The tests don't compare exact outputs for random inputs; they check **properties**: no line exceeds `width` unless it's a single long word, no line is empty, and joining the lines gives back the original words in order.
```rust starter
fn wrap(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut line = String::new();
    for word in text.split_whitespace() {
        if line.len() + word.len() > width {
            lines.push(line.clone());
            line.clear();
        }
        line.push_str(word);
        line.push(' ');
    }
    lines.push(line);
    lines
}
```
```rust solution
fn wrap(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut line = String::new();
    for word in text.split_whitespace() {
        let needed = if line.is_empty() { word.chars().count() } else { line.chars().count() + 1 + word.chars().count() };
        if !line.is_empty() && needed > width {
            lines.push(std::mem::take(&mut line));
        }
        if !line.is_empty() {
            line.push(' ');
        }
        line.push_str(word);
    }
    if !line.is_empty() {
        lines.push(line);
    }
    lines
}
```
```rust tests
fn props_hold(text: &str, width: usize) -> bool {
    let lines = wrap(text, width);
    let words: Vec<&str> = text.split_whitespace().collect();
    let rejoined: Vec<&str> = lines.iter().flat_map(|l| l.split(' ')).collect();
    lines.iter().all(|l| !l.is_empty() && !l.starts_with(' ') && !l.ends_with(' '))
        && lines.iter().all(|l| l.chars().count() <= width || !l.contains(' '))
        && rejoined == words
}

fn main() {
    check_eq!(wrap("the quick brown fox jumps", 10), vec!["the quick", "brown fox", "jumps"]);
    check_eq!(wrap("a b c", 1), vec!["a", "b", "c"]);
    check_eq!(wrap("supercalifragilistic is long", 6), vec!["supercalifragilistic", "is", "long"]);
    check_eq!(wrap("   ", 5), Vec::<String>::new());
    check!(props_hold("Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor", 12));
    check!(props_hold("élan vital café naïve résumé", 9));
    cm::done();
}
```
- **L5** The length the line would have with this word added (with one space if the line isn't empty), counted in **characters**: byte lengths over-count accented text.
- **L6–L8** If it doesn't fit, finish the current line first. `mem::take` moves the line out and leaves an empty `String`, avoiding the starter's `clone`.
- **L9–L12** Spaces go **between** words. The starter added a trailing space after every word (and counted it wrongly), and pushed an empty first line when the very first word was longer than `width`.
- **L14–L16** Don't emit a final empty line (for blank input, return no lines at all).
:::

## 16.4 Documentation and doctests

Documentation comments are Markdown:

- `///` documents the item that follows;
- `//!` documents the enclosing item (put it at the top of `lib.rs` to describe the crate).

`cargo doc --open` builds HTML documentation for your crate and all its dependencies. Code blocks inside doc comments are **doctests**: `cargo test` compiles and runs them, so examples in the documentation can never silently go out of date.

```rust norun
//! # temperature
//!
//! Conversions between temperature scales.

/// Converts degrees Celsius to degrees Fahrenheit.
///
/// # Examples
///
/// ```
/// use temperature::c_to_f;
/// assert_eq!(c_to_f(100.0), 212.0);
/// assert_eq!(c_to_f(-40.0), -40.0);
/// ```
///
/// # Panics
///
/// Never. Non-finite inputs produce non-finite outputs.
pub fn c_to_f(c: f64) -> f64 {
    c * 9.0 / 5.0 + 32.0
}
```

Conventional sections: **Examples**, **Panics**, **Errors** (for functions returning `Result`), **Safety** (for `unsafe fn`: the conditions the caller must uphold, Module 22). Doc links like ``[`Vec::push`]`` become hyperlinks. `#![warn(missing_docs)]` makes undocumented public items a warning.

**Property-based testing.** Instead of hand-picking inputs, state a property that must hold for *all* inputs ("sorting twice equals sorting once", "parse(print(x)) == x") and let a library generate hundreds of random cases. When one fails, the library **shrinks** it to a minimal counterexample. The `proptest` and `quickcheck` crates do this; the exercises below build the core idea yourself.

```rust norun
proptest! {
    #[test]
    fn roundtrip(x in any::<u32>()) {
        prop_assert_eq!(x.to_string().parse::<u32>().unwrap(), x);
    }
}
```

:::quiz single
What happens to a code block inside a `///` comment when you run `cargo test`?
- [ ] Nothing: it's only shown in the HTML documentation
- [x] It's compiled and run as a test (a doctest)
- [ ] It's checked for spelling
- [ ] It's run only with `--doc-only`
> Mark a block `ignore`, `no_run` or `compile_fail` when it shouldn't be run as written.
:::

:::quiz multi
Which statements about property-based testing are true?
- [x] It checks a property against many generated inputs
- [x] On failure, shrinking searches for a smaller failing input
- [x] "decode(encode(x)) == x" is a typical property
- [ ] It replaces the need for any example-based tests
> Specific regression cases and known edge cases are still worth writing down explicitly.
:::

:::exercise A tiny property checker
Write `fn check_property(prop: impl Fn(u64) -> bool, cases: u32, seed: u64) -> Result<(), u64>` that tests `prop` on `cases` pseudo-random inputs and returns `Err(input)` for the **first** failing input, or `Ok(())`. Generate inputs with the xorshift64 generator — `x ^= x << 13; x ^= x >> 7; x ^= x << 17;` — starting from `seed` (use `seed | 1` so it's never 0), and test both the raw value and small values (`x % 1000`) on alternate cases, since bugs often hide near zero.
```rust starter
fn check_property(prop: impl Fn(u64) -> bool, cases: u32, seed: u64) -> Result<(), u64> {
    let mut x = seed | 1;
    for _ in 0..cases {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        if !prop(x) {
            return Ok(());
        }
    }
    Ok(())
}
```
```rust solution
fn check_property(prop: impl Fn(u64) -> bool, cases: u32, seed: u64) -> Result<(), u64> {
    let mut x = seed | 1;
    for i in 0..cases {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        let input = if i % 2 == 0 { x % 1000 } else { x };
        if !prop(input) {
            return Err(input);
        }
    }
    Ok(())
}
```
```rust tests
fn main() {
    check_eq!(check_property(|n| n.to_string().parse::<u64>() == Ok(n), 500, 42), Ok(()));
    check_eq!(check_property(|n| n.wrapping_add(1) > n || n == u64::MAX, 500, 7), Ok(()));
    let r = check_property(|n| n % 7 != 3, 500, 1);
    check!(matches!(r, Err(n) if n % 7 == 3));
    let small = check_property(|n| n >= 10, 200, 99);
    check!(matches!(small, Err(n) if n < 10));
    cm::done();
}
```
- **L1** `impl Fn(u64) -> bool` accepts any closure that tests one input.
- **L4–L6** One xorshift step: fast, deterministic for a given seed (so failures are reproducible), and never stuck at 0 if it doesn't start there.
- **L7** Alternate between small and large inputs. Random 64-bit values are almost never small, so the property "n ≥ 10" would pass a thousand random cases without the small ones.
- **L8–L10** Report the failing input. The starter returned `Ok(())` even when the property failed — a test harness that can't fail is worse than none.
:::

## 16.5 Shrinking, linting and benchmarking

When a property fails on a huge random input, the input is hard to debug. **Shrinking** repeatedly tries simpler candidates (smaller numbers, shorter lists) and keeps any that still fail, ending with a minimal counterexample. For numbers, a simple strategy tries `0`, then `n / 2`, then `n − 1`.

Two more tools keep code healthy:

- **`cargo clippy`** — over 700 lints for bugs, performance and style, such as needless clones, manual loops that could be iterators, `len() == 0` instead of `is_empty()`, suspicious arithmetic. Configure levels with `#![warn(clippy::pedantic)]` or `#[allow(clippy::too_many_arguments)]`.
- **`cargo fmt`** — the standard formatter (`rustfmt`); configure with `rustfmt.toml`. Most projects run it in CI so that formatting is never discussed in code review.

For performance, measure with a benchmark harness rather than one timing: **`criterion`** runs code many times, handles warm-up and statistics, and compares against previous runs. `std::hint::black_box(x)` stops the optimiser from deleting code whose result is unused.

```rust
use std::hint::black_box;
use std::time::Instant;

fn sum_to(n: u64) -> u64 { (1..=n).sum() }

fn main() {
    let start = Instant::now();
    let mut total = 0;
    for _ in 0..1000 {
        total += sum_to(black_box(10_000));      // black_box: the optimiser can't precompute this
    }
    let per_call = start.elapsed() / 1000;
    println!("result {total}, about {per_call:?} per call (a debug build: use --release and criterion for real numbers)");
}
```

:::quiz single
Why does a benchmark use `black_box`?
- [ ] To make the code slower and easier to measure
- [x] To stop the compiler from optimising away or precomputing the work being measured
- [ ] To hide the result from other threads
- [ ] To force heap allocation
> Optimisers are good at deleting computations whose results are never used, which makes naive benchmarks report impossibly fast times.
:::

:::quiz multi
Which statements are true?
- [x] `cargo clippy` reports likely bugs and unidiomatic code
- [x] `cargo fmt` formats code according to a standard style
- [x] Shrinking turns a large failing input into a small one
- [ ] Benchmarks should be run in debug builds
> Debug builds are often 10–100× slower and don't reflect real performance.
:::

:::exercise Shrink a counterexample
Write `fn shrink(prop: impl Fn(u64) -> bool, failing: u64) -> u64`. `failing` is an input for which `prop` returns `false`. Repeatedly try the candidates `0`, `n / 2` and `n − 1` (in that order) for the current `n`, moving to the first candidate that **still fails**; stop when none does, and return the final `n`. For a property like "n < 1000", it should find exactly 1000.
```rust starter
fn shrink(prop: impl Fn(u64) -> bool, failing: u64) -> u64 {
    let mut n = failing;
    while n > 0 && !prop(n / 2) {
        n /= 2;
    }
    n
}
```
```rust solution
fn shrink(prop: impl Fn(u64) -> bool, failing: u64) -> u64 {
    let mut n = failing;
    loop {
        let candidates = [0, n / 2, n.saturating_sub(1)];
        match candidates.into_iter().find(|&c| c < n && !prop(c)) {
            Some(smaller) => n = smaller,
            None => return n,
        }
    }
}
```
```rust tests
fn main() {
    check_eq!(shrink(|n| n < 1000, 987_654_321), 1000);
    check_eq!(shrink(|n| (n as f64).sqrt() < 30.0, 10_000_000), 900);
    check_eq!(shrink(|n| n > 5, 3), 0);
    check_eq!(shrink(|n| n.count_ones() < 3, u64::MAX), 7);
    check_eq!(shrink(|n| n % 2 == 0, 9_999_999), 156_249);
    cm::done();
}
```
- **L4** Candidates from most to least aggressive: jump to zero, halve, step down by one.
- **L5–L8** Take the first candidate that is smaller and still fails; if none does, `n` is minimal for this strategy. The starter only ever halved, so for "n < 1000" it stopped at 1883 (half of that passes), never trying `n − 1`.
- **L4** `saturating_sub` avoids underflow when `n` is 0; the `c < n` filter then rejects it.
- The last test shows the limit of greedy shrinking: for "n is even", the smallest failing input is 1, but from 156 249 both 78 124 (half) and 156 248 (one less) are even, so the search stops there. Real shrinkers try more candidates (n − 2, n / 4, …) and backtrack.
:::

## 16.6 Testing code that talks to the outside world

A function that reads the clock, the network or a file is hard to test: the result changes from run to run. The usual cure is to **pass the outside world in** as a trait. In production you hand over the real thing, in a test a **test double** that you control.

```rust
use std::cell::RefCell;

trait Mailer { fn send(&self, to: &str, text: &str) -> Result<(), String>; }

fn remind(users: &[(&str, u32)], mailer: &impl Mailer) -> usize {
    users
        .iter()
        .filter(|(_, days)| *days > 30)
        .filter(|(name, days)| mailer.send(name, &format!("{days} days without a login")).is_ok())
        .count()
}

struct FakeMailer { sent: RefCell<Vec<String>>, broken_for: &'static str }

impl Mailer for FakeMailer {
    fn send(&self, to: &str, _text: &str) -> Result<(), String> {
        if to == self.broken_for { return Err("mailbox full".into()); }
        self.sent.borrow_mut().push(to.to_string());
        Ok(())
    }
}

fn main() {
    let fake = FakeMailer { sent: RefCell::new(vec![]), broken_for: "eve" };
    let n = remind(&[("ada", 40), ("bob", 3), ("eve", 90)], &fake);
    println!("{n} sent, to {:?}", fake.sent.borrow());
}
```

The double records what was asked of it, and can fail on demand. No e-mail is sent, and the failure path gets tested too. (The `RefCell` is needed because `send` takes `&self`.)

**Kinds of tests in a project:**

| Kind | Where | Sees | Good for |
|---|---|---|---|
| Unit test | `mod tests` in the same file | private items too | small functions, edge cases |
| Integration test | `tests/*.rs` | the public API only | using the crate as a customer would |
| Doc test | `///` comments | the public API | keeping examples true |
| Property test | anywhere, with `proptest` | | rules that hold for all inputs |

**Useful switches:** `cargo test name` runs the matching tests, `-- --nocapture` shows their output, `-- --test-threads=1` runs them one after the other, and `#[ignore]` marks slow ones that you start with `-- --ignored`.

**Code that runs before your code.** A file `build.rs` next to `Cargo.toml` is compiled and run *before* the crate. It can generate source files, find C libraries, or pass settings on. It talks to Cargo by printing lines:

```rust norun
// build.rs
fn main() {
    println!("cargo::rerun-if-changed=build.rs");
    println!("cargo::rustc-env=BUILD_KIND=nightly-run");       // env!("BUILD_KIND") in the crate
}
```

:::quiz single
Your function calls `SystemTime::now()` and returns "good morning" or "good evening". What makes it testable?
- [ ] Running the test twice a day
- [ ] Marking the test `#[ignore]`
- [x] Taking the hour (or a clock trait) as a parameter
- [ ] Changing the system clock in the test
> Separate the decision from the source of the data. The part that reads the clock is then one trivial line.
:::

:::exercise Retry with a fake clock
Write `fn retry<C: Clock>(clock: &C, tries: u32, mut f: impl FnMut() -> Result<i32, String>) -> Result<i32, String>`. Call `f` up to `tries` times. After each failure *except the last*, sleep 100 ms, then 200, then 400, and so on. Return the first success or the last error. The tests use a clock that only writes down the pauses.
```rust starter
trait Clock { fn sleep(&self, ms: u64); }

fn retry<C: Clock>(clock: &C, tries: u32, mut f: impl FnMut() -> Result<i32, String>) -> Result<i32, String> {
    for _ in 0..tries {
        if let Ok(v) = f() { return Ok(v); }
        clock.sleep(100);
    }
    Err("gave up".into())
}
```
```rust solution
trait Clock { fn sleep(&self, ms: u64); }

fn retry<C: Clock>(clock: &C, tries: u32, mut f: impl FnMut() -> Result<i32, String>) -> Result<i32, String> {
    let mut pause = 100;
    for _ in 1..tries {
        if let Ok(v) = f() {
            return Ok(v);
        }
        clock.sleep(pause);
        pause *= 2;
    }
    f()
}
```
```rust tests
struct Fake(std::cell::RefCell<Vec<u64>>);
impl Clock for Fake { fn sleep(&self, ms: u64) { self.0.borrow_mut().push(ms); } }
fn main() {
    let c = Fake(Default::default());
    let mut n = 0;
    check_eq!(retry(&c, 5, || { n += 1; if n == 3 { Ok(n) } else { Err(format!("e{n}")) } }), Ok(3));
    check_eq!(*c.0.borrow(), vec![100, 200]);
    let c = Fake(Default::default());
    let mut n = 0;
    check_eq!(retry(&c, 4, || { n += 1; Err(format!("e{n}")) }), Err("e4".to_string()));
    check_eq!(*c.0.borrow(), vec![100, 200, 400]);
    cm::done();
}
```
- **L5** One attempt fewer than allowed: these are the ones that may be followed by a pause.
- **L9–L10** Doubling the pause ("exponential backoff") gives an overloaded service time to recover.
- **L12** The last attempt. Its result is the answer, success or not, and nobody waits after it.
:::

## This module on one page

- Everything is private until it says `pub`.
- `mod name;` loads `name.rs` or `name/mod.rs`. `use` only shortens names.
- Cargo reads `1.2.3` as "1.2.3 or any later 1.x".
- `cargo test` runs unit, integration and doc tests.
- Commit `Cargo.lock` for programs, and usually for libraries as well.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `pub` on everything | `pub(crate)` where the crate is enough |
| Writing `mod x;` in two files | once; elsewhere `use crate::x` |
| Logic in `main.rs`, so tests can't reach it | put it in `lib.rs`, keep `main` thin |

## Module project: a cargo-test-style test runner

**Goal.** Build a small test framework of the kind `cargo test` provides: tests are registered as `(name, fn())` pairs organised by module; the runner runs each one, catches panics with `std::panic::catch_unwind` (silencing the default panic message with a custom hook), measures each test's time, supports a name filter and `#[should_panic]`-style expectations, and prints a report with failures and a summary line. The library code being tested is organised into modules with `pub`, `pub(crate)` and a re-export.

:::answer Full solution with line-by-line explanation
```rust
use std::panic::{self, AssertUnwindSafe};
use std::time::{Duration, Instant};

mod stats {
    pub fn mean(xs: &[f64]) -> Option<f64> {
        if xs.is_empty() { None } else { Some(xs.iter().sum::<f64>() / xs.len() as f64) }
    }

    pub fn median(xs: &[f64]) -> Option<f64> {
        let mut v = xs.to_vec();
        v.sort_by(f64::total_cmp);
        let n = v.len();
        match n {
            0 => None,
            _ if n % 2 == 1 => Some(v[n / 2]),
            _ => Some((v[n / 2 - 1] + v[n / 2]) / 2.0),
        }
    }

    pub(crate) fn checked_ratio(a: u32, b: u32) -> u32 {
        if b == 0 {
            panic!("division by zero in ratio");
        }
        a / b
    }
}

mod textutil {
    pub fn initials(name: &str) -> String {
        name.split_whitespace().filter_map(|w| w.chars().next()).collect()
    }
}

pub use stats::{mean, median};

enum Expect { Pass, Panic(&'static str) }

struct Test {
    name: &'static str,
    f: fn(),
    expect: Expect,
}

enum Outcome { Ok, Failed(String) }

fn panic_message(e: &(dyn std::any::Any + Send)) -> String {
    e.downcast_ref::<&str>().map(|s| s.to_string())
        .or_else(|| e.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "non-string panic".into())
}

fn run(tests: &[Test], filter: &str) {
    panic::set_hook(Box::new(|_| {}));
    let selected: Vec<&Test> = tests.iter().filter(|t| t.name.contains(filter)).collect();
    println!("running {} tests", selected.len());
    let mut results: Vec<(&str, Outcome, Duration)> = Vec::new();
    for t in &selected {
        let start = Instant::now();
        let caught = panic::catch_unwind(AssertUnwindSafe(t.f));
        let elapsed = start.elapsed();
        let outcome = match (&t.expect, caught) {
            (Expect::Pass, Ok(())) => Outcome::Ok,
            (Expect::Pass, Err(e)) => Outcome::Failed(format!("panicked: {}", panic_message(&*e))),
            (Expect::Panic(want), Err(e)) => {
                let msg = panic_message(&*e);
                if msg.contains(want) { Outcome::Ok } else { Outcome::Failed(format!("panic {msg:?} does not contain {want:?}")) }
            }
            (Expect::Panic(_), Ok(())) => Outcome::Failed("expected a panic, but the test passed".into()),
        };
        let label = match (&outcome, &t.expect) {
            (Outcome::Ok, Expect::Panic(_)) => "ok (panicked as expected)",
            (Outcome::Ok, _) => "ok",
            (Outcome::Failed(_), _) => "FAILED",
        };
        println!("test {:<32} ... {label}", t.name);
        results.push((t.name, outcome, elapsed));
    }
    let _ = panic::take_hook();

    let failures: Vec<_> = results.iter().filter_map(|(n, o, _)| match o { Outcome::Failed(m) => Some((n, m)), _ => None }).collect();
    if !failures.is_empty() {
        println!("\nfailures:");
        for (name, msg) in &failures {
            println!("    {name}: {msg}");
        }
    }
    let passed = results.iter().filter(|(_, o, _)| matches!(o, Outcome::Ok)).count();
    let slowest = results.iter().max_by_key(|(_, _, d)| *d).map(|(n, _, _)| *n).unwrap_or("-");
    println!("\ntest result: {}. {passed} passed; {} failed; {} filtered out; slowest: {slowest}",
             if failures.is_empty() { "ok" } else { "FAILED" }, failures.len(), tests.len() - selected.len());
}

fn main() {
    let tests = [
        Test { name: "stats::mean_of_three", f: || assert_eq!(mean(&[1.0, 2.0, 6.0]), Some(3.0)), expect: Expect::Pass },
        Test { name: "stats::mean_empty", f: || assert_eq!(mean(&[]), None), expect: Expect::Pass },
        Test { name: "stats::median_even", f: || assert_eq!(median(&[4.0, 1.0, 3.0, 2.0]), Some(2.5)), expect: Expect::Pass },
        Test { name: "stats::median_wrong", f: || assert_eq!(median(&[5.0, 1.0, 3.0]), Some(5.0), "median should be the middle value"), expect: Expect::Pass },
        Test { name: "stats::ratio_by_zero", f: || { stats::checked_ratio(1, 0); }, expect: Expect::Panic("division by zero") },
        Test { name: "stats::ratio_ok_but_expects_panic", f: || { stats::checked_ratio(6, 3); }, expect: Expect::Panic("zero") },
        Test { name: "text::initials", f: || assert_eq!(textutil::initials("Grace Brewster Hopper"), "GBH"), expect: Expect::Pass },
        Test { name: "text::slow_loop", f: || { let s: u64 = (0..2_000_000u64).map(std::hint::black_box).sum(); assert!(s > 0); }, expect: Expect::Pass },
    ];
    run(&tests, "");
    println!("\n--- only tests matching \"median\":");
    run(&tests, "median");
}
```
- **L4–L26** The code under test, organised in a module. `mean` and `median` are `pub`; `checked_ratio` is `pub(crate)`, usable by the test list in `main` but not by other crates.
- **L28–L32** A second module.
- **L34** A re-export: `mean` and `median` are usable at the crate root.
- **L36–L42** A test is a name, a function pointer (`fn()`, so any non-capturing closure fits) and an expectation, mimicking `#[test]` and `#[should_panic(expected = …)]`.
- **L44** The two possible outcomes.
- **L46–L50** A panic's payload is a `Box<dyn Any + Send>`: usually a `&str` or a `String`, recovered with `downcast_ref`.
- **L52** Replace the panic hook with one that prints nothing, so a failing test doesn't spray messages over the report. `catch_unwind` still catches the panic.
- **L53–L54** Apply the name filter, as `cargo test median` does.
- **L57–L60** Run each test inside `catch_unwind`, timing it with `Instant`. `AssertUnwindSafe` tells the compiler we accept that state touched by a panicking test may be inconsistent (it isn't shared here).
- **L61–L69** Combine the expectation with what happened: four cases, exactly like cargo's rules for `should_panic` with an `expected` message.
- **L70–L76** Print one line per test.
- **L78** Restore the default hook by taking ours out.
- **L80–L90** Print the failure details and the summary, including how many tests the filter excluded and which test was slowest.
- **L94–L106** Eight tests, including two that fail on purpose: one asserts the wrong median, and one expects a panic from code that doesn't panic. The second run applies a filter.

Output:

```text
running 8 tests
test stats::mean_of_three             ... ok
test stats::mean_empty                ... ok
test stats::median_even               ... ok
test stats::median_wrong              ... FAILED
test stats::ratio_by_zero             ... ok (panicked as expected)
test stats::ratio_ok_but_expects_panic ... FAILED
test text::initials                   ... ok
test text::slow_loop                  ... ok

failures:
    stats::median_wrong: panicked: assertion `left == right` failed: median should be the middle value
  left: Some(3.0)
 right: Some(5.0)
    stats::ratio_ok_but_expects_panic: expected a panic, but the test passed

test result: FAILED. 6 passed; 2 failed; 0 filtered out; slowest: text::slow_loop

--- only tests matching "median":
running 2 tests
test stats::median_even               ... ok
test stats::median_wrong              ... FAILED

failures:
    stats::median_wrong: panicked: assertion `left == right` failed: median should be the middle value
  left: Some(3.0)
 right: Some(5.0)

test result: FAILED. 1 passed; 1 failed; 6 filtered out; slowest: stats::median_wrong
```
:::

## Twenty books, one chapter

:::merge
all: Hide details behind modules, let Cargo manage the rest, and test through the interface people will use.
trpl | gives the subject three chapters: modules, tests, and more about Cargo and publishing.
progrust | follows one growing library from a single file to a workspace on crates.io.
inaction | documents a small crate and splits a database into a library and two programs.
rustaceans | goes on where others stop: features, workspaces, conditional compilation, test harnesses, fuzzing and performance tests.
codepro | goes further into workspaces, features and cross-compiling.
zero2prod | Integration tests and logging for a real service *(Chapters 3 and 4)*
effective | Dependencies, visibility, documentation and tests *(Items 21 to 27 and 30)*
differ: *The Rust Book* waits until chapter 11 to test. This course has tested your code since the first exercise.
:::
