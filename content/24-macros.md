---
title: Macros
part: Part IV · Systems and Expert
focus: ★★☆ Advanced
time: 10 h
summary: Code that writes code. Declarative macros with macro_rules! - matchers, fragment specifiers and hygiene; repetitions and separators; recursion, internal rules, tt munchers and exporting macros with $crate; generating items such as structs and trait impls; and procedural macros - derive, attribute and function-like macros built with syn and quote - plus the builder pattern a derive would generate. Project: a json! macro that parses JSON-like syntax at compile time into a value tree.
tag: Code that writes code, for the cases a function can't handle.
first: 1,2
---

Macros run at compile time and expand into ordinary Rust code. You've used them since the first module: `println!`, `vec!`, `format!`, `assert_eq!`, `#[derive(Debug)]`. They exist because some things functions can't do: take a variable number of arguments, check a format string at compile time, define new items (structs, impls, functions), or provide a small domain-specific syntax. Rust's macros are **hygienic** and operate on syntax trees, not text, so they avoid most of the traps of C's preprocessor.

:::start
plain: A macro is a rubber stamp with gaps. You give it a few words, and it prints a whole paragraph into your program before the compiler reads it.
can: read and write simple `macro_rules!` macros
can: handle lists of arguments
can: decide when a function would be better
words: macro, token, fragment specifier, macro repetition, hygiene, derive macro, procedural macro
:::

## 24.1 macro_rules!

A declarative macro is a list of **rules**: a pattern (matcher) and the code to produce (transcriber). The macro is expanded at the call site by the first rule whose pattern matches.

```rust
macro_rules! square {
    ($x:expr) => {
        $x * $x
    };
}

macro_rules! point {
    () => { (0, 0) };                                     // rule 1: no arguments
    ($x:expr) => { ($x, 0) };                             // rule 2: one
    ($x:expr, $y:expr) => { ($x, $y) };                   // rule 3: two
}

macro_rules! make_adder {
    ($name:ident, $amount:expr) => {
        fn $name(v: i32) -> i32 { v + $amount }           // a macro can define items
    };
}
make_adder!(add_ten, 10);

fn main() {
    let a = 3;
    println!("{}", square!(a + 1));                       // 16, not 3 + 1 * 3 + 1 = 7
    println!("{:?} {:?} {:?}", point!(), point!(5), point!(1, 2));
    println!("{}", add_ten(5));
}
```

**Fragment specifiers** say what kind of syntax each `$name` captures:

| Specifier | Matches | Example |
|---|---|---|
| `expr` | an expression | `a + 1`, `f(x)` |
| `ident` | an identifier | `foo`, `Meters` |
| `ty` | a type | `Vec<u8>`, `&str` |
| `pat` | a pattern | `Some(x)`, `1..=5` |
| `literal` | a literal | `42`, `"text"` |
| `block`, `stmt`, `item`, `path`, `lifetime`, `vis`, `meta` | what they say | |
| `tt` | a single **token tree**: one token, or anything in matching `()`, `[]`, `{}` | the most flexible |

Captured `expr` fragments behave as a single parenthesised unit, which is why `square!(a + 1)` gives 16 — the classic C macro bug can't happen.

**Hygiene**: identifiers introduced inside a macro live in the macro's own scope, so a temporary named `tmp` in a macro never collides with a `tmp` at the call site, and the macro can't accidentally capture the caller's variables.

:::quiz single
Why does `square!(a + 1)` with `$x:expr` and `$x * $x` evaluate to 16 when `a = 3`?
- [ ] Rust evaluates macro arguments once and caches them
- [x] An `expr` fragment is substituted as one syntax node, as if parenthesised: `(a + 1) * (a + 1)`
- [ ] Macros are run at run time
- [ ] `*` binds weaker than `+` in macros
> Note that the expression is still evaluated **twice**: `square!(f())` calls `f` twice. Bind it to a local inside the macro if that matters.
:::

:::quiz multi
Which statements about `macro_rules!` are true?
- [x] Rules are tried in order and the first match wins
- [x] Macros can generate items such as functions and structs
- [x] Macro hygiene prevents a macro's local variables from clashing with the caller's
- [ ] Macros operate on raw text like the C preprocessor
> Macros work on token trees, after lexing.
:::

:::exercise A hygienic swap
Write a macro `swap!(a, b)` that swaps the values of two variables (of any type, including non-`Copy` types like `String`) using a temporary. Thanks to hygiene, it must work even when the caller has a variable called `tmp`. Use the `ident` fragment, so only plain variable names are accepted, and wrap the expansion in a block `{ … }` so it forms one statement.
```rust starter
macro_rules! swap {
    ($a:ident, $b:ident) => {{
        let _ = (&$a, &$b); // TODO: swap them
    }};
}
```
```rust solution
macro_rules! swap {
    ($a:ident, $b:ident) => {{
        let tmp = $a;
        $a = $b;
        $b = tmp;
    }};
}
```
```rust tests
fn main() {
    let (mut x, mut y) = (1, 2);
    swap!(x, y);
    check_eq!((x, y), (2, 1));
    let (mut s, mut t) = (String::from("left"), String::from("right"));
    swap!(s, t);
    check_eq!((s.as_str(), t.as_str()), ("right", "left"));
    let (mut tmp, mut other) = ('a', 'b');
    swap!(tmp, other);
    check_eq!((tmp, other), ('b', 'a'));
    cm::done();
}
```
- **L2** `{{ … }}`: the outer braces delimit the transcriber, the inner ones become a block in the expanded code.
- **L3** Move `a`'s value into a temporary. Hygiene makes this `tmp` a different identifier from any `tmp` the caller wrote — the last test swaps a variable that is itself called `tmp`.
- **L4** Move `b` into the now-empty `a`. For a `String` this moves the heap pointer; nothing is copied.
- **L5** Move the saved value into `b`. Every variable ends up initialised again, so the borrow checker is satisfied. A common wrong version, `$b = $a` on this line, doesn't even compile for `String`: it moves `a` out a second time, leaving `a` uninitialised.
:::

## 24.2 Repetitions

`$( … ) sep rep` matches a repeated pattern: `*` (zero or more), `+` (one or more) or `?` (zero or one), with an optional separator token. The same syntax in the transcriber repeats the output once per match:

```rust
use std::collections::HashMap;

macro_rules! hashmap {
    ($($key:expr => $value:expr),* $(,)?) => {{          // `$(,)?` allows a trailing comma
        let mut m = HashMap::new();
        $( m.insert($key, $value); )*
        m
    }};
}

macro_rules! make_struct {
    ($name:ident { $($field:ident : $ty:ty),* $(,)? }) => {
        #[derive(Debug, Default)]
        struct $name { $($field: $ty),* }

        impl $name {
            fn field_names() -> &'static [&'static str] {
                &[$(stringify!($field)),*]
            }
        }
    };
}

make_struct!(Config { host: String, port: u16, verbose: bool });

fn main() {
    let ages = hashmap! { "ana" => 34, "bo" => 27, };
    let mut keys: Vec<_> = ages.keys().collect();
    keys.sort();
    println!("{keys:?}");
    let c = Config { port: 8080, ..Default::default() };
    println!("{:?} -> {:?} {} {}", Config::field_names(), c.host, c.port, c.verbose);
}
```

`stringify!` turns tokens into a string literal; `concat!` joins literals at compile time. Repetitions can be nested (`$( $( … ),* );*`), and every captured variable inside a repetition must be used inside the same level of repetition in the transcriber.

:::quiz single
What does `$(,)?` at the end of a matcher do?
- [ ] Requires a trailing comma
- [x] Optionally accepts one trailing comma
- [ ] Matches any number of commas
- [ ] Nothing
> Without it, `hashmap!{ "a" => 1, }` would fail to match.
:::

:::quiz multi
Which statements about macro repetitions are true?
- [x] `*` matches zero or more repetitions
- [x] `+` requires at least one
- [x] A separator such as `,` goes between the parenthesised group and the repetition operator
- [ ] Variables captured in a repetition can be used outside it in the transcriber
> They must be used inside a repetition at the same depth.
:::

:::exercise Sum of squares
Write a macro `sum_squares!` that accepts zero or more expressions separated by commas, with an optional trailing comma, and expands to the sum of their squares (`0` for no arguments). It must work for integers **and** floats, so don't start the sum from a literal `0` when there are arguments (`0 + 2.25` doesn't type-check). Evaluate each expression **once**, even though it's used twice in its square.
```rust starter
macro_rules! sum_squares {
    () => { 0 };
    ($first:expr $(, $rest:expr)* $(,)?) => {
        $first $(+ $rest)*
    };
}
```
```rust solution
macro_rules! sum_squares {
    () => { 0 };
    ($first:expr $(, $rest:expr)* $(,)?) => {
        { let v = $first; v * v } $(+ { let v = $rest; v * v })*
    };
}
```
```rust tests
fn main() {
    check_eq!(sum_squares!(1, 2, 3), 14);
    check_eq!(sum_squares!(), 0);
    check_eq!(sum_squares!(4,), 16);
    let mut calls = 0;
    let mut next = || { calls += 1; 3 };
    check_eq!(sum_squares!(next(), 1), 10);
    check_eq!(calls, 1);
    check_eq!(sum_squares!(1.5, 0.5), 2.5);
    cm::done();
}
```
- **L2** The empty case gets its own rule, producing the integer `0`.
- **L3** One or more expressions: the first is captured separately, the rest as a repetition, then an optional trailing comma.
- **L4** Start from the square of the first expression, so the sum has the arguments' own type (integer or float), and append `+ { … }` per remaining expression. Each block binds its expression to `v` **once** and squares it, so `next()` runs once; `$x * $x` would call it twice. The starter added the values without squaring them.
:::

:::exercise A matrix literal with nested repetitions
Write a macro `matrix!` that turns rows separated by `;` and elements separated by `,` into a `Vec<Vec<T>>`: `matrix![1, 2, 3; 4, 5, 6]` gives `vec![vec![1, 2, 3], vec![4, 5, 6]]`. Allow an optional trailing `;`. Then make it **check at run time** that all rows have the same length, panicking with `"matrix!: ragged rows"` otherwise.
```rust starter
macro_rules! matrix {
    ($($($x:expr),+);+ $(;)?) => {
        vec![$($(vec![$x]),+),+]
    };
}
```
```rust solution
macro_rules! matrix {
    ($($($x:expr),+);+ $(;)?) => {{
        let m = vec![$(vec![$($x),+]),+];
        assert!(m.iter().all(|row| row.len() == m[0].len()), "matrix!: ragged rows");
        m
    }};
}
```
```rust tests
fn main() {
    let m: Vec<Vec<i32>> = matrix![1, 2, 3; 4, 5, 6];
    check_eq!(m, vec![vec![1, 2, 3], vec![4, 5, 6]]);
    check_eq!(matrix![1.5; 2.5;], vec![vec![1.5], vec![2.5]]);
    check_eq!(matrix!["a", "b"].len(), 1);
    check_panics!(matrix![1, 2; 3]);
    cm::done();
}
```
- **L2** Two levels of repetition: the outer `$( … );+` matches rows separated by `;`, the inner `$($x:expr),+` matches the elements of each row separated by `,`. Then comes an optional trailing `;`.
- **L3** The transcriber mirrors the nesting: an inner `vec![…]` per row, collected into an outer `vec![…]`. The starter wrapped each *element* in its own `vec!`, so every number became a one-element row: the repetition levels must line up with the structure you want.
- **L4** A macro can expand to statements as well as values. Checking the shape here catches ragged rows wherever the macro is used. (A compile-time check is possible too, by counting tokens with a helper macro, but it is much harder to write.)
- **L5** The block's final expression is the matrix.
:::

## 24.3 Recursive macros and tt munchers

A macro may invoke itself, which lets it process input piece by piece. The most powerful pattern is the **tt muncher**: match the first few tokens, handle them, and recurse on the remaining `$($rest:tt)*`. **Internal rules** — conventionally starting with `@name` — keep helper states out of the public interface:

```rust
macro_rules! count {
    () => { 0usize };
    ($head:tt $($tail:tt)*) => { 1usize + count!($($tail)*) };
}

macro_rules! max {
    ($x:expr) => { $x };
    ($x:expr, $($rest:expr),+) => {{
        let (a, b) = ($x, max!($($rest),+));
        if a > b { a } else { b }
    }};
}

// A tiny RPN calculator, evaluated by the macro at compile time into nested expressions.
macro_rules! rpn {
    (@go [$($stack:expr),*] ) => { [$($stack),*] };
    (@go [$b:expr, $a:expr $(, $s:expr)*] + $($rest:tt)*) => { rpn!(@go [$a + $b $(, $s)*] $($rest)*) };
    (@go [$b:expr, $a:expr $(, $s:expr)*] * $($rest:tt)*) => { rpn!(@go [$a * $b $(, $s)*] $($rest)*) };
    (@go [$($s:expr),*] $n:literal $($rest:tt)*) => { rpn!(@go [$n $(, $s)*] $($rest)*) };
    ($($t:tt)*) => { rpn!(@go [] $($t)*) };
}

fn main() {
    println!("count = {}", count!(a b (c d) [e] f));        // 5 token trees
    println!("max = {}", max!(3, 9, 4, 7));
    println!("rpn = {:?}", rpn!(2 3 + 4 *));                // (2 + 3) * 4
}
```

The stack in `rpn!` is a token list with the top first; each rule pops operands and pushes the combined *expression*, and the final rule turns the stack into an array. Recursion depth is limited (default 128, raise with `#![recursion_limit = "256"]`), so very long inputs need care.

**Exporting.** `#[macro_export]` makes a macro available at the crate root (`mycrate::name!`). Inside an exported macro, refer to your crate's items as `$crate::path::Item`, so the expansion works no matter what the user's crate calls yours. Macros are textually scoped within a crate — defined before use — unless exported or imported with `use`.

:::quiz single
What is a "tt muncher"?
- [ ] A macro that deletes tokens
- [x] A recursive macro that consumes a few tokens from the front of its input and recurses on the remaining `$($rest:tt)*`
- [ ] A procedural macro
- [ ] A lint
> It's the standard way to parse custom syntax with `macro_rules!`.
:::

:::quiz multi
Which statements are true?
- [x] `$crate` refers to the crate that defines the macro, wherever it's expanded
- [x] Rules beginning with `@name` are a convention for internal helper states
- [x] Recursive expansion has a depth limit that `#![recursion_limit]` can raise
- [ ] A `tt` matches exactly one character
> A `tt` is one token or a whole bracketed group.
:::

:::exercise Generating enum helpers
Write a macro `string_enum!` that takes a name and a list of variants (`string_enum!(Color { Red, Green, Blue })`) and generates: the enum (deriving `Debug, Clone, Copy, PartialEq`), a `fn name(self) -> &'static str` returning the variant's name, a `fn all() -> &'static [Self]` listing every variant, and a `fn parse(s: &str) -> Option<Self>` that's the inverse of `name`. Use `stringify!` for the names.
```rust starter
macro_rules! string_enum {
    ($name:ident { $($v:ident),* $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq)]
        enum $name { $($v),* }
        impl $name {
            fn name(self) -> &'static str { "?" }
            fn all() -> &'static [Self] { &[] }
            fn parse(_s: &str) -> Option<Self> { None }
        }
    };
}
```
```rust solution
macro_rules! string_enum {
    ($name:ident { $($v:ident),* $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq)]
        enum $name { $($v),* }

        impl $name {
            fn name(self) -> &'static str {
                match self { $($name::$v => stringify!($v)),* }
            }
            fn all() -> &'static [Self] {
                &[$($name::$v),*]
            }
            fn parse(s: &str) -> Option<Self> {
                match s {
                    $(stringify!($v) => Some($name::$v),)*
                    _ => None,
                }
            }
        }
    };
}
```
```rust tests
string_enum!(Color { Red, Green, Blue });
string_enum!(Mode { Fast, Safe, });

fn main() {
    check_eq!(Color::Green.name(), "Green");
    check_eq!(Color::all().len(), 3);
    check_eq!(Color::all()[2], Color::Blue);
    check_eq!(Color::parse("Red"), Some(Color::Red));
    check_eq!(Color::parse("red"), None);
    check!(Color::all().iter().all(|c| Color::parse(c.name()) == Some(*c)));
    check_eq!(Mode::parse(Mode::Safe.name()), Some(Mode::Safe));
    cm::done();
}
```
- **L2** The name, then a braced, comma-separated list of variant identifiers with an optional trailing comma.
- **L3–L4** Emit the enum itself; the variants repeat with commas between them.
- **L7–L9** One match arm per variant: `Color::Red => "Red"`. `stringify!` converts the identifier tokens into a string literal at compile time, and the match is exhaustive because every variant gets an arm.
- **L10–L12** A static slice of all variants; a constant expression, so `&[…]` is promoted to `'static`.
- **L13–L18** The inverse: string literal patterns, one per variant, plus a fallback. The repetition `$( … ,)*` puts a comma after each arm.
:::

## 24.4 Procedural macros

When pattern matching isn't enough, a **procedural macro** is a Rust function that runs inside the compiler, takes a `TokenStream` and returns one. They live in their own crate with `proc-macro = true`, and come in three kinds:

| Kind | Used as | Example |
|---|---|---|
| derive | `#[derive(MyTrait)]` on a struct or enum | `serde::Serialize`, `thiserror::Error`, `clap::Parser` |
| attribute | `#[my_attr(args)]` on an item | `#[tokio::main]`, `#[test]`, web route attributes |
| function-like | `my_macro!(…)` | `sqlx::query!` (checks SQL against a database at compile time) |

Two crates do most of the work: **syn** parses tokens into a syntax tree (`DeriveInput`, `ItemFn`…), and **quote** turns code templates back into tokens, with `#name` interpolation:

```rust norun
// in a crate with [lib] proc-macro = true
use proc_macro::TokenStream;
use quote::{format_ident, quote};
use syn::{parse_macro_input, Data, DeriveInput, Fields};

#[proc_macro_derive(Builder)]
pub fn derive_builder(input: TokenStream) -> TokenStream {
    let ast = parse_macro_input!(input as DeriveInput);
    let name = &ast.ident;
    let builder = format_ident!("{}Builder", name);
    let Data::Struct(data) = &ast.data else { panic!("Builder only supports structs") };
    let Fields::Named(fields) = &data.fields else { panic!("named fields required") };
    let names: Vec<_> = fields.named.iter().map(|f| f.ident.as_ref().unwrap()).collect();
    let types: Vec<_> = fields.named.iter().map(|f| &f.ty).collect();

    quote! {
        #[derive(Default)]
        pub struct #builder { #( #names: Option<#types>, )* }
        impl #builder {
            #( pub fn #names(mut self, v: #types) -> Self { self.#names = Some(v); self } )*
            pub fn build(self) -> Result<#name, String> {
                Ok(#name { #( #names: self.#names.ok_or(concat!("missing ", stringify!(#names)))?, )* })
            }
        }
        impl #name { pub fn builder() -> #builder { #builder::default() } }
    }
    .into()
}
```

What that derive generates for `struct Request { url: String, retries: u32 }` is ordinary code — exactly what you'd write by hand, which is the point:

```rust
#[derive(Debug)]
struct Request { url: String, retries: u32 }

#[derive(Default)]
struct RequestBuilder { url: Option<String>, retries: Option<u32> }

impl RequestBuilder {
    fn url(mut self, v: String) -> Self { self.url = Some(v); self }
    fn retries(mut self, v: u32) -> Self { self.retries = Some(v); self }
    fn build(self) -> Result<Request, String> {
        Ok(Request {
            url: self.url.ok_or("missing url")?,
            retries: self.retries.ok_or("missing retries")?,
        })
    }
}
impl Request { fn builder() -> RequestBuilder { RequestBuilder::default() } }

fn main() {
    let r = Request::builder().url("https://example.org".into()).retries(3).build().unwrap();
    println!("{} with {} retries", r.url, r.retries);
    println!("{:?}", Request::builder().retries(3).build());
}
```

**Tools.** `cargo expand` (a cargo plugin) prints the code after macro expansion — the first thing to reach for when a macro misbehaves. `trybuild` tests that macro misuse produces the compile errors you intended. Prefer functions and generics when they suffice: macros are harder to read, to debug and to give good error messages for.

:::quiz single
In which kind of crate must procedural macros be defined?
- [ ] Any library crate
- [x] A dedicated crate with `proc-macro = true` in `[lib]`
- [ ] The binary crate that uses them
- [ ] A build script
> The compiler loads that crate as a plugin and runs it during compilation.
:::

:::quiz multi
Which statements about procedural macros are true?
- [x] `syn` parses a token stream into a syntax tree
- [x] `quote!` builds output tokens with `#var` interpolation and `#( … )*` repetition
- [x] `#[derive(…)]` macros add new items but can't modify the item they're applied to
- [ ] Procedural macros run when the program starts
> They run at compile time; attribute macros (unlike derives) can replace the item they're applied to.
:::

:::exercise A tiny test-table macro
Write a macro `table_tests!` that takes a function name and rows of `input => expected` and generates a function `fn run_table() -> (usize, usize)` returning `(passed, total)` by calling the function on each input and comparing with `==`. Example: `table_tests!(double; 1 => 2, 5 => 10, 0 => 1);` gives `run_table() == (2, 3)`.
```rust starter
macro_rules! table_tests {
    ($f:ident; $($input:expr => $expected:expr),* $(,)?) => {
        fn run_table() -> (usize, usize) {
            (0, 0)
        }
    };
}
```
```rust solution
macro_rules! table_tests {
    ($f:ident; $($input:expr => $expected:expr),* $(,)?) => {
        fn run_table() -> (usize, usize) {
            let mut passed = 0;
            let mut total = 0;
            $(
                total += 1;
                if $f($input) == $expected { passed += 1; }
            )*
            (passed, total)
        }
    };
}
```
```rust tests
fn double(x: i32) -> i32 { x * 2 }
table_tests!(double; 1 => 2, 5 => 10, 0 => 1, -4 => -8,);

fn main() {
    check_eq!(run_table(), (3, 4));
    cm::done();
}
```
- **L2** A function identifier, a semicolon, then comma-separated `input => expected` pairs. `=>` is allowed after an `expr` fragment, which is why the syntax is unambiguous.
- **L3** The macro generates a whole function item at the call site.
- **L6–L9** One copy of the block per row: count it and compare. Both `$input` and `$expected` are used inside the same repetition, as required.
- **L10** Return the tally. The starter generated a function that always reported `(0, 0)`.
:::

## 24.5 Debugging macros, and knowing when not to write one

**See the expansion.** When a macro misbehaves, look at the code it produced: "Expand macros" in the Playground's Tools menu, `cargo expand` on your machine, or "Expand macro recursively" in an editor with rust-analyzer. Then debug that code as if you had written it.

**Two classic bugs.** Both come from forgetting that a macro receives *code*, not values:

```rust
macro_rules! max_bad { ($a:expr, $b:expr) => { if $a > $b { $a } else { $b } }; }
macro_rules! max_ok  { ($a:expr, $b:expr) => { match ($a, $b) { (a, b) => if a > b { a } else { b } } }; }

fn main() {
    let mut calls = 0;
    let mut next = || { calls += 10; calls };
    println!("bad {}", max_bad!(next(), 5));      // next() runs twice
    println!("ok  {}", max_ok!(next(), 5));       // once
}
```

1. **An argument used twice is evaluated twice.** Bind it first. A `match` is better than `let`, because temporaries in the arguments live long enough.
2. **Paths break in other crates.** Inside an exported macro write `$crate::helper()` and `::std::vec::Vec`, because the user may have other names in scope.

**Good error messages.** Without help, a user of your macro sees "no rules expected this token". A last rule can say it better:

```rust error
macro_rules! point {
    ($x:expr, $y:expr) => { ($x as f64, $y as f64) };
    ($($other:tt)*) => { compile_error!("point! takes exactly two values: point!(x, y)") };
}

fn main() {
    println!("{:?}", point!(1, 2));
    println!("{:?}", point!(1, 2, 3));
}
```

**Do you need a macro at all?** Try these in order: a function, a generic function, a trait with a default method, a `const fn`. Take a macro when you need one of these:

- a variable number of arguments, or a syntax of your own;
- code generated for many types (`impl` blocks for `u8`, `u16`, `u32`, …);
- access to the *text* of an expression (`stringify!`), or to the line number;
- an early `return` from the caller's function.

:::quiz single
Which of these can't be a function?
- [ ] The larger of two numbers
- [ ] A greeting built from a name
- [x] Something that prints both an expression's source text and its value
- [ ] The sum of a slice
> A function receives the value only. `dbg!` needs the text, so it must be a macro.
:::

:::exercise An ensure! macro
Write `ensure!(condition, "format", args…)`: if the condition is false, it returns `Err(format!(…))` from the surrounding function. A second form, `ensure!(condition)`, uses the text `condition failed: ` followed by the condition's source text.
```rust starter
#[allow(unused_macros)]
macro_rules! ensure {
    ($cond:expr) => { let _ = $cond; };
    ($cond:expr, $($arg:tt)+) => { let _ = $cond; };
}
```
```rust solution
macro_rules! ensure {
    ($cond:expr $(,)?) => {
        if !$cond {
            return Err(format!("condition failed: {}", stringify!($cond)));
        }
    };
    ($cond:expr, $($arg:tt)+) => {
        if !$cond {
            return Err(format!($($arg)+));
        }
    };
}
```
```rust tests
#[allow(clippy::all, unused)]
fn withdraw(balance: u32, amount: u32) -> Result<u32, String> {
    ensure!(amount > 0);
    ensure!(amount <= balance, "need {amount}, have {}", balance);
    Ok(balance.saturating_sub(amount))
}
fn main() {
    check_eq!(withdraw(10, 4), Ok(6));
    check_eq!(withdraw(10, 0), Err("condition failed: amount > 0".to_string()));
    check_eq!(withdraw(10, 11), Err("need 11, have 10".to_string()));
    cm::done();
}
```
- **L2** The one-argument form, with an optional trailing comma. Rules are tried in order, so the special case comes before the general one.
- **L4** `stringify!` turns the tokens into text at compile time. The `return` leaves the *caller's* function, which no function could do.
- **L7** `tt` accepts anything, so the whole format string with its arguments goes straight through to `format!`.
:::

## This module on one page

- `macro_rules!` matches tokens and prints code. Rules are tried from top to bottom.
- `$( … ),*` repeats, in the pattern and in the output.
- Names created inside a macro don't clash with yours: that's hygiene.
- Procedural macros are Rust programs that run in the compiler. They need their own crate.
- A function is better whenever a function is possible.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Using an argument twice | bind it with `match` |
| No trailing comma allowed | add `$(,)?` |
| A macro defined below its use | `macro_rules!` works only after its definition |

## Module project: a json! macro

**Goal.** Write a macro that lets you write JSON-like literals directly in Rust — `json!({ "name": "Ada", "tags": ["math", 1843], "active": true, "spouse": null })` — and builds a `Value` tree, like `serde_json::json!`. Objects and arrays nest arbitrarily; values may be any Rust expression (`"temp": 21.5 + offset`). The tricky part is that an expression value can span many tokens, so the macro has to munch tokens until it reaches a comma, which is exactly what tt munchers are for. Finish with a serializer that prints the tree as compact JSON with proper string escaping.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::BTreeMap;
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
enum Value {
    Null,
    Bool(bool),
    Number(f64),
    Str(String),
    Array(Vec<Value>),
    Object(BTreeMap<String, Value>),
}

impl From<bool> for Value { fn from(b: bool) -> Self { Value::Bool(b) } }
impl From<f64> for Value { fn from(x: f64) -> Self { Value::Number(x) } }
impl From<i32> for Value { fn from(x: i32) -> Self { Value::Number(x as f64) } }
impl From<usize> for Value { fn from(x: usize) -> Self { Value::Number(x as f64) } }
impl From<&str> for Value { fn from(s: &str) -> Self { Value::Str(s.to_string()) } }
impl From<String> for Value { fn from(s: String) -> Self { Value::Str(s) } }
impl<T: Into<Value>> From<Vec<T>> for Value {
    fn from(v: Vec<T>) -> Self { Value::Array(v.into_iter().map(Into::into).collect()) }
}

macro_rules! json {
    (null) => { Value::Null };
    ([ $($tt:tt)* ]) => { Value::Array(json!(@array [] $($tt)*)) };
    ({ $($tt:tt)* }) => {{
        #[allow(unused_mut)]
        let mut map = BTreeMap::new();
        json!(@object map () $($tt)*);
        Value::Object(map)
    }};
    ($e:expr) => { Value::from($e) };

    (@array [$($done:expr,)*]) => { vec![$($done,)*] };
    (@array [$($done:expr,)*] , $($rest:tt)*) => { json!(@array [$($done,)*] $($rest)*) };
    (@array [$($done:expr,)*] null $($rest:tt)*) => { json!(@array [$($done,)* json!(null),] $($rest)*) };
    (@array [$($done:expr,)*] [$($inner:tt)*] $($rest:tt)*) => { json!(@array [$($done,)* json!([$($inner)*]),] $($rest)*) };
    (@array [$($done:expr,)*] {$($inner:tt)*} $($rest:tt)*) => { json!(@array [$($done,)* json!({$($inner)*}),] $($rest)*) };
    (@array [$($done:expr,)*] $e:expr , $($rest:tt)*) => { json!(@array [$($done,)* json!($e),] $($rest)*) };
    (@array [$($done:expr,)*] $e:expr) => { json!(@array [$($done,)* json!($e),]) };

    (@object $m:ident ()) => {};
    (@object $m:ident () , $($rest:tt)*) => { json!(@object $m () $($rest)*) };
    (@object $m:ident () $key:literal : $($rest:tt)*) => { json!(@value $m ($key) () $($rest)*) };
    (@value $m:ident ($key:literal) ($($val:tt)*) , $($rest:tt)*) => {
        $m.insert(String::from($key), json!($($val)*));
        json!(@object $m () $($rest)*);
    };
    (@value $m:ident ($key:literal) ($($val:tt)*)) => {
        $m.insert(String::from($key), json!($($val)*));
    };
    (@value $m:ident ($key:literal) ($($val:tt)*) $next:tt $($rest:tt)*) => {
        json!(@value $m ($key) ($($val)* $next) $($rest)*)
    };
}

fn escape(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Value::Null => write!(f, "null"),
            Value::Bool(b) => write!(f, "{b}"),
            Value::Number(x) if x.fract() == 0.0 && x.abs() < 1e15 => write!(f, "{}", *x as i64),
            Value::Number(x) => write!(f, "{x}"),
            Value::Str(s) => { let mut o = String::new(); escape(s, &mut o); write!(f, "{o}") }
            Value::Array(items) => {
                write!(f, "[")?;
                for (i, v) in items.iter().enumerate() {
                    if i > 0 { write!(f, ",")?; }
                    write!(f, "{v}")?;
                }
                write!(f, "]")
            }
            Value::Object(map) => {
                write!(f, "{{")?;
                for (i, (k, v)) in map.iter().enumerate() {
                    if i > 0 { write!(f, ",")?; }
                    let mut o = String::new();
                    escape(k, &mut o);
                    write!(f, "{o}:{v}")?;
                }
                write!(f, "}}")
            }
        }
    }
}

fn main() {
    let offset = 0.25;
    let readings = vec![20.5, 21.0, 19.75];
    let name = String::from("Ada \"Countess\" Lovelace");
    let doc = json!({
        "name": name,
        "born": 1815,
        "temp": 21.5 + offset,
        "active": true,
        "spouse": null,
        "tags": ["math", 1843, [1, 2], { "nested": false }],
        "readings": readings.clone(),
        "count": readings.len(),
        "notes": "line one\nline two",
        "empty": {},
    });
    println!("{doc}");
    if let Value::Object(m) = &doc {
        println!("keys: {:?}", m.keys().collect::<Vec<_>>());
        println!("tags: {}", m["tags"]);
    }
    println!("{}", json!([]));
    println!("{}", json!(null));
    println!("equal: {}", json!([1, "a"]) == Value::Array(vec![Value::Number(1.0), Value::Str("a".into())]));
}
```
- **L4–L12** The value tree. `BTreeMap` keeps object keys sorted, so the output is deterministic.
- **L14–L22** `From` conversions let any ordinary Rust value become a `Value` via `Value::from`, including vectors of convertible items.
- **L24–L33** The entry rules: `null`, an array in brackets, an object in braces (filled in by a helper that inserts into a local map), and finally any expression. Order matters: `[…]` and `{…}` must be tried before the generic `expr` rule.
- **L35–L41** Array muncher. The accumulator `[$($done:expr,)*]` collects finished element expressions; each rule consumes one element from the front — a comma, `null`, a nested array, a nested object, or an expression followed by a comma (or ending the input) — and recurses. With no input left, it emits a `vec!`.
- **L43–L45** Object muncher, state 1: expect a string-literal key and a colon, then switch to collecting the value.
- **L46–L55** Object muncher, state 2: collect the value's tokens one tt at a time into `($($val)*)` until a top-level comma (or the end) — this is what lets `21.5 + offset` span several tokens. Then insert `json!(value tokens)` and go back to state 1. Because the map is passed in as an identifier from the caller's block, the macro can insert into it across recursive expansions.
- **L58–L71** JSON string escaping: quotes, backslashes, newlines, tabs, and other control characters as `\u00XX`.
- **L73–L101** A compact serializer via `Display`: whole numbers print without `.0`, arrays and objects recurse.
- **L103–L127** Mixed nesting, Rust expressions as values, a moved `String` with quotes, an empty object, a trailing comma, and an equality check against a hand-built tree.

Output:

```text
{"active":true,"born":1815,"count":3,"empty":{},"name":"Ada \"Countess\" Lovelace","notes":"line one\nline two","readings":[20.5,21,19.75],"spouse":null,"tags":["math",1843,[1,2],{"nested":false}],"temp":21.75}
keys: ["active", "born", "count", "empty", "name", "notes", "readings", "spouse", "tags", "temp"]
tags: ["math",1843,[1,2],{"nested":false}]
[]
null
equal: true
```
:::

## Twenty books, one chapter

:::merge
all: Macros generate code from patterns. Use them for what functions can't do.
trpl | gives a compact section: a small `vec!`, then a derive macro from start to finish.
progrust | builds a `json!` macro over a whole chapter, with every trap on the way. The project of this module follows the same path with its own code.
rustaceans | compares the kinds of macro and what each one costs in compile time.
patterns | reminds you that a function or a generic type is often the better answer.
macrobook | Patterns and tricks for `macro_rules!`, free *(the whole book)*
effective | Using macros judiciously *(Item 28)*
differ: *The Rust Book* gives more space to procedural macros, *Programming Rust* to `macro_rules!`. You will write far more of the second kind.
:::
