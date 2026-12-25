---
title: ★ Error Handling
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 12 h
summary: Rust separates bugs from expected failures. panic! for unrecoverable errors, unwinding and when panicking is right; Result<T, E> and its combinators; the ? operator and how it converts errors with From; designing your own error types with Display, std::error::Error and error sources; Box<dyn Error> and the anyhow/thiserror crates; and error-handling patterns for collections of fallible operations. Project: a configuration-file parser that reports every error with its line number.
tag: Failure is a value, not a surprise. Handle it, pass it on, or stop on purpose.
first: 1,2,3,4
---

Things go wrong: files are missing, input is malformed, networks drop. Rust has no exceptions. It divides failures into two kinds and gives each its own mechanism:

- **Unrecoverable errors** — bugs, broken invariants — **panic**: the current thread stops.
- **Recoverable errors** — a missing file, bad user input — are ordinary **values** of type `Result<T, E>`, which the type system forces you to handle.

Because errors are values with types, you can see from a function's signature whether it can fail and how.

:::start
plain: If you ask someone to fetch a parcel, they come back with the parcel or with a note saying why not. In Rust the function's type tells you beforehand that a note is possible, and the compiler reminds you to read it.
can: decide between a panic and a `Result`
can: pass errors on with `?`
can: design an error type for your own code
words: Result type, panic, unwrap, propagate, question-mark operator, error type, source error, backtrace
:::

## 10.1 panic!: for bugs

```rust panic
fn average(v: &[f64]) -> f64 {
    assert!(!v.is_empty(), "average of an empty slice");   // a precondition
    v.iter().sum::<f64>() / v.len() as f64
}

fn main() {
    println!("{}", average(&[1.0, 2.0, 6.0]));
    let v: Vec<i32> = Vec::new();
    let i = v.len();
    println!("{:?}", v.get(i));           // Option: no panic
    println!("{}", average(&[]));         // panics: thread 'main' panicked at … average of an empty slice
}
```

A panic prints a message (and, with the environment variable `RUST_BACKTRACE=1`, the chain of calls that led to it), then **unwinds** the stack: it runs the destructors of everything alive in the current thread, so files are closed and memory is freed, and then ends the thread. If it was the main thread, the program exits with code 101. A program can instead be configured to **abort** immediately on panic (`panic = "abort"` in `Cargo.toml`), which makes the binary smaller.

Panics come from `panic!`, `unreachable!`, `todo!`, `unimplemented!`, failed `assert!`/`assert_eq!`, `unwrap()`/`expect()` on `None` or `Err`, out-of-bounds indexing, integer overflow in debug builds, and division by zero.

**When to panic:**

- A **bug** has been detected: a broken invariant, an "impossible" state. Continuing would be worse than stopping.
- In **tests**, examples and prototypes, where `unwrap` keeps the code short.
- When you know more than the compiler: `"127.0.0.1".parse::<IpAddr>().expect("hard-coded address is valid")`. Use `expect` with a reason, not a bare `unwrap`.

**When not to panic:** anything caused by the outside world — user input, files, the network, other processes. Those are `Result`s.

:::quiz single
What happens to local variables when a thread panics (with the default unwinding behaviour)?
- [ ] They leak
- [x] Their destructors run as the stack unwinds
- [ ] The operating system frees them later
- [ ] The program continues with them
> Unwinding is why a panic doesn't leave files half-written by an unclosed handle or locks held forever (a poisoned `Mutex` records that its holder panicked: Module 20).
:::

:::quiz multi
Which of these can panic?
- [x] `v[10]` on a 3-element vector
- [x] `x.unwrap()` when `x` is `None`
- [ ] `v.get(10)` on a 3-element vector
- [x] `assert_eq!(a, b)` when `a != b`
> `get` returns `None` instead of panicking.
:::

:::exercise A percentage that can't panic or lie
Write `fn percent(part: u32, total: u32) -> Result<f64, String>` returning `part / total × 100`, or an error: `"total is zero"` if `total` is 0, and `"part exceeds total"` if `part > total`. Errors are returned as values (`Err(String)`), never panics.
```rust starter
fn percent(part: u32, total: u32) -> Result<f64, String> {
    Ok(part as f64 / total as f64 * 100.0)
}
```
```rust solution
fn percent(part: u32, total: u32) -> Result<f64, String> {
    if total == 0 {
        return Err("total is zero".to_string());
    }
    if part > total {
        return Err("part exceeds total".to_string());
    }
    Ok(part as f64 / total as f64 * 100.0)
}
```
```rust tests
fn main() {
    check_eq!(percent(1, 4), Ok(25.0));
    check_eq!(percent(0, 7), Ok(0.0));
    check_eq!(percent(5, 5), Ok(100.0));
    check_eq!(percent(1, 0), Err("total is zero".to_string()));
    check_eq!(percent(6, 5), Err("part exceeds total".to_string()));
    cm::done();
}
```
- **L2–L7** Check the preconditions and report violations as `Err` values that the caller must deal with.
- **L8** The happy path is wrapped in `Ok`. Floating-point division by zero doesn't panic — the starter silently returned infinity (or NaN for 0/0), a wrong answer disguised as a number, which is often worse than a crash.
:::

## 10.2 Result

```rust norun
enum Result<T, E> {
    Ok(T),     // success, carrying the value
    Err(E),    // failure, carrying the error
}
```

`Result` is marked `#[must_use]`: ignoring one produces a compiler warning, so errors can't be silently dropped.

```rust
use std::num::ParseIntError;

fn parse_age(s: &str) -> Result<u8, ParseIntError> {
    s.trim().parse::<u8>()
}

fn main() {
    for input in ["42", " 7 ", "300", "abc"] {
        match parse_age(input) {
            Ok(age) => println!("{input:?}: age {age}"),
            Err(e) => println!("{input:?}: error: {e}"),
        }
    }
    // Combinators, like Option's:
    let r = parse_age("30");
    println!("{:?}", r.clone().map(|a| a as u32 * 12));                    // transform Ok
    println!("{:?}", parse_age("x").map_err(|e| format!("bad age: {e}")));  // transform Err
    println!("{}", parse_age("x").unwrap_or(0));                           // fallback
    println!("{:?}", r.clone().ok());                                      // Result -> Option
    println!("{:?}", r.and_then(|a| parse_age("5").map(|b| a + b)));         // chain a second fallible step
    println!("{}", parse_age("99").is_ok());
}
```

| Method | Does |
|---|---|
| `unwrap()`, `expect(msg)` | the `Ok` value or panic |
| `unwrap_or(v)`, `unwrap_or_else(f)`, `unwrap_or_default()` | the `Ok` value or a fallback |
| `map(f)`, `map_err(f)` | transform the success or the error |
| `and_then(f)`, `or_else(f)` | chain another fallible step / recover |
| `ok()`, `err()` | convert to `Option`, discarding the other side |
| `is_ok()`, `is_err()`, `is_ok_and(p)` | test |
| `?` | return the error early (§10.3) |

:::quiz single
What does `"12x".parse::<i32>().map(|n| n * 2).unwrap_or(-1)` evaluate to?
- [ ] 24
- [ ] 12
- [x] -1
- [ ] It panics
> Parsing fails, `map` passes the error through untouched, and `unwrap_or` supplies the fallback.
:::

:::quiz multi
Which statements are true?
- [x] Ignoring a returned `Result` produces a compiler warning
- [x] `map_err` changes the error type without touching an `Ok` value
- [x] `.ok()` turns `Result<T, E>` into `Option<T>`
- [ ] `Result` is a special language feature, not an ordinary enum
> It's a plain generic enum in the standard library; only `?` and `#[must_use]` treat it specially.
:::

:::exercise Parse a temperature reading
Write `fn parse_temp(s: &str) -> Result<f64, String>` for readings like `"21.5C"` or `"70F"` (converted to Celsius: (F − 32) × 5/9). Errors: `"empty input"` for blank input, `"unknown unit: X"` for any other final character `X`, and `"bad number: …"` (followed by the parser's own message) when the number doesn't parse. Use `map_err` to turn the `ParseFloatError` into the `String`.
```rust starter
fn parse_temp(s: &str) -> Result<f64, String> {
    let s = s.trim();
    let (num, unit) = s.split_at(s.len() - 1);
    let v: f64 = num.parse().unwrap();
    if unit == "F" { Ok((v - 32.0) * 5.0 / 9.0) } else { Ok(v) }
}
```
```rust solution
fn parse_temp(s: &str) -> Result<f64, String> {
    let s = s.trim();
    let Some(unit) = s.chars().last() else {
        return Err("empty input".to_string());
    };
    let num = &s[..s.len() - unit.len_utf8()];
    let v: f64 = num.trim().parse().map_err(|e| format!("bad number: {e}"))?;
    match unit {
        'C' => Ok(v),
        'F' => Ok((v - 32.0) * 5.0 / 9.0),
        other => Err(format!("unknown unit: {other}")),
    }
}
```
```rust tests
fn main() {
    check_eq!(parse_temp("21.5C"), Ok(21.5));
    check_eq!(parse_temp(" 212F "), Ok(100.0));
    check_eq!(parse_temp("-40 F"), Ok(-40.0));
    check_eq!(parse_temp("   "), Err("empty input".to_string()));
    check_eq!(parse_temp("20K"), Err("unknown unit: K".to_string()));
    check_eq!(parse_temp("2o.0C"), Err("bad number: invalid float literal".to_string()));
    check_eq!(parse_temp("15°"), Err("unknown unit: °".to_string()));
    cm::done();
}
```
- **L3–L5** `chars().last()` handles empty input and non-ASCII units safely. The starter's `split_at(s.len() - 1)` underflowed on empty input, and cut a multi-byte `°` in half (a panic).
- **L6** Slice off the unit using its UTF-8 length.
- **L7** `map_err` converts the standard parse error into our `String` error, and `?` returns it early (next section). The starter's `unwrap` panicked on a typo.
- **L8–L12** Unknown units are errors, not silently treated as Celsius.
:::

## 10.3 The ? operator

Writing a `match` for every fallible call is tedious. `?` does it for you: on `Ok(v)` it evaluates to `v`; on `Err(e)` it **returns** `Err(e.into())` from the enclosing function. That `.into()` converts the error to the function's error type via the `From` trait, which is how one function can propagate several kinds of errors.

```rust
use std::fmt;
use std::num::ParseIntError;

fn sum_csv(line: &str) -> Result<i64, ParseIntError> {
    let mut total = 0;
    for field in line.split(',') {
        total += field.trim().parse::<i64>()?;   // early return on the first bad field
    }
    Ok(total)
}

// The same thing without `?`:
fn sum_csv_by_hand(line: &str) -> Result<i64, ParseIntError> {
    let mut total = 0;
    for field in line.split(',') {
        match field.trim().parse::<i64>() {
            Ok(v) => total += v,
            Err(e) => return Err(From::from(e)),
        }
    }
    Ok(total)
}

#[derive(Debug)]
struct AppError(String);
impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, "app error: {}", self.0) }
}
impl From<ParseIntError> for AppError {           // lets `?` convert ParseIntError into AppError
    fn from(e: ParseIntError) -> Self { AppError(e.to_string()) }
}

fn double_sum(line: &str) -> Result<i64, AppError> {
    let s = sum_csv(line)?;                        // ParseIntError -> AppError automatically
    Ok(s * 2)
}

fn main() -> Result<(), AppError> {               // main can return a Result too
    println!("{:?} {:?}", sum_csv("1, 2, 3"), sum_csv_by_hand("4,x"));
    println!("{}", double_sum("10, 20")?);
    if let Err(e) = double_sum("7, eight") {
        println!("{e}");
    }
    Ok(())
}
```

Rules for `?`:

- It works in functions returning `Result` (or `Option`, for `Option` values — but not mixed: convert with `ok_or` / `.ok()`).
- The error is converted with `From::from`, so `?` works whenever `From<YourInnerError> for YourFunctionError` exists.
- When `main` returns `Err`, the program prints the error's `Debug` form and exits with code 1.

:::quiz single
In `fn f() -> Result<u8, MyError> { let n: u8 = "300".parse()?; Ok(n) }`, what's required for this to compile?
- [ ] Nothing: `?` accepts any error
- [x] An implementation of `From<ParseIntError> for MyError`
- [ ] `MyError` must be a `String`
- [ ] The function must return `Option<u8>`
> `?` calls `From::from` on the error; without a matching `From` impl, the compiler reports that it can't convert the error.
:::

:::quiz multi
Which statements about `?` are true?
- [x] On `Err(e)`, it returns from the enclosing function
- [x] On `Ok(v)`, it evaluates to `v`
- [x] It can be used on `Option` values inside a function returning `Option`
- [ ] It can be used in any function, whatever its return type
> In a function returning `()`, `?` doesn't compile: there's no way to return the error.
:::

:::exercise Total a ledger with ?
Write `fn ledger_total(text: &str) -> Result<i64, std::num::ParseIntError>` that sums signed amounts written one per line, like `"+120\n-45\n\n30"`. Blank lines (after trimming) are skipped. Use `?` so that the **first** malformed line's error is returned. (A leading `+` is accepted by `parse::<i64>()`.)
```rust starter
fn ledger_total(text: &str) -> Result<i64, std::num::ParseIntError> {
    let mut total = 0;
    for line in text.lines() {
        if let Ok(v) = line.trim().parse::<i64>() {
            total += v;
        }
    }
    Ok(total)
}
```
```rust solution
fn ledger_total(text: &str) -> Result<i64, std::num::ParseIntError> {
    let mut total = 0;
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        total += line.parse::<i64>()?;
    }
    Ok(total)
}
```
```rust tests
fn main() {
    check_eq!(ledger_total("+120\n-45\n\n30"), Ok(105));
    check_eq!(ledger_total(""), Ok(0));
    check_eq!(ledger_total("  7 \n  \n-7"), Ok(0));
    check!(ledger_total("10\nten\n20").is_err());
    check_eq!(ledger_total("1\n2x").map_err(|e| e.to_string()), Err("invalid digit found in string".to_string()));
    cm::done();
}
```
- **L4–L7** Blank lines are skipped deliberately — that's a rule of the format, not an error.
- **L8** Anything else must parse; `?` returns the error on the first bad line. The starter's `if let Ok` silently **skipped** bad lines, so `"10\nten\n20"` totalled 30 as if nothing were wrong. Swallowing errors is one of the most common ways software goes subtly wrong.
:::

## 10.4 Designing error types

For a library or a larger program, define an error **enum** with one variant per failure mode, carrying the details a caller might need. Implement `Display` (a message for humans) and `std::error::Error` (which makes it interoperable with the rest of the ecosystem), plus `From` conversions so `?` works:

```rust
use std::error::Error;
use std::fmt;
use std::num::ParseIntError;

#[derive(Debug)]
enum ConfigError {
    MissingKey(&'static str),
    BadNumber { key: &'static str, source: ParseIntError },
    OutOfRange { key: &'static str, value: i64, min: i64, max: i64 },
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ConfigError::MissingKey(k) => write!(f, "missing key `{k}`"),
            ConfigError::BadNumber { key, .. } => write!(f, "`{key}` is not a number"),
            ConfigError::OutOfRange { key, value, min, max } =>
                write!(f, "`{key}` = {value} is outside {min}..={max}"),
        }
    }
}

impl Error for ConfigError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {   // the underlying cause, if any
        match self {
            ConfigError::BadNumber { source, .. } => Some(source),
            _ => None,
        }
    }
}

fn get(pairs: &[(&str, &str)], key: &'static str, min: i64, max: i64) -> Result<i64, ConfigError> {
    let raw = pairs.iter().find(|(k, _)| *k == key).map(|(_, v)| *v).ok_or(ConfigError::MissingKey(key))?;
    let value: i64 = raw.parse().map_err(|source| ConfigError::BadNumber { key, source })?;
    if !(min..=max).contains(&value) {
        return Err(ConfigError::OutOfRange { key, value, min, max });
    }
    Ok(value)
}

fn report(e: &dyn Error) {
    print!("error: {e}");
    let mut cause = e.source();
    while let Some(c) = cause {                             // walk the chain of causes
        print!("\n  caused by: {c}");
        cause = c.source();
    }
    println!();
}

fn main() {
    let cfg = [("port", "80800"), ("threads", "four"), ("retries", "3")];
    for key in ["retries", "port", "threads", "timeout"] {
        match get(&cfg, key, 1, 65535) {
            Ok(v) => println!("{key} = {v}"),
            Err(e) => report(&e),
        }
    }
}
```

For applications that just need to report errors, **`Box<dyn Error>`** accepts any error type, and `?` converts into it automatically:

```rust
use std::error::Error;

fn run() -> Result<u32, Box<dyn Error>> {
    let n: u32 = "42".parse()?;                // ParseIntError -> Box<dyn Error>
    let f: f64 = "2.5".parse()?;               // ParseFloatError -> Box<dyn Error>
    if f > 2.0 {
        return Err("too big".into());          // a &str becomes an error too
    }
    Ok(n)
}

fn main() {
    println!("{:?}", run().map_err(|e| e.to_string()));
}
```

In real projects, two crates remove the boilerplate: **`thiserror`** derives `Display`, `Error` and `From` for library error enums, and **`anyhow`** provides a convenient boxed error with context for applications:

```rust norun
#[derive(thiserror::Error, Debug)]
enum ConfigError {
    #[error("missing key `{0}`")]
    MissingKey(&'static str),
    #[error("`{key}` is not a number")]
    BadNumber { key: &'static str, #[source] source: std::num::ParseIntError },
}

fn load() -> anyhow::Result<Config> {
    let text = std::fs::read_to_string("app.toml").context("reading app.toml")?;
    ...
}
```

A common guideline: **libraries** define precise error enums (callers may want to react to specific failures); **applications** use `anyhow`-style boxed errors and add context as errors bubble up.

Here are both crates working together. A `thiserror` enum gives the library-level errors precise variants. Then `anyhow` adds context at the application level, and `{:#}` prints the whole chain of causes:

```rust crates
use anyhow::{Context, Result, bail};
use thiserror::Error;

#[derive(Debug, Error)]
enum ConfigError {
    #[error("missing key `{0}`")]
    MissingKey(&'static str),
    #[error("`{key}` is not a number")]
    BadNumber { key: &'static str, #[source] source: std::num::ParseIntError },
}

fn get_number(text: &str, key: &'static str) -> Result<i64, ConfigError> {
    let line = text
        .lines()
        .find_map(|l| l.strip_prefix(key)?.trim_start().strip_prefix('='))
        .ok_or(ConfigError::MissingKey(key))?;
    line.trim().parse().map_err(|source| ConfigError::BadNumber { key, source })
}

fn load(text: &str) -> Result<(i64, i64)> {
    let threads = get_number(text, "threads").context("reading the [run] section")?;
    let steps = get_number(text, "steps").context("reading the [run] section")?;
    if threads <= 0 {
        bail!("threads must be positive, got {threads}");
    }
    Ok((threads, steps))
}

fn main() {
    for cfg in ["threads = 8\nsteps = 1000", "threads = 8", "threads = 8\nsteps = lots", "threads = 0\nsteps = 5"] {
        match load(cfg) {
            Ok(v) => println!("ok: {v:?}"),
            Err(e) => println!("error: {e:#}"),   // {:#} prints the whole chain of causes
        }
    }
}
```

:::quiz single
What does implementing `Error::source` provide?
- [ ] The file and line where the error was created
- [x] The underlying error that caused this one, so a chain of causes can be reported
- [ ] A backtrace
- [ ] The error's `Display` message
> Each layer adds its own message, and `source()` links to the lower-level cause.
:::

:::quiz multi
Which statements are true?
- [x] `Box<dyn Error>` can hold any type that implements `std::error::Error`
- [x] `?` converts concrete errors into `Box<dyn Error>` automatically
- [x] An error enum lets callers `match` on specific failure modes
- [ ] Error types must be `String`s
> Errors can be any type; implementing `Error` and `Display` makes them play well with others.
:::

:::exercise A bank transfer with a typed error
The tests define `enum BankError { NoSuchAccount(String), Insufficient { needed: u64, available: u64 }, SameAccount }` and `struct Bank { balances: Vec<(String, u64)> }`. Write `fn transfer(bank: &mut Bank, from: &str, to: &str, amount: u64) -> Result<(), BankError>`. Check, in this order: same account → `SameAccount`; unknown `from` or `to` → `NoSuchAccount(name)`; not enough money → `Insufficient`. Only when every check passes, move the money. A failed transfer must leave all balances unchanged.
```rust starter
fn transfer(bank: &mut Bank, from: &str, to: &str, amount: u64) -> Result<(), BankError> {
    for (name, bal) in bank.balances.iter_mut() {
        if name == from {
            *bal -= amount;
        }
        if name == to {
            *bal += amount;
        }
    }
    Ok(())
}
```
```rust solution
fn transfer(bank: &mut Bank, from: &str, to: &str, amount: u64) -> Result<(), BankError> {
    if from == to {
        return Err(BankError::SameAccount);
    }
    let find = |name: &str| bank.balances.iter().position(|(n, _)| n == name);
    let i = find(from).ok_or_else(|| BankError::NoSuchAccount(from.to_string()))?;
    let j = find(to).ok_or_else(|| BankError::NoSuchAccount(to.to_string()))?;
    let available = bank.balances[i].1;
    if available < amount {
        return Err(BankError::Insufficient { needed: amount, available });
    }
    bank.balances[i].1 -= amount;
    bank.balances[j].1 += amount;
    Ok(())
}
```
```rust tests
#[derive(Debug, PartialEq)]
enum BankError { NoSuchAccount(String), Insufficient { needed: u64, available: u64 }, SameAccount }
struct Bank { balances: Vec<(String, u64)> }

fn main() {
    let mut b = Bank { balances: vec![("ann".into(), 100), ("bob".into(), 20)] };
    check_eq!(transfer(&mut b, "ann", "bob", 30), Ok(()));
    check_eq!(b.balances, vec![("ann".to_string(), 70), ("bob".to_string(), 50)]);
    check_eq!(transfer(&mut b, "bob", "ann", 51), Err(BankError::Insufficient { needed: 51, available: 50 }));
    check_eq!(transfer(&mut b, "ann", "zed", 1), Err(BankError::NoSuchAccount("zed".into())));
    check_eq!(transfer(&mut b, "ann", "ann", 1), Err(BankError::SameAccount));
    check_eq!(b.balances, vec![("ann".to_string(), 70), ("bob".to_string(), 50)]);
    cm::done();
}
```
- **L2–L4** The cheapest check first.
- **L5–L7** A small closure finds an account's index (closures are Module 14). `ok_or_else` turns a missing account into the right error, and `?` returns it.
- **L8–L11** Check the funds **before** changing anything.
- **L12–L14** All checks passed: now mutate. The starter mutated while searching, so a transfer to a non-existent account still debited the sender, and an overdraft **panicked** on `u64` underflow instead of returning `Insufficient`. "Validate everything, then commit" is the general rule for operations that must be all-or-nothing.
:::

## 10.5 Errors in collections and pipelines

When you process many items and each can fail, decide what a failure means:

```rust
fn main() {
    let inputs = ["1", "2", "x", "4", "y"];

    // 1. All or nothing: collect into Result<Vec<_>, _> stops at the first error.
    let all: Result<Vec<i32>, _> = inputs.iter().map(|s| s.parse::<i32>()).collect();
    println!("{:?}", all.map_err(|e| e.to_string()));

    // 2. Keep the good ones, ignore failures.
    let good: Vec<i32> = inputs.iter().filter_map(|s| s.parse().ok()).collect();
    println!("{good:?}");

    // 3. Separate successes from failures, keeping both.
    let (oks, errs): (Vec<_>, Vec<_>) = inputs.iter().map(|s| s.parse::<i32>().map_err(|_| *s)).partition(|r| r.is_ok());
    let oks: Vec<i32> = oks.into_iter().map(Result::unwrap).collect();
    let errs: Vec<&str> = errs.into_iter().map(|r| r.unwrap_err()).collect();
    println!("ok {oks:?}, failed {errs:?}");

    // 4. Sum with early exit: Iterator::sum works on Results too.
    let total: Result<i32, _> = ["10", "20", "30"].iter().map(|s| s.parse::<i32>()).sum();
    println!("{total:?}");
}
```

Validating early and converting raw input into well-typed values at the edges of your program ("parse, don't validate") means the core logic deals only with data that's already known to be good.

:::quiz single
What does collecting an iterator of `Result<T, E>` into `Result<Vec<T>, E>` do?
- [ ] Keeps only the `Ok` values
- [x] Returns `Ok(vec)` if every item succeeded, otherwise the first `Err`, stopping there
- [ ] Panics on the first error
- [ ] Returns a `Vec` of `Result`s
> `collect` is generic over the result type, and `Result<Vec<T>, E>` implements the all-or-nothing behaviour.
:::

:::quiz multi
Which expressions keep only the successfully parsed numbers from `xs: &[&str]`?
- [x] `xs.iter().filter_map(|s| s.parse::<i32>().ok()).collect::<Vec<_>>()`
- [x] `xs.iter().flat_map(|s| s.parse::<i32>()).collect::<Vec<_>>()`
- [ ] `xs.iter().map(|s| s.parse::<i32>()).collect::<Result<Vec<_>, _>>()`
- [ ] `xs.iter().map(|s| s.parse::<i32>().unwrap()).collect::<Vec<_>>()`
> `Result` is iterable (0 or 1 items), which is why `flat_map` works. The `unwrap` version panics on the first failure.
:::

:::exercise Report every bad line
Write `fn parse_scores(lines: &[&str]) -> Result<Vec<u32>, Vec<String>>` that parses each line as a score from 0 to 100. If **every** line is valid, return `Ok` with all scores; otherwise return `Err` with one message per bad line, in order, formatted `"line N: …"` (lines numbered from 1): `"line 2: not a number"` or `"line 4: 250 is out of range"`. Unlike `?`, this must keep going after the first error so the user can fix everything at once.
```rust starter
fn parse_scores(lines: &[&str]) -> Result<Vec<u32>, Vec<String>> {
    let mut scores = Vec::new();
    for (i, l) in lines.iter().enumerate() {
        match l.trim().parse::<u32>() {
            Ok(v) => scores.push(v),
            Err(_) => return Err(vec![format!("line {i}: not a number")]),
        }
    }
    Ok(scores)
}
```
```rust solution
fn parse_scores(lines: &[&str]) -> Result<Vec<u32>, Vec<String>> {
    let mut scores = Vec::new();
    let mut errors = Vec::new();
    for (i, l) in lines.iter().enumerate() {
        let n = i + 1;
        match l.trim().parse::<u32>() {
            Ok(v) if v <= 100 => scores.push(v),
            Ok(v) => errors.push(format!("line {n}: {v} is out of range")),
            Err(_) => errors.push(format!("line {n}: not a number")),
        }
    }
    if errors.is_empty() { Ok(scores) } else { Err(errors) }
}
```
```rust tests
fn main() {
    check_eq!(parse_scores(&["90", " 75 ", "100"]), Ok(vec![90, 75, 100]));
    check_eq!(parse_scores(&["90", "abc", "75", "250", "-1"]),
              Err(vec!["line 2: not a number".to_string(), "line 4: 250 is out of range".to_string(), "line 5: not a number".to_string()]));
    check_eq!(parse_scores(&[]), Ok(vec![]));
    cm::done();
}
```
- **L3** Collect errors instead of returning at the first.
- **L5** Humans number lines from 1; `enumerate` counts from 0. The starter reported "line 1" for the second line.
- **L6–L10** A guard separates valid scores from out-of-range numbers; the starter accepted 250. Parse failures (including negative numbers, which aren't valid `u32`s) become messages.
- **L12** Succeed only if nothing went wrong. The starter stopped at the first error, so the user would have to fix the file one mistake at a time.
:::

## 10.6 Which error type? Enumerated or opaque

When your function can fail in several ways, you have two honest designs.

**An enum with one variant per cause.** The caller can react differently to each. Choose it for a **library**, or whenever somebody will write `match` on it.

**An opaque error**, `Box<dyn std::error::Error>` (or `anyhow::Error`). It can be shown and logged, but you can't easily tell the causes apart. Choose it for an **application**, where most errors end up as a message on the screen anyway.

The two meet in the middle: an opaque error can be opened again with `downcast_ref`, if you know what you're looking for.

```rust
use std::error::Error;
use std::fmt;

#[derive(Debug, PartialEq)]
enum ConfigError { Missing(&'static str), BadPort(String) }

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ConfigError::Missing(key) => write!(f, "missing setting `{key}`"),
            ConfigError::BadPort(text) => write!(f, "`{text}` is not a port number"),
        }
    }
}

impl Error for ConfigError {}

fn port(cfg: &str) -> Result<u16, ConfigError> {                  // library style
    let text = cfg.lines().find_map(|l| l.strip_prefix("port=")).ok_or(ConfigError::Missing("port"))?;
    text.parse().map_err(|_| ConfigError::BadPort(text.to_string()))
}

fn start(cfg: &str) -> Result<String, Box<dyn Error>> {            // application style
    let p = port(cfg)?;
    Ok(format!("listening on {p}"))
}

fn main() {
    for cfg in ["port=80", "host=x", "port=many"] {
        match start(cfg) {
            Ok(msg) => println!("{msg}"),
            Err(e) => match e.downcast_ref::<ConfigError>() {
                Some(ConfigError::Missing(k)) => println!("using the default for {k}"),
                _ => println!("error: {e}"),
            },
        }
    }
}
```

**Three habits of good error messages:**

- Say what the program was *trying to do*, not only what went wrong: "reading settings.toml: file not found".
- Write them in lower case without a final full stop, because they're often joined together.
- Don't print *and* return an error. The place that decides also reports, once.

:::quiz multi
Which situations call for a panic rather than a `Result`?
- [x] An index that your own algorithm guarantees to be valid isn't
- [ ] The user typed letters instead of a number
- [ ] A file doesn't exist
- [x] An internal table that must never be empty is empty
> Panics are for bugs. Users and disks fail in normal operation, and the caller should decide what to do then.
:::

:::exercise Collect all the causes
An error can carry its cause (`source()`), and that cause another one. Write `fn chain(e: &dyn Error) -> String` that joins the messages from the outermost to the innermost with `": "`. It must work for a chain of any length.
```rust starter
use std::error::Error;

fn chain(e: &dyn Error) -> String {
    match e.source() {
        Some(inner) => format!("{e}: {inner}"),
        None => e.to_string(),
    }
}
```
```rust solution
use std::error::Error;

fn chain(e: &dyn Error) -> String {
    let mut text = e.to_string();
    let mut next = e.source();
    while let Some(inner) = next {
        text.push_str(": ");
        text.push_str(&inner.to_string());
        next = inner.source();
    }
    text
}
```
```rust tests
#[derive(Debug)]
struct Layer(&'static str, Option<Box<Layer>>);
impl std::fmt::Display for Layer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str(self.0) }
}
impl std::error::Error for Layer {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        self.1.as_ref().map(|b| &**b as &(dyn std::error::Error + 'static))
    }
}
fn main() {
    let e = Layer("loading user 7", Some(Box::new(Layer("reading cache", Some(Box::new(Layer("disk full", None)))))));
    check_eq!(chain(&e), "loading user 7: reading cache: disk full");
    check_eq!(chain(&Layer("alone", None)), "alone");
    cm::done();
}
```
- **L4** Start with the outermost message.
- **L5–L6** `source()` is a linked list of causes. `while let` follows it to the end; the starter stopped after one step.
- **L9** Move to the next cause.
:::

## This module on one page

- Bugs panic. Expected failures return `Result`.
- `?` returns early with the error and converts it with `From`.
- `expect("why this can't fail")` is better than `unwrap()`.
- Libraries define error enums. Applications often use `Box<dyn Error>` or `anyhow`.
- `main` may return a `Result`, and then an error sets the exit code.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `unwrap()` on user input or files | `?`, or a `match` with a message |
| `Result<T, String>` in a library | an enum that implements `Error` |
| `let _ = write(…)` to silence a warning | handle it, or say in a comment why it may be ignored |

## Module project: a configuration parser with precise errors

**Goal.** Parse an INI-style configuration (sections in `[brackets]`, `key = value` lines, `#` comments) into a validated `Settings` struct. Every problem is reported with its **line number**, using an error enum with `Display`, `Error` and `source()`. Syntax errors are collected so that **all** of them are reported at once; semantic validation (types, ranges, required keys) happens afterwards on the parsed table and also reports each problem. The program parses one good and one bad file.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::HashMap;
use std::error::Error;
use std::fmt;

#[derive(Debug)]
enum ConfigError {
    Syntax { line: usize, msg: String },
    Duplicate { line: usize, key: String },
    Missing { key: String },
    BadValue { line: usize, key: String, source: Box<dyn Error> },
    Range { line: usize, key: String, value: i64, min: i64, max: i64 },
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ConfigError::Syntax { line, msg } => write!(f, "line {line}: syntax error: {msg}"),
            ConfigError::Duplicate { line, key } => write!(f, "line {line}: `{key}` is set twice"),
            ConfigError::Missing { key } => write!(f, "required key `{key}` is missing"),
            ConfigError::BadValue { line, key, .. } => write!(f, "line {line}: invalid value for `{key}`"),
            ConfigError::Range { line, key, value, min, max } =>
                write!(f, "line {line}: `{key}` = {value} is outside {min}..={max}"),
        }
    }
}

impl Error for ConfigError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            ConfigError::BadValue { source, .. } => Some(source.as_ref()),
            _ => None,
        }
    }
}

type Table = HashMap<String, (usize, String)>;

fn parse_table(text: &str) -> Result<Table, Vec<ConfigError>> {
    let mut table = Table::new();
    let mut errors = Vec::new();
    let mut section = String::new();
    for (i, raw) in text.lines().enumerate() {
        let line = i + 1;
        let content = raw.split('#').next().unwrap_or("").trim();
        if content.is_empty() {
            continue;
        }
        if let Some(rest) = content.strip_prefix('[') {
            match rest.strip_suffix(']') {
                Some(name) if !name.trim().is_empty() => section = name.trim().to_string(),
                _ => errors.push(ConfigError::Syntax { line, msg: format!("bad section header `{content}`") }),
            }
            continue;
        }
        let Some((k, v)) = content.split_once('=') else {
            errors.push(ConfigError::Syntax { line, msg: format!("expected `key = value`, found `{content}`") });
            continue;
        };
        let key = if section.is_empty() { k.trim().to_string() } else { format!("{section}.{}", k.trim()) };
        if table.contains_key(&key) {
            errors.push(ConfigError::Duplicate { line, key });
            continue;
        }
        table.insert(key, (line, v.trim().to_string()));
    }
    if errors.is_empty() { Ok(table) } else { Err(errors) }
}

#[derive(Debug)]
struct Settings {
    name: String,
    port: u16,
    workers: u8,
    debug: bool,
}

fn int(t: &Table, key: &str, min: i64, max: i64, errs: &mut Vec<ConfigError>) -> Option<i64> {
    let Some((line, raw)) = t.get(key) else {
        errs.push(ConfigError::Missing { key: key.into() });
        return None;
    };
    match raw.parse::<i64>() {
        Err(e) => {
            errs.push(ConfigError::BadValue { line: *line, key: key.into(), source: Box::new(e) });
            None
        }
        Ok(v) if !(min..=max).contains(&v) => {
            errs.push(ConfigError::Range { line: *line, key: key.into(), value: v, min, max });
            None
        }
        Ok(v) => Some(v),
    }
}

fn load(text: &str) -> Result<Settings, Vec<ConfigError>> {
    let t = parse_table(text)?;
    let mut errs = Vec::new();
    let name = match t.get("server.name") {
        Some((_, v)) => v.clone(),
        None => { errs.push(ConfigError::Missing { key: "server.name".into() }); String::new() }
    };
    let port = int(&t, "server.port", 1, 65535, &mut errs);
    let workers = int(&t, "pool.workers", 1, 64, &mut errs);
    let debug = match t.get("debug").map(|(l, v)| (*l, v.as_str())) {
        None | Some((_, "false")) => false,
        Some((_, "true")) => true,
        Some((line, other)) => {
            let source: Box<dyn Error> = format!("expected true or false, found `{other}`").into();
            errs.push(ConfigError::BadValue { line, key: "debug".into(), source });
            false
        }
    };
    if !errs.is_empty() {
        return Err(errs);
    }
    Ok(Settings { name, port: port.unwrap() as u16, workers: workers.unwrap() as u8, debug })
}

fn report(title: &str, text: &str) {
    println!("== {title}");
    match load(text) {
        Ok(s) => println!("loaded: {} on port {}, {} workers, debug {}", s.name, s.port, s.workers, s.debug),
        Err(errors) => {
            for e in &errors {
                print!("  {e}");
                if let Some(cause) = e.source() {
                    print!(" ({cause})");
                }
                println!();
            }
            println!("  {} problem(s) found", errors.len());
        }
    }
}

fn main() {
    let good = "debug = true\n[server]\nname = demo   # a comment\nport = 8080\n\n[pool]\nworkers = 4\n";
    let bad_syntax = "[server\nname = x\nport 8080\nname = y\n";
    let bad_values = "debug = yes\n[server]\nport = 99999\n[pool]\nworkers = four\n";
    report("good.ini", good);
    report("bad_syntax.ini", bad_syntax);
    report("bad_values.ini", bad_values);
}
```
- **L5–L12** One variant per failure mode, each with the line number and details. `BadValue` keeps the underlying error as its `source`, boxed so it can be any error type.
- **L14–L25** `Display` turns each variant into a precise message.
- **L27–L34** `source()` exposes the boxed cause; `as_ref()` turns `&Box<dyn Error>` into `&dyn Error`.
- **L36** A type alias: each key maps to the line it came from and its raw text.
- **L38–L67** Pass 1, syntax. Comments are cut at `#`; section headers set a prefix; `key = value` lines are stored as `section.key`. Every problem is **pushed** to `errors` and the loop `continue`s, so all syntax errors are found in one run. `let … else` keeps the happy path flat.
- **L69–L75** The validated result type: real `u16`, `u8` and `bool` fields instead of strings.
- **L77–L93** A helper that fetches an integer key and checks its range, recording any problem and returning `None` so the caller can carry on.
- **L95–L96** Pass 2 only runs if pass 1 succeeded; `?` returns the syntax errors as they are, since both passes use `Vec<ConfigError>` as their error type.
- **L97–L112** Each setting is validated independently, so all semantic problems are reported together. A string error is boxed with `.into()` to serve as a `source`.
- **L113–L116** If anything failed, report it all; otherwise every `unwrap()` is guaranteed to succeed (each `None` came with a pushed error) — panicking here would mean a bug in this function.
- **L119–L134** The reporter prints each error and its cause.
- **L136–L143** Three inputs: one valid, one with syntax errors, one with bad values.

Output:

```text
== good.ini
loaded: demo on port 8080, 4 workers, debug true
== bad_syntax.ini
  line 1: syntax error: bad section header `[server`
  line 3: syntax error: expected `key = value`, found `port 8080`
  line 4: `name` is set twice
  3 problem(s) found
== bad_values.ini
  required key `server.name` is missing
  line 3: `server.port` = 99999 is outside 1..=65535
  line 5: invalid value for `pool.workers` (invalid digit found in string)
  line 1: invalid value for `debug` (expected true or false, found `yes`)
  4 problem(s) found
```
:::

## Five books, one chapter

:::merge
all: Put failure in the return type, pass it on with `?`, and keep panics for bugs.
trpl | compares panic and `Result`, and ends with guidelines for choosing.
progrust | covers printing, combining, ignoring and defining errors, and what happens during a panic.
inaction | shows the older style with a global error variable first, then why `Result` is better, and later wraps several error types into one.
rustaceans | is short and sharp: enumerated or opaque errors, and what each promises to the caller (section 10.6 here).
differ: The books from 2021 write conversions by hand or box everything. In today's code, `thiserror` for libraries and `anyhow` for applications are the usual tools, and both do what you see here.
:::

**Further reading on this topic**

:::books
effective | Items 3, 4 and 18 | Idiomatic error types, and when not to panic
zero2prod | Chapter 8 | Errors in a real web service: for operators and for users
:::
