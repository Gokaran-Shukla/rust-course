---
title: How Rust Works: From Source Code to a Safe, Fast Program
part: Part I · Foundations
focus: ★☆☆ Beginner
time: 8 h
summary: What Rust is and why it exists; how rustc turns source into machine code (parsing, type and borrow checking, LLVM); Cargo, crates and the edition system; the anatomy of a Rust program; printing and formatting with println! and format!; comments and doc comments; and reading compiler errors, the most useful skill for a new Rust programmer. Project: a formatted receipt printer.
tag: Meet Rust: what the compiler does for you, and why its error messages are your best teacher.
first: 1,2,3,5,6
---

Rust is a systems programming language: like C and C++ it compiles to native machine code, has no garbage collector, and gives you control over memory layout. Unlike C and C++, it **proves at compile time** that your program has no dangling pointers, no data races and no use of freed memory. It does this with a set of rules about **ownership** and **borrowing** that the compiler checks. This module shows the machinery; the rules themselves are the heart of Part II.

:::start
plain: Rust is like a careful editor who reads your text before it's printed. It refuses to print a page with a dangerous mistake, but it tells you exactly which line is wrong, and usually how to fix it.
can: compile and run a Rust program
can: explain what the compiler checks and what only shows up at run time
can: read a compiler error from top to bottom and act on it
words: compiler, crate, Cargo, macro, borrow checker, undefined behaviour, panic, release build
:::

## 1.1 Why Rust exists

For fifty years, the languages that give full control over memory (C, C++) have also made it easy to corrupt memory by accident. Microsoft and Google have each reported that about **70% of their serious security bugs** are memory-safety bugs: use-after-free, buffer overflows, data races. Languages that prevent these bugs (Java, Python, Go) usually do it with a **garbage collector** and a runtime, which costs memory, adds pauses and makes them unsuitable for kernels, browsers, embedded devices and game engines.

Rust's answer is to move the safety checks **into the compiler**:

:::figure Where each language pays for memory safety. Rust does the checking once, at compile time, so the program that runs is as lean as C
<svg class="dg" viewBox="0 0 680 220" width="680" role="img">
<g class="mono sm">
<text x="20" y="24" class="b">language</text><text x="160" y="24" class="b">who frees memory?</text><text x="380" y="24" class="b">safety checked…</text><text x="560" y="24" class="b">runtime cost</text>
<rect class="boxr" x="14" y="36" width="650" height="34" rx="4"/>
<text x="20" y="58">C / C++</text><text x="160" y="58">the programmer</text><text x="380" y="58">not at all (UB)</text><text x="560" y="58">none</text>
<rect class="boxa" x="14" y="76" width="650" height="34" rx="4"/>
<text x="20" y="98">Java / Go</text><text x="160" y="98">garbage collector</text><text x="380" y="98">at run time</text><text x="560" y="98">GC pauses, RAM</text>
<rect class="boxa" x="14" y="116" width="650" height="34" rx="4"/>
<text x="20" y="138">Python</text><text x="160" y="138">reference counts + GC</text><text x="380" y="138">at run time</text><text x="560" y="138">10–100× slower</text>
<rect class="boxg" x="14" y="156" width="650" height="34" rx="4"/>
<text x="20" y="178">Rust</text><text x="160" y="178">the compiler (ownership)</text><text x="380" y="178">at compile time</text><text x="560" y="178">none</text>
</g>
<text x="20" y="212" class="sm t-mut">Rust also has an opt-out, unsafe, for the few places where the compiler can't prove safety (Module 22).</text>
</svg>
:::

What you get:

- **Memory safety without a garbage collector.** Every value has exactly one owner; when the owner goes out of scope, the value is freed (dropped) automatically, exactly once.
- **Fearless concurrency.** The same rules make data races a *compile* error.
- **Zero-cost abstractions.** Iterators, generics and closures compile to the same machine code as hand-written loops.
- **Excellent tooling.** One tool, Cargo, builds, tests, documents, formats and publishes.

The price: a stricter compiler. Early on you will "fight the borrow checker". This course is designed to turn that fight into understanding: every rule is explained by what would go wrong in memory without it.

:::quiz single
How does Rust achieve memory safety without a garbage collector?
- [ ] It counts references to every value at run time
- [x] The compiler checks ownership and borrowing rules, and inserts the code that frees memory at the point where the owner goes out of scope
- [ ] It never frees memory
- [ ] It runs the program in a virtual machine
> Freeing is decided statically. `Rc` (Module 15) adds run-time reference counting, but only where you ask for it.
:::

:::quiz multi
Which bugs does safe Rust rule out at compile time?
- [x] Use after free
- [x] Data races between threads
- [x] Dangling references
- [ ] Logic errors, such as computing the wrong total
> Rust prevents memory-safety bugs and data races, not mistakes in your logic; that's what tests are for (Module 16).
:::

:::exercise Your first function
Rust exercises in this course look like this: you write one or more functions in the editor, press **▶ Run tests**, and a test program calls them and reports each check. Write `fn greeting(name: &str) -> String` that returns `"Hello, NAME!"`, using the `format!` macro (which works like `println!` but returns the text as a `String` instead of printing it).
```rust starter
fn greeting(name: &str) -> String {
    format!("Hello, world!")
}
```
```rust solution
fn greeting(name: &str) -> String {
    format!("Hello, {name}!")
}
```
```rust tests
fn main() {
    check_eq!(greeting("Ferris"), "Hello, Ferris!");
    check_eq!(greeting("Ada"), "Hello, Ada!");
    check_eq!(greeting(""), "Hello, !");
    cm::done();
}
```
- **L1** `name: &str` borrows a piece of text (a *string slice*, Module 7); `-> String` returns a new, owned string.
- **L2** `{name}` inside the format string is replaced by the variable `name`. There's no semicolon: the last expression of a function body is its return value. The starter ignored `name`, so only the fixed text came back.
:::

## 1.2 From source to machine code: rustc

`rustc` is the Rust compiler. It works in stages, and knowing them helps you read its error messages: a syntax error stops at parsing; a type error or a borrow error comes from the analysis passes; once those pass, LLVM (the same back end as Clang) generates optimised machine code.

:::flow The rustc pipeline. Most of the work that makes Rust safe happens in the middle: type checking and borrow checking on the MIR
main.rs -> [lexer + parser] -> AST -> [macro expansion, name resolution] -> HIR
HIR -> [type check, trait solving] -> MIR -> [borrow check] -> [optimise] -> LLVM IR -> [LLVM] -> machine code -> [linker] -> executable
:::

- **AST**, the abstract syntax tree: the program as a tree, straight from the parser.
- **HIR**, the high-level IR: the AST after macros are expanded and every name is resolved.
- **MIR**, the mid-level IR: a simplified control-flow graph. The **borrow checker** runs here, tracking where every value is created, moved, borrowed and dropped.
- **LLVM IR**: handed to LLVM, which optimises and emits machine code for your CPU.

Rust is **ahead-of-time compiled**: the result is a standalone executable with no interpreter or virtual machine. A "hello world" binary needs nothing installed on the target machine except the operating system's C library.

```text
$ rustc main.rs            # compile one file directly (rarely used for real projects)
$ ./main
Hello, world!

$ rustc -O main.rs         # with optimisations (what `cargo build --release` does)
$ rustc --emit=asm main.rs # look at the generated assembly
```

:::note Debug vs release builds
Debug builds (the default) compile fast, include debug information and **check integer overflow** at run time, panicking if it happens. Release builds (`cargo build --release`, or `-O`) optimise heavily and wrap on overflow instead. All examples in this course run as debug builds, so overflow bugs are caught.
:::

:::quiz single
In which stage does the borrow checker run?
- [ ] The lexer
- [ ] LLVM
- [x] On the MIR, after type checking
- [ ] The linker
> MIR is a control-flow graph, which makes it possible to reason about where values are used along every path.
:::

:::quiz multi
Which statements about Rust compilation are true?
- [x] The output is a native executable that needs no Rust runtime installed
- [x] Rust uses LLVM to generate optimised machine code
- [ ] Rust code is interpreted line by line
- [x] Debug builds check integer overflow; release builds wrap by default
> Rust's "runtime" is tiny: a little setup code before `main` and the panic machinery.
:::

:::exercise Debug and release: what overflows?
`u8` holds 0 to 255. In debug builds, `a + b` panics if the result doesn't fit. Write `fn safe_add(a: u8, b: u8) -> Option<u8>` that returns `Some(sum)` when the sum fits and `None` when it would overflow, without ever panicking. Use the method `a.checked_add(b)`, which does exactly this.
```rust starter
fn safe_add(a: u8, b: u8) -> Option<u8> {
    Some(a + b)
}
```
```rust solution
fn safe_add(a: u8, b: u8) -> Option<u8> {
    a.checked_add(b)
}
```
```rust tests
fn main() {
    check_eq!(safe_add(2, 3), Some(5));
    check_eq!(safe_add(200, 55), Some(255));
    check_eq!(safe_add(200, 56), None);
    check_eq!(safe_add(255, 255), None);
    cm::done();
}
```
- **L1** `Option<u8>` is either `Some(value)` or `None`; Rust has no null, and uses `Option` to say "there may be no answer" (Module 9).
- **L2** `checked_add` performs the addition and reports overflow as `None`. The starter's plain `a + b` panicked with "attempt to add with overflow" for 200 + 56 in a debug build: the harness caught the panic and marked the check failed.
:::

## 1.3 Cargo, crates and editions

Real Rust projects are managed by **Cargo**, which is both the build tool and the package manager.

```bash
$ cargo new receipt          # create a project
     Created binary (application) `receipt` package
$ cd receipt
$ cargo run                  # build (if needed) and run
   Compiling receipt v0.1.0 (/home/you/receipt)
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.42s
     Running `target/debug/receipt`
Hello, world!
```

:::flow What cargo new creates, and what cargo build produces
Cargo.toml -> [cargo build] -> target/debug/receipt
src/main.rs -> [cargo build] -> target/debug/receipt
Cargo.lock -> [records exact dependency versions] -> reproducible builds
:::

```toml
[package]
name = "receipt"
version = "0.1.0"
edition = "2024"          # which edition of the language this crate uses

[dependencies]
rand = "0.9"              # dependencies come from crates.io, by semantic version
```

- A **crate** is the unit of compilation: a binary (an executable, with a `main` function in `src/main.rs`) or a library (`src/lib.rs`).
- A **package** is one `Cargo.toml` with one or more crates.
- **crates.io** is the public registry of over 150 000 library crates; `cargo add rand` adds one.
- **Editions** (2015, 2018, 2021, 2024) let the language evolve without breaking old code: each crate declares its edition, and crates of different editions link together freely. This course uses **edition 2024**.

| Command | Does |
|---|---|
| `cargo new name` / `cargo init` | create a project |
| `cargo build` / `cargo build --release` | compile (debug / optimised) |
| `cargo run` | build and run |
| `cargo check` | type- and borrow-check only, without generating code — the fastest feedback loop |
| `cargo test` | build and run the tests (Module 16) |
| `cargo fmt` / `cargo clippy` | format the code / run the linter (hundreds of extra checks) |
| `cargo doc --open` | build HTML documentation for your crate and its dependencies |

:::quiz single
Which command gives the fastest feedback while you're fixing compile errors?
- [ ] `cargo build --release`
- [x] `cargo check`
- [ ] `cargo doc`
- [ ] `cargo run`
> `cargo check` stops before code generation, which is the slowest part of compilation.
:::

:::quiz multi
Which statements about Cargo and crates are true?
- [x] A binary crate's entry point is `main` in `src/main.rs`
- [x] `Cargo.lock` records the exact versions of all dependencies used
- [x] Crates written in different editions can be used together
- [ ] Each edition requires a different compiler
> One compiler supports every edition; the edition only changes a few rules for the crate that declares it.
:::

:::exercise Semantic versions
Cargo picks dependency versions by **semantic versioning**: `"0.9"` in `Cargo.toml` means "any version compatible with 0.9", i.e. `>= 0.9.0, < 0.10.0`; `"1.4"` means `>= 1.4.0, < 2.0.0` (for 1.x and above, only the major number must match). Write `fn compatible(req: (u32, u32), v: (u32, u32, u32)) -> bool`: `req` is `(major, minor)` from `Cargo.toml` and `v` is a published `(major, minor, patch)`. Access tuple fields with `.0`, `.1`, `.2`.
```rust starter
fn compatible(req: (u32, u32), v: (u32, u32, u32)) -> bool {
    req.0 == v.0
}
```
```rust solution
fn compatible(req: (u32, u32), v: (u32, u32, u32)) -> bool {
    if req.0 == 0 {
        v.0 == 0 && v.1 == req.1
    } else {
        v.0 == req.0 && v.1 >= req.1
    }
}
```
```rust tests
fn main() {
    check!(compatible((1, 4), (1, 4, 0)));
    check!(compatible((1, 4), (1, 9, 3)));
    check!(!compatible((1, 4), (1, 3, 9)));
    check!(!compatible((1, 4), (2, 0, 0)));
    check!(compatible((0, 9), (0, 9, 7)));
    check!(!compatible((0, 9), (0, 10, 0)));
    check!(!compatible((0, 9), (0, 8, 5)));
    cm::done();
}
```
- **L2–L3** Below 1.0, the **minor** number signals breaking changes, so it must match exactly. The starter only compared the major number, so it accepted `0.10.0` for `"0.9"` and `1.3.9` for `"1.4"`.
- **L4–L5** From 1.0 on, the major number must match and the version must be at least the requested minor. The patch number never matters for compatibility. `if … else` is an expression in Rust: its value is the function's result.
:::

## 1.4 Anatomy of a Rust program

```rust
// A line comment. Ignored by the compiler.

/// A doc comment: documents the item below it (rendered by `cargo doc`).
const TAX_RATE: f64 = 0.08;          // a compile-time constant (type required)

fn total_with_tax(subtotal: f64) -> f64 {
    subtotal * (1.0 + TAX_RATE)      // no semicolon: this is the return value
}

fn main() {
    let price = 19.99;               // an immutable variable; its type (f64) is inferred
    let mut quantity = 2;            // `mut` makes it mutable
    quantity += 1;
    let subtotal = price * quantity as f64;  // `as` converts between number types
    println!("{quantity} × {price} = {subtotal:.2}");
    println!("with tax: {:.2}", total_with_tax(subtotal));
}
```

The pieces:

- **`fn main()`** is where execution starts. Functions are declared with `fn`, parameters need types, and `-> T` gives the return type.
- **`let`** introduces a variable. Variables are **immutable by default**; add `mut` to change them. The compiler infers most types.
- **Statements end with `;`**. A block's last expression *without* `;` is the value of the block — that's how functions return.
- **`println!`** ends with `!`: it is a **macro**, code that generates code at compile time. That's how it checks its format string against its arguments while compiling.
- Names: `snake_case` for functions and variables, `CamelCase` for types, `SCREAMING_SNAKE_CASE` for constants. The compiler warns if you don't follow them.

:::mem What main's stack frame holds as it runs (all values here are plain numbers, stored directly in the frame)
```rust
fn main() {
    let price = 19.99;
    let mut quantity = 2;
    quantity += 1;
    let subtotal = price * quantity as f64;
}
```
@ 2 | price is created in main's stack frame
stack main
  price : f64 = 19.99 *
@ 3 | quantity is mutable
stack main
  price : f64 = 19.99
  quantity : i32 = 2 *
@ 4 | += changes it in place; allowed only because of mut
stack main
  price : f64 = 19.99
  quantity : i32 = 3 *
@ 5 | quantity as f64 converts 3 to 3.0, then multiplies
stack main
  price : f64 = 19.99
  quantity : i32 = 3
  subtotal : f64 = 59.97 *
:::

Forgetting `mut` is the first compiler error most people meet:

```rust error E0384
fn main() {
    let count = 0;
    count += 1;
    println!("{count}");
}
```

:::quiz single
What does a function return if its body is `{ let y = x * 2; y + 1 }`?
- [ ] Nothing: there's no `return` keyword
- [x] The value of `y + 1`, because the final expression has no semicolon
- [ ] `y`
- [ ] It doesn't compile
> Adding a semicolon (`y + 1;`) would make the body return `()`, the empty "unit" value, and the compiler would report a type mismatch.
:::

:::quiz multi
Which statements are true?
- [x] Variables are immutable unless declared with `mut`
- [x] `println!` is a macro, which is why it ends with `!`
- [ ] Every variable's type must be written explicitly
- [x] Constants declared with `const` must have an explicit type
> Local variables use type inference; items such as `const`, `static` and function signatures must be annotated.
:::

:::exercise Fix the loop
The function below should return the sum of the integers from 1 to `n`, but it gives wrong answers. Fix it, keeping the `while` loop, and keep every variable that never changes immutable.
```rust starter
fn sum_to(n: u32) -> u32 {
    let mut total = 0;
    let mut i = 1;
    while i < n {
        total += i;
        i += 1;
    }
    total
}
```
```rust solution
fn sum_to(n: u32) -> u32 {
    let mut total = 0;
    let mut i = 1;
    while i <= n {
        total += i;
        i += 1;
    }
    total
}
```
```rust tests
fn main() {
    check_eq!(sum_to(0), 0);
    check_eq!(sum_to(1), 1);
    check_eq!(sum_to(10), 55);
    check_eq!(sum_to(100), 5050);
    cm::done();
}
```
- **L2–L3** Both variables change inside the loop, so both need `mut`; without it the compiler reports error E0384, as above.
- **L4** The loop must include `n` itself. The starter's `i < n` stopped one step early (an off-by-one error), so `sum_to(10)` returned 45. Rust can't catch logic bugs like this; tests can.
- **L5–L6** Add the current number, then move to the next one.
- **L8** The total is the function's result: no `return`, no semicolon.
:::

## 1.5 Printing and formatting

`println!`, `print!`, `eprintln!` (to standard error), `format!` (to a `String`) and `write!` (to anything that accepts text) all share one formatting language.

| Spec | Meaning | Example → output |
|---|---|---|
| `{}` | `Display`: user-facing text | `format!("{}", 3.5)` → `3.5` |
| `{:?}` | `Debug`: programmer-facing, works for most types | `format!("{:?}", "hi")` → `"hi"` |
| `{:#?}` | pretty-printed `Debug`, multi-line | for structs and collections |
| `{x}` | a variable captured by name | `format!("{x}")` |
| `{0} {1} {0}` | positional arguments | `format!("{0}-{1}-{0}", "a", "b")` → `a-b-a` |
| `{:8}` / `{:<8}` / `{:^8}` / `{:>8}` | width and alignment | `format!("[{:>5}]", 42)` → `[   42]` |
| `{:08.3}` | zero-pad, width 8, 3 decimals | `format!("{:08.3}", 3.14159)` → `0003.142` |
| `{:x}` `{:X}` `{:b}` `{:o}` `{:e}` | hex, binary, octal, scientific | `format!("{:#x}", 255)` → `0xff` |
| `{:+}` | always show the sign | `format!("{:+}", 5)` → `+5` |
| `{{` `}}` | literal braces | |

```rust
fn main() {
    let name = "Ferris";
    let langs = ["Rust", "C", "Python"];
    println!("Hello, {name}!");
    println!("{:?}", langs);                        // Debug format of an array
    println!("|{:<10}|{:^10}|{:>10}|", "left", "centre", "right");
    println!("pi ≈ {:.4}, 1/3 ≈ {:.2e}", std::f64::consts::PI, 1.0 / 3.0);
    println!("255 = {:#x} = {:#b} = {:#o}", 255, 255, 255);
    let width = 12;
    println!("[{:>width$}]", "dynamic");             // width taken from a variable
    eprintln!("this line goes to standard error");
}
```

The format string is checked **at compile time**: a missing argument, an extra one, or a `{}` for a type that can't be displayed is a compile error, never a crash.

```rust error
fn main() {
    let v = vec![1, 2, 3];
    println!("{}", v);   // Vec doesn't implement Display: use {:?}
}
```

:::quiz single
Which format string prints `v = [1, 2, 3]` for `let v = vec![1, 2, 3];`?
- [ ] `"v = {}"`
- [x] `"v = {v:?}"`
- [ ] `"v = {v:x}"`
- [ ] `"v = %d"`
> Collections implement `Debug` but not `Display`, because there's no single "user-facing" way to show a list.
:::

:::quiz multi
Which statements about Rust formatting are true?
- [x] Mistakes in format strings are compile errors
- [x] `{:>8}` right-aligns in a field 8 characters wide
- [x] `eprintln!` writes to standard error
- [ ] `format!` prints its result
> `format!` returns a `String`; it doesn't print anything.
:::

:::exercise A table row
Write `fn row(item: &str, qty: u32, price: f64) -> String` producing one line of a receipt: the item name left-aligned in a field of width 12, the quantity right-aligned in width 4, and the line total (qty × price) right-aligned in width 9 with exactly 2 decimals, separated by single spaces. Example: `row("Coffee", 2, 3.5)` is `"Coffee          2      7.00"`. Names longer than 12 characters are cut to 12.
```rust starter
fn row(item: &str, qty: u32, price: f64) -> String {
    format!("{} {} {}", item, qty, qty as f64 * price)
}
```
```rust solution
fn row(item: &str, qty: u32, price: f64) -> String {
    let total = qty as f64 * price;
    format!("{:<12.12} {:>4} {:>9.2}", item, qty, total)
}
```
```rust tests
fn main() {
    check_eq!(row("Coffee", 2, 3.5), "Coffee          2      7.00");
    check_eq!(row("Bagel", 1, 2.25), "Bagel           1      2.25");
    check_eq!(row("Extra-large sandwich", 3, 9.99), "Extra-large     3     29.97");
    check_eq!(row("Tea", 120, 1.0), "Tea           120    120.00");
    cm::done();
}
```
- **L2** Convert the integer quantity to `f64` before multiplying: Rust never mixes number types implicitly, so `qty * price` would not compile.
- **L3** `{:<12.12}` means left-align in width 12 *and* truncate to at most 12 characters (for strings, the precision is a maximum length). `{:>4}` right-aligns the quantity; `{:>9.2}` right-aligns the total with 2 decimals. The starter used plain `{}`, so nothing lined up and the total printed as `7` instead of `7.00`.
:::

## 1.6 Reading compiler errors, and finding bugs

Beginners often read only the first line of an error. A Rust error has five parts, and the useful ones come later. Here is a program with a mistake:

```rust error E0384
fn main() {
    let total = 10;
    total = total + 5;
    println!("{total}");
}
```

The compiler answers with something like this:

```text
error[E0384]: cannot assign twice to immutable variable `total`
 --> src/main.rs:3:5
  |
2 |     let total = 10;
  |         ----- first assignment to `total`
3 |     total = total + 5;
  |     ^^^^^^^^^^^^^^^^^ cannot assign twice to immutable variable
  |
help: consider making this binding mutable
  |
2 |     let mut total = 10;
  |         +++
```

| Part | What it tells you |
|---|---|
| `error[E0384]` | the kind of mistake; `rustc --explain E0384` prints a page about it |
| `src/main.rs:3:5` | file, line, column |
| `^^^^^` | the exact code that was refused |
| `-----` | the *earlier* code that makes it wrong. Read this one twice |
| `help:` | a suggested change, often correct |

**Fix the first error first.** One mistake can cause ten messages, and the later ones may vanish by themselves.

Once a program compiles, its remaining bugs are wrong results. The quickest tool is the `dbg!` macro. It prints the file, the line, the expression and its value to standard error, and then **returns the value**, so you can wrap it around part of an expression:

```rust
fn area(w: i32, h: i32) -> i32 {
    dbg!(w) * dbg!(h + 1)      // prints both, then multiplies them
}

fn main() {
    println!("{}", area(3, 4));
}
```

The output is 15 where you expected 12, and the line `h + 1 = 5` shows why. Remove `dbg!` when you're done.

:::quiz single
A compile prints 14 errors. What is the best first step?
- [x] Fix the first one and compile again
- [ ] Fix the last one, because it's the most recent
- [ ] Add `mut` to every variable
- [ ] Switch to a release build
> Later errors are often consequences of the first.
:::

:::quiz single
What does `let y = dbg!(x * 2) + 1;` do when `x` is 5?
- [ ] It prints 11 and sets `y` to 11
- [x] It prints `x * 2 = 10` to standard error and sets `y` to 11
- [ ] It doesn't compile, because `dbg!` returns nothing
- [ ] It stops the program in a debugger
> `dbg!` hands its value back, so the surrounding expression carries on.
:::

:::exercise Find the bug
`mean_of_three` should return the average of three numbers. It compiles, but the answer is wrong. Find out why. (Wrap parts of the expression in `dbg!` and run it.)
:::hint Hint
Which operation happens first, `+` or `/`?
:::
```rust starter
fn mean_of_three(a: f64, b: f64, c: f64) -> f64 {
    a + b + c / 3.0
}
```
```rust solution
fn mean_of_three(a: f64, b: f64, c: f64) -> f64 {
    (a + b + c) / 3.0
}
```
```rust tests
fn main() {
    check_approx!(mean_of_three(3.0, 3.0, 3.0), 3.0, 1e-12);
    check_approx!(mean_of_three(1.0, 2.0, 6.0), 3.0, 1e-12);
    check_approx!(mean_of_three(-1.0, 0.0, 1.0), 0.0, 1e-12);
    cm::done();
}
```
- **L2** Division binds tighter than addition, so the starter divided only `c`. The brackets make the sum happen first.
:::

## This module on one page

- `rustc` turns source into a native program. `cargo` builds projects and fetches libraries.
- The compiler rejects memory errors and data races *before* the program runs.
- A panic is a controlled stop. It isn't undefined behaviour.
- Debug builds check more; release builds run faster.
- Read an error completely: code, place, both underlined parts, help.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Measuring speed in a debug build | `cargo run --release` |
| Forgetting the `!` in `println!` | it's a macro, so the `!` is part of the call |
| Reading only the first line of an error | look for the `help:` at the end |

## Module project: a formatted receipt

**Goal.** Bring the module together in one program: print a shop receipt from a list of items, with aligned columns, a subtotal, a tax line, a discount when the subtotal passes a threshold, and a total, plus a summary line printed to standard error. Use only what this module introduced (plus a simple `for` loop over an array, which Module 3 covers in depth).

Requirements:

1. Items are `(name, quantity, unit price)` tuples in an array.
2. Columns: item (left, width 16), quantity (right, 4), unit price (right, 8, 2 decimals), line total (right, 10, 2 decimals).
3. A 10% discount applies when the subtotal is at least 50.00; tax is 8% of the discounted subtotal.
4. Money is computed in **integer cents** to avoid floating-point rounding surprises, then formatted as `dollars.cents`.

:::answer Full solution with line-by-line explanation
```rust
const TAX_PERCENT: u64 = 8;
const DISCOUNT_PERCENT: u64 = 10;
const DISCOUNT_THRESHOLD: u64 = 50_00; // in cents: $50.00

/// Formats an amount of cents as dollars, e.g. 1234 -> "12.34".
fn money(cents: u64) -> String {
    format!("{}.{:02}", cents / 100, cents % 100)
}

/// Rounds `amount * percent / 100` to the nearest cent (halves round up).
fn percent_of(amount: u64, percent: u64) -> u64 {
    (amount * percent + 50) / 100
}

fn main() {
    let items: [(&str, u64, u64); 4] = [
        ("Espresso", 2, 3_20),
        ("Blueberry muffin", 3, 2_95),
        ("Sourdough loaf", 1, 7_50),
        ("Coffee beans 1kg", 1, 24_99),
    ];
    let line = "-".repeat(41);

    println!("{:^41}", "THE RUSTY BEAN");
    println!("{line}");
    println!("{:<16} {:>4} {:>8} {:>10}", "item", "qty", "price", "total");
    println!("{line}");

    let mut subtotal = 0;
    let mut count = 0;
    for (name, qty, price) in items {
        let total = qty * price;
        subtotal += total;
        count += qty;
        println!("{:<16.16} {:>4} {:>8} {:>10}", name, qty, money(price), money(total));
    }

    let discount = if subtotal >= DISCOUNT_THRESHOLD { percent_of(subtotal, DISCOUNT_PERCENT) } else { 0 };
    let taxable = subtotal - discount;
    let tax = percent_of(taxable, TAX_PERCENT);
    let total = taxable + tax;

    println!("{line}");
    println!("{:<30} {:>10}", "subtotal", money(subtotal));
    if discount > 0 {
        println!("{:<30} {:>10}", format!("discount ({DISCOUNT_PERCENT}%)"), format!("-{}", money(discount)));
    }
    println!("{:<30} {:>10}", format!("tax ({TAX_PERCENT}%)"), money(tax));
    println!("{:<30} {:>10}", "TOTAL", money(total));
    println!("{line}");
    eprintln!("[log] receipt printed: {count} items, total {} cents", total);
}
```
- **L1–L3** Constants, all in integer **cents**. `50_00` uses `_` as a digit separator; it's just 5000.
- **L5–L8** A doc comment and a helper that splits cents into dollars and the remaining cents. `{:02}` zero-pads the cents so 5 cents prints as `05`.
- **L10–L13** Percentages in integer arithmetic: adding 50 before dividing by 100 rounds to the nearest cent instead of truncating.
- **L16–L21** An array of four tuples. The type annotation spells out the tuple: a string slice and two `u64`s. Prices like `3_20` mean $3.20.
- **L22** `"-".repeat(41)` builds a `String` of 41 dashes once, reused for every separator line.
- **L24–L27** The header: `{:^41}` centres the shop name; the column titles use the same widths as the rows so everything lines up.
- **L29–L30** Running totals. They must be `mut` because the loop updates them; their type, `u64`, is inferred from how they're used.
- **L31** `for (name, qty, price) in items` takes each tuple in turn and *destructures* it into three variables.
- **L32–L35** Compute the line total, update the running totals, and print the row. `{:<16.16}` truncates long names so they can't break the columns.
- **L38** `if … else` is an expression, so it can initialise `discount` directly. The discount applies only above the threshold.
- **L39–L41** The tax is computed on the discounted amount; everything stays in exact integer cents.
- **L43–L49** The summary block. The discount line is printed only when there is one, with a minus sign built by `format!`.
- **L51** `eprintln!` writes to standard error, which is where logs and diagnostics belong, so that redirecting the receipt to a file (`cargo run > receipt.txt`) doesn't include them.

Output:

```text
             THE RUSTY BEAN
-----------------------------------------
item              qty    price      total
-----------------------------------------
Espresso            2     3.20       6.40
Blueberry muffin    3     2.95       8.85
Sourdough loaf      1     7.50       7.50
Coffee beans 1kg    1    24.99      24.99
-----------------------------------------
subtotal                            47.74
tax (8%)                             3.82
TOTAL                               51.56
-----------------------------------------
```

**Extensions.** Raise the coffee beans' quantity to 2 so the discount line appears; add a "you saved" line; read the tax rate from a command-line argument with `std::env::args()` (Module 26).
:::

## Five books, one chapter

:::merge
all: Rust gives you the control of C without its memory errors, and Cargo is there from the first minute.
trpl | gets you from installation to a first Cargo project, one command at a time.
progrust | opens with the case for the language: what undefined behaviour has cost C and C++, and how types prevent it.
inaction | is frank about the downsides (compile times, strictness, the size of the language) and shows where Rust fits best.
differ: *The Rust Book* teaches by small steps, *Programming Rust* starts with a fast tour of complete programs. If the tour feels too quick, that's normal: come back to it after Module 7.
:::

**Further reading on this topic**

:::books
rbe | Hello World | Tiny programs to run and change
effective | Item 29 | Listening to Clippy, the compiler's helpful cousin
:::
