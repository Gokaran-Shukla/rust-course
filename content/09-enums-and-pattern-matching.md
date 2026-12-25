---
title: ★ Enums and Pattern Matching
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 12 h
summary: Types that are one of several alternatives. Enums whose variants carry data, and how they're laid out in memory (tag plus payload, and niche optimisation); Option<T> as Rust's replacement for null, with its toolkit of methods; match in depth - destructuring, nested patterns, bindings with @, guards and binding modes; if let, let-else, while let and matches!; and modelling state machines so that invalid states can't be represented. Project: a symbolic differentiator that simplifies and pretty-prints expressions.
tag: A value that is one of several things, and a match that can't forget any of them.
first: 1,2,3,4
---

A struct is an **and**: a `User` has a name *and* an email *and* a count. An **enum** is an **or**: a `Shape` is a circle *or* a rectangle *or* a triangle, each with its own data. Together with exhaustive `match`, enums are the feature Rust programmers miss most in other languages, because they let the compiler check that every case is handled.

:::start
plain: A traffic light is red, amber or green, never two at once and never nothing. An enum says exactly that. When you handle one with `match`, the compiler checks that you've thought of every colour.
can: model alternatives with data inside them
can: use `Option` instead of null
can: take values apart with patterns
words: enum, variant, pattern matching, Option type, exhaustive, match guard, refutable pattern, state machine
:::

## 9.1 Enums with data

```rust
#[derive(Debug, Clone, PartialEq)]
enum Shape {
    Circle { r: f64 },                  // a struct-like variant
    Rect { w: f64, h: f64 },
    Triangle(f64, f64, f64),            // a tuple-like variant
    Point,                              // a unit variant: no data
}

impl Shape {
    fn area(&self) -> f64 {
        match self {
            Shape::Circle { r } => std::f64::consts::PI * r * r,
            Shape::Rect { w, h } => w * h,
            Shape::Triangle(a, b, c) => {
                let s = (a + b + c) / 2.0;
                (s * (s - a) * (s - b) * (s - c)).sqrt()
            }
            Shape::Point => 0.0,
        }
    }
}

fn main() {
    let shapes = [Shape::Circle { r: 1.0 }, Shape::Rect { w: 2.0, h: 3.5 }, Shape::Triangle(3.0, 4.0, 5.0), Shape::Point];
    for s in &shapes {
        println!("{s:?} -> area {:.3}", s.area());
    }
    println!("size of Shape: {} bytes", std::mem::size_of::<Shape>());
}
```

In memory, an enum value is a **tag** (which variant it is) plus enough space for the **largest** variant's data. All variants share that space:

:::figure Layout of Shape (24 bytes): the tag says which variant is stored; the payload area is big enough for the largest variant (Triangle, three f64s). The compiler may hide the tag in unused bits when it can
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<g class="mono sm">
<text x="20" y="22" class="b">variant</text><text x="170" y="22" class="b">bytes 0–23</text>
<text x="20" y="54">Circle</text>
<rect class="boxr" x="170" y="36" width="60" height="28"/><text x="200" y="55" text-anchor="middle">tag 0</text>
<rect class="boxg" x="230" y="36" width="140" height="28"/><text x="300" y="55" text-anchor="middle">r: f64</text>
<rect class="boxw" x="370" y="36" width="140" height="28"/><text x="440" y="55" text-anchor="middle">unused</text>
<text x="20" y="92">Rect</text>
<rect class="boxr" x="170" y="74" width="60" height="28"/><text x="200" y="93" text-anchor="middle">tag 1</text>
<rect class="boxg" x="230" y="74" width="140" height="28"/><text x="300" y="93" text-anchor="middle">w: f64</text>
<rect class="boxg" x="370" y="74" width="140" height="28"/><text x="440" y="93" text-anchor="middle">h: f64</text>
<text x="20" y="130">Triangle</text>
<rect class="boxg" x="170" y="112" width="113" height="28"/><text x="226" y="131" text-anchor="middle">a</text>
<rect class="boxg" x="283" y="112" width="113" height="28"/><text x="339" y="131" text-anchor="middle">b</text>
<rect class="boxg" x="396" y="112" width="114" height="28"/><text x="453" y="131" text-anchor="middle">c</text>
<text x="20" y="168">Point</text>
<rect class="boxr" x="170" y="150" width="60" height="28"/><text x="200" y="169" text-anchor="middle">tag 3</text>
<rect class="boxw" x="230" y="150" width="280" height="28"/><text x="370" y="169" text-anchor="middle">unused</text>
</g>
<text x="525" y="120" class="sm t-mut">The Triangle's three f64s fill</text>
<text x="525" y="136" class="sm t-mut">all 24 bytes, so rustc encodes</text>
<text x="525" y="152" class="sm t-mut">the tag of the other variants</text>
<text x="525" y="168" class="sm t-mut">in spare bit patterns (a niche).</text>
</svg>
:::

The exact tag encoding is up to the compiler; what you can rely on is that `match` reads it and gives you the right variant's data, with no casting and no chance of reading the wrong fields — the classic bug with C unions.

Enums without data can have explicit discriminants and be converted to integers, which is useful for protocols:

```rust
#[derive(Debug, Clone, Copy, PartialEq)]
#[repr(u8)]                         // store the tag as one byte
enum Opcode {
    Nop = 0x00,
    Push = 0x10,
    Pop = 0x11,
    Halt = 0xFF,
}

impl TryFrom<u8> for Opcode {
    type Error = u8;
    fn try_from(b: u8) -> Result<Self, u8> {
        match b {
            0x00 => Ok(Opcode::Nop),
            0x10 => Ok(Opcode::Push),
            0x11 => Ok(Opcode::Pop),
            0xFF => Ok(Opcode::Halt),
            other => Err(other),     // never transmute arbitrary bytes into an enum
        }
    }
}

fn main() {
    println!("{} {:?} {:?}", Opcode::Push as u8, Opcode::try_from(0x11), Opcode::try_from(0x42));
}
```

:::quiz single
How large is an enum whose variants hold at most a `u64` and whose tag needs a separate byte?
- [ ] 1 byte
- [ ] 8 bytes
- [x] 16 bytes: an 8-byte payload area, a tag, and padding to keep the alignment of 8
- [ ] The sum of all variants' sizes
> Every value of an enum type has the same size, that of its largest variant plus the tag (unless the tag fits in a niche).
:::

:::quiz multi
Which statements about Rust enums are true?
- [x] Each variant can hold different data
- [x] `match` can't read the data of a variant other than the one stored
- [ ] Converting any `u8` to a `#[repr(u8)]` enum with `as` is allowed
- [x] Data-less variants can be given explicit integer discriminants
> `as` only converts enum → integer. The other direction needs a checked conversion like `TryFrom`, because most byte values aren't valid variants.
:::

:::exercise Areas and perimeters
Complete `impl Shape` for `enum Shape { Circle { r: f64 }, Rect { w: f64, h: f64 }, Triangle(f64, f64, f64) }` with `fn area(&self) -> f64` and `fn perimeter(&self) -> f64`. For triangles, use Heron's formula: with s = (a + b + c) / 2, area = √(s(s−a)(s−b)(s−c)).
```rust starter
enum Shape { Circle { r: f64 }, Rect { w: f64, h: f64 }, Triangle(f64, f64, f64) }

impl Shape {
    fn area(&self) -> f64 {
        match self {
            Shape::Circle { r } => 3.14 * r * r,
            Shape::Rect { w, h } => w * h,
            Shape::Triangle(a, b, _) => a * b / 2.0,
        }
    }
    fn perimeter(&self) -> f64 {
        match self {
            Shape::Circle { r } => 2.0 * 3.14 * r,
            Shape::Rect { w, h } => w + h,
            Shape::Triangle(a, b, c) => a + b + c,
        }
    }
}
```
```rust solution
use std::f64::consts::PI;

enum Shape { Circle { r: f64 }, Rect { w: f64, h: f64 }, Triangle(f64, f64, f64) }

impl Shape {
    fn area(&self) -> f64 {
        match *self {
            Shape::Circle { r } => PI * r * r,
            Shape::Rect { w, h } => w * h,
            Shape::Triangle(a, b, c) => {
                let s = (a + b + c) / 2.0;
                (s * (s - a) * (s - b) * (s - c)).sqrt()
            }
        }
    }
    fn perimeter(&self) -> f64 {
        match *self {
            Shape::Circle { r } => 2.0 * PI * r,
            Shape::Rect { w, h } => 2.0 * (w + h),
            Shape::Triangle(a, b, c) => a + b + c,
        }
    }
}
```
```rust tests
fn main() {
    check_approx!(Shape::Circle { r: 2.0 }.area(), 12.566370614359172, 1e-9);
    check_approx!(Shape::Rect { w: 2.0, h: 3.0 }.perimeter(), 10.0, 1e-12);
    check_approx!(Shape::Triangle(3.0, 4.0, 5.0).area(), 6.0, 1e-12);
    check_approx!(Shape::Triangle(2.0, 2.0, 2.0).area(), 3f64.sqrt(), 1e-12);
    check_approx!(Shape::Circle { r: 1.0 }.perimeter(), 2.0 * std::f64::consts::PI, 1e-12);
    cm::done();
}
```
- **L1** Use the precise constant; the starter's `3.14` is off in the third decimal place.
- **L7** `match *self` matches on the value itself, so the bound fields (`r`, `w`, …) are plain `f64` copies rather than `&f64` references. That's possible because every field is `Copy`.
- **L10–L13** Heron's formula works for any triangle. The starter's `a * b / 2` is only right for a right-angled triangle with legs `a` and `b`, so the equilateral test failed.
- **L19** A rectangle's perimeter counts each side twice; the starter returned half of it.
:::

## 9.2 Option: no more null

Rust has no null. A value that might be absent has type **`Option<T>`**, a plain enum from the standard library:

```rust norun
enum Option<T> {
    None,
    Some(T),
}
```

Because `Option<i32>` and `i32` are different types, you **can't** use a maybe-missing value as if it were there: the compiler forces you to handle `None`. That removes Tony Hoare's "billion-dollar mistake" — null-pointer dereferences — at the type level.

```rust
fn find_user(id: u32) -> Option<&'static str> {
    match id {
        1 => Some("ada"),
        2 => Some("grace"),
        _ => None,
    }
}

fn main() {
    for id in [1, 7] {
        match find_user(id) {
            Some(name) => println!("{id}: {name}"),
            None => println!("{id}: no such user"),
        }
    }
    // The most useful methods:
    let x: Option<i32> = Some(4);
    let none: Option<i32> = None;
    println!("{:?} {:?}", x.map(|v| v * 10), none.map(|v| v * 10));           // transform the value if present
    println!("{} {}", x.unwrap_or(0), none.unwrap_or(0));                     // a fallback
    println!("{:?}", x.filter(|v| v % 2 == 1));                               // keep only if a condition holds
    println!("{:?}", x.and_then(|v| if v > 0 { Some(100 / v) } else { None }));   // chain another fallible step
    println!("{:?}", none.ok_or("missing"));                                  // convert to a Result (Module 10)
    println!("{} {}", x.is_some(), none.is_none());
    let mut slot = Some(String::from("taken"));
    let got = slot.take();                                                    // moves the value out, leaves None
    println!("{got:?} {slot:?}");
    println!("{}", find_user(2).map(|n| n.len()).unwrap_or_default());
}
```

| Method | Does |
|---|---|
| `unwrap()`, `expect("msg")` | the value, or **panic** — for cases that truly can't happen |
| `unwrap_or(v)`, `unwrap_or_else(f)`, `unwrap_or_default()` | the value, or a fallback |
| `map(f)`, `and_then(f)`, `filter(p)`, `or(o)` | transform and combine without unwrapping |
| `ok_or(err)`, `ok_or_else(f)` | turn `None` into an error |
| `as_ref()`, `as_mut()`, `as_deref()` | look inside without taking ownership |
| `take()`, `replace(v)`, `insert(v)`, `get_or_insert_with(f)` | change the option in place |
| `?` | inside a function returning `Option`: return `None` early |

**Niche optimisation.** `Option<&T>`, `Option<Box<T>>` and `Option<NonZeroU32>` are the *same size* as the type inside: references and boxes can never be null, so the compiler uses the null pattern to mean `None`. An `Option<&T>` is literally a nullable pointer at run time — with the null check enforced at compile time.

:::quiz single
What does `Some(3).map(|x| x + 1).filter(|x| *x > 10).unwrap_or(0)` evaluate to?
- [ ] 4
- [x] 0
- [ ] 3
- [ ] It panics
> `map` gives `Some(4)`; `filter` turns it into `None` because 4 isn't greater than 10; `unwrap_or` falls back to 0.
:::

:::quiz multi
Which statements about `Option` are true?
- [x] `std::mem::size_of::<Option<&u8>>()` equals `size_of::<&u8>()`
- [x] An `Option<i32>` can't be added to an `i32` without handling `None`
- [ ] `unwrap()` returns a default value when the option is `None`
- [x] `opt.take()` leaves `None` behind
> `unwrap()` panics on `None`. Use it only where `None` would be a bug, and prefer `expect("reason")` to document why.
:::

:::exercise Parse a coordinate pair
Write `fn parse_point(s: &str) -> Option<(f64, f64)>` that accepts text like `"(1.5, -2)"`: optional whitespace around everything, parentheses required, two numbers separated by a comma. Anything malformed gives `None` — never a panic. Chain `?` through each step: `strip_prefix('(')?`, `strip_suffix(')')?`, `split_once(',')?`, and `.parse().ok()?`.
```rust starter
fn parse_point(s: &str) -> Option<(f64, f64)> {
    let inner = &s[1..s.len() - 1];
    let parts: Vec<&str> = inner.split(',').collect();
    let x: f64 = parts[0].trim().parse().unwrap();
    let y: f64 = parts[1].trim().parse().unwrap();
    Some((x, y))
}
```
```rust solution
fn parse_point(s: &str) -> Option<(f64, f64)> {
    let inner = s.trim().strip_prefix('(')?.strip_suffix(')')?;
    let (a, b) = inner.split_once(',')?;
    let x = a.trim().parse::<f64>().ok()?;
    let y = b.trim().parse::<f64>().ok()?;
    Some((x, y))
}
```
```rust tests
fn main() {
    check_eq!(parse_point("(1.5, -2)"), Some((1.5, -2.0)));
    check_eq!(parse_point("  (0,0) "), Some((0.0, 0.0)));
    check_eq!(parse_point("(1e3 , 4.25)"), Some((1000.0, 4.25)));
    check_eq!(parse_point("1, 2"), None);
    check_eq!(parse_point("(1; 2)"), None);
    check_eq!(parse_point("(a, 2)"), None);
    check_eq!(parse_point(""), None);
    cm::done();
}
```
- **L2** Each `?` stops at the first missing piece: no parentheses, no result. The starter sliced off the first and last bytes blindly, which **panicked** on the empty string (`s.len() - 1` underflows) and accepted `"1, 2"`.
- **L3** `split_once` returns `None` when there's no comma; the starter indexed `parts[1]`, which panics instead.
- **L4–L5** `parse` returns a `Result`; `.ok()` turns it into an `Option` so that `?` can propagate failure. The starter's `unwrap()` panicked on `"a"`.
:::

## 9.3 match in depth

Patterns can take values apart at any depth:

```rust
#[derive(Debug)]
enum Message {
    Quit,
    Move { x: i32, y: i32 },
    Write(String),
    ChangeColor(u8, u8, u8),
}

fn describe(m: &Message) -> String {
    match m {
        Message::Quit => "quit".to_string(),
        Message::Move { x: 0, y: 0 } => "stay still".to_string(),           // literal fields
        Message::Move { x, y: 0 } => format!("move horizontally by {x}"),   // mixed
        Message::Move { x, y } if x == y => format!("move diagonally by {x}"),   // a guard
        Message::Move { .. } => "move somewhere".to_string(),               // ignore all fields
        Message::Write(text) if text.is_empty() => "write nothing".to_string(),
        Message::Write(text) => format!("write {} bytes", text.len()),
        Message::ChangeColor(r, _, _) if *r > 200 => "a reddish colour".to_string(),
        Message::ChangeColor(r, g, b) => format!("colour #{r:02x}{g:02x}{b:02x}"),
    }
}

fn main() {
    let msgs = [Message::Move { x: 0, y: 0 }, Message::Move { x: 5, y: 0 }, Message::Move { x: 3, y: 3 },
                Message::Move { x: 1, y: 2 }, Message::Write(String::from("hi")), Message::ChangeColor(250, 1, 2),
                Message::ChangeColor(16, 32, 48), Message::Quit];
    for m in &msgs {
        println!("{:<40} {}", format!("{m:?}"), describe(m));
    }

    // Bindings with @, ranges, nested tuples and slices:
    for n in [3, 15, 42, 200] {
        let label = match n {
            small @ 0..=9 => format!("small ({small})"),
            teen @ (13..=19) => format!("teen ({teen})"),
            n if n % 2 == 0 => format!("even ({n})"),
            _ => "other".to_string(),
        };
        println!("{label}");
    }
    let pairs = [(0, 1), (2, 0), (3, 4)];
    for &(a, b) in &pairs {
        match (a, b) {
            (0, y) => println!("on the y axis at {y}"),
            (x, 0) => println!("on the x axis at {x}"),
            _ => println!("({a}, {b})"),
        }
    }
    let v = [1, 2, 3, 4, 5];
    match v {
        [first, .., last] => println!("first {first}, last {last}"),
    }
    if let [head, rest @ ..] = &v[..] {
        println!("head {head}, rest {rest:?}");
    }
}
```

| Pattern | Matches |
|---|---|
| `5`, `'a'`, `"str"`, `true` | a literal |
| `1..=9`, `'a'..='z'` | an inclusive range |
| `a | b` | either pattern |
| `x` | anything, binding it to `x` |
| `_`, `..` | anything / the remaining fields or elements, without binding |
| `name @ pattern` | binds the whole value *and* checks the pattern |
| `Struct { field, .. }`, `Enum::Variant(a, b)`, `(a, b)`, `[a, b, rest @ ..]` | destructuring |
| `&x` | dereferences a reference (for `Copy` contents) |
| `ref x`, `ref mut x` | binds by reference instead of moving |

**Binding modes.** When you match on a *reference* (like `match m` with `m: &Message`), the bindings automatically become references too: `text` above is a `&String`, so nothing is moved out of the borrowed message. This is called *match ergonomics*.

:::quiz single
Matching `match &msg { Message::Write(text) => …, _ => … }`, what is the type of `text`?
- [ ] `String`, moved out of `msg`
- [x] `&String`
- [ ] `&str`
- [ ] `String`, cloned
> Matching through a reference binds by reference, so `msg` remains intact.
:::

:::quiz multi
Which patterns match the value `7u8`?
- [x] `1..=9`
- [x] `n @ 5..=10`
- [x] `x if x % 7 == 0`
- [ ] `0 | 2 | 4 | 6 | 8`
> A guard is checked only after the pattern itself has matched.
:::

:::exercise HTTP status lines
Write `fn status_text(code: u16) -> String` with one `match` using ranges, `|` and `@` bindings: 200 → `"200 OK"`, 201 → `"201 Created"`, 301 or 302 → `"3xx Redirect (301)"` style text with the actual code, 404 → `"404 Not Found"`, any other 400–499 → `"Client error 4xx"` with the actual code (e.g. `"Client error 418"`), 500–599 → `"Server error 5xx"` with the code, and anything else → `"Unknown 9xx"` with the code (e.g. `"Unknown 99"`).
```rust starter
fn status_text(code: u16) -> String {
    match code {
        200 => "200 OK".to_string(),
        201 => "201 Created".to_string(),
        400..=499 => format!("Client error {code}"),
        404 => "404 Not Found".to_string(),
        500..=599 => format!("Server error {code}"),
        _ => format!("Unknown {code}"),
    }
}
```
```rust solution
fn status_text(code: u16) -> String {
    match code {
        200 => "200 OK".to_string(),
        201 => "201 Created".to_string(),
        c @ (301 | 302) => format!("3xx Redirect ({c})"),
        404 => "404 Not Found".to_string(),
        c @ 400..=499 => format!("Client error {c}"),
        c @ 500..=599 => format!("Server error {c}"),
        c => format!("Unknown {c}"),
    }
}
```
```rust tests
fn main() {
    check_eq!(status_text(200), "200 OK");
    check_eq!(status_text(302), "3xx Redirect (302)");
    check_eq!(status_text(404), "404 Not Found");
    check_eq!(status_text(418), "Client error 418");
    check_eq!(status_text(503), "Server error 503");
    check_eq!(status_text(99), "Unknown 99");
    check_eq!(status_text(301), "3xx Redirect (301)");
    cm::done();
}
```
- **L5** `c @ (301 | 302)` checks the alternatives and binds the value that matched.
- **L6–L7** Order matters: arms are tried top to bottom, so the specific 404 must come **before** the 400–499 range. In the starter, 404 was unreachable (the compiler even warns about it) and printed "Client error 404". The starter also had no redirect arm.
- **L10** The final binding pattern catches everything else and names it.
:::

## 9.4 if let, let-else, while let and matches!

When you only care about one pattern, a full `match` is noisy. Rust has shorter forms:

```rust
fn parse_port(s: &str) -> Option<u16> {
    // let-else: bind the pattern, or run the else block, which must diverge (return, break, panic…)
    let Some(rest) = s.strip_prefix("port=") else {
        return None;
    };
    rest.parse().ok()
}

fn main() {
    let config = Some(8080);
    if let Some(port) = config {                        // one pattern
        println!("listening on {port}");
    } else {
        println!("no port configured");
    }

    let mut stack = vec![1, 2, 3];
    while let Some(top) = stack.pop() {                 // loop while the pattern matches
        print!("{top} ");
    }
    println!();

    let c = 'x';
    println!("{}", matches!(c, 'a'..='z' | 'A'..='Z'));  // pattern test as a bool
    println!("{:?} {:?}", parse_port("port=443"), parse_port("host=x"));

    if let Some(p) = config && p > 1024 {               // let chains (edition 2024)
        println!("{p} is an unprivileged port");
    }
}
```

`let … else` is particularly good for the "happy path" style: bind what you need at the top of a function and bail out early otherwise, without nesting the rest of the function inside an `if let`.

:::quiz single
What must the `else` block of a `let … else` statement do?
- [ ] Return a default value for the binding
- [x] Diverge: `return`, `break`, `continue`, or panic
- [ ] Nothing in particular
- [ ] Print an error
> After the statement, the bound variables must exist, so the `else` path can't continue normally.
:::

:::quiz multi
Which statements are true?
- [x] `while let Some(x) = stack.pop()` loops until the stack is empty
- [x] `matches!(v, Pattern)` evaluates to a `bool`
- [x] `if let` can have an `else` branch
- [ ] `if let` must cover every possible variant
> Exhaustiveness is required only for `match` (and for irrefutable `let`s).
:::

:::exercise A reverse-Polish calculator
Write `fn eval_rpn(expr: &str) -> Option<i64>` evaluating reverse-Polish notation, where operators follow their operands: `"3 4 + 2 *"` is (3 + 4) × 2 = 14. Tokens are separated by whitespace; operators are `+ - * /`. Use a `Vec<i64>` as a stack: numbers are pushed; an operator pops `b`, then `a`, and pushes `a op b`. Return `None` for an unknown token, too few operands, division by zero, overflow, or if the stack doesn't end with exactly one value. Use `let … else` for the pops.
```rust starter
fn eval_rpn(expr: &str) -> Option<i64> {
    let mut stack: Vec<i64> = Vec::new();
    for tok in expr.split_whitespace() {
        match tok {
            "+" | "-" | "*" | "/" => {
                let a = stack.pop().unwrap();
                let b = stack.pop().unwrap();
                stack.push(match tok {
                    "+" => a + b,
                    "-" => a - b,
                    "*" => a * b,
                    _ => a / b,
                });
            }
            n => stack.push(n.parse().unwrap()),
        }
    }
    stack.pop()
}
```
```rust solution
fn eval_rpn(expr: &str) -> Option<i64> {
    let mut stack: Vec<i64> = Vec::new();
    for tok in expr.split_whitespace() {
        if let Ok(n) = tok.parse::<i64>() {
            stack.push(n);
            continue;
        }
        let Some(b) = stack.pop() else { return None };
        let Some(a) = stack.pop() else { return None };
        let r = match tok {
            "+" => a.checked_add(b)?,
            "-" => a.checked_sub(b)?,
            "*" => a.checked_mul(b)?,
            "/" => a.checked_div(b)?,
            _ => return None,
        };
        stack.push(r);
    }
    match stack.as_slice() {
        [only] => Some(*only),
        _ => None,
    }
}
```
```rust tests
fn main() {
    check_eq!(eval_rpn("3 4 + 2 *"), Some(14));
    check_eq!(eval_rpn("10 2 -"), Some(8));
    check_eq!(eval_rpn("20 5 /"), Some(4));
    check_eq!(eval_rpn("5 1 2 + 4 * + 3 -"), Some(14));
    check_eq!(eval_rpn("1 +"), None);
    check_eq!(eval_rpn("4 0 /"), None);
    check_eq!(eval_rpn("1 2"), None);
    check_eq!(eval_rpn("2 x +"), None);
    check_eq!(eval_rpn("9223372036854775807 1 +"), None);
    cm::done();
}
```
- **L4–L7** Numbers are pushed. `if let Ok(n)` tries the parse and handles only success.
- **L8–L9** Pop the **right** operand first, then the left: for `"10 2 -"` the stack top is 2. The starter popped them in the wrong order, so `10 2 -` gave −8, and its `unwrap()` panicked when operands were missing.
- **L10–L16** `checked_*` return `None` on overflow and, for division, on division by zero; `?` propagates it. An unknown operator returns `None` from inside the `match`: `return` has type `!`, so it fits in any arm.
- **L19–L22** A slice pattern checks that exactly one value is left. The starter's `stack.pop()` returned 2 for `"1 2"`, silently ignoring the leftover 1.
:::

## 9.5 Modelling with enums: state machines

Enums shine when a value goes through **states**, each with its own data. Encode each state as a variant, carrying exactly the data that state needs, and write transitions as a function from (state, event) to the next state. Invalid combinations — a "connected" connection with no socket, a "failed" download with a progress bar — simply can't be represented.

```rust
#[derive(Debug)]
#[allow(dead_code)]   // the fields are only read through Debug printing
enum Download {
    Queued { url: String },
    Running { url: String, received: u64, total: u64 },
    Done { url: String, bytes: u64 },
    Failed { url: String, reason: String },
}

enum Event {
    Start(u64),          // total size
    Chunk(u64),
    Error(String),
}

fn next(state: Download, event: Event) -> Download {
    use Download::*;
    match (state, event) {
        (Queued { url }, Event::Start(total)) => Running { url, received: 0, total },
        (Running { url, received, total }, Event::Chunk(n)) => {
            let received = received + n;
            if received >= total { Done { url, bytes: received } } else { Running { url, received, total } }
        }
        (Running { url, .. } | Queued { url }, Event::Error(reason)) => Failed { url, reason },
        (s, _) => s,     // every other combination: ignore the event
    }
}

fn main() {
    let mut d = Download::Queued { url: "https://example.com/data.bin".into() };
    for e in [Event::Chunk(10), Event::Start(100), Event::Chunk(60), Event::Chunk(60)] {
        d = next(d, e);
        println!("{d:?}");
    }
    let failed = next(Download::Queued { url: "https://example.com/x".into() }, Event::Error("timeout".into()));
    println!("{failed:?}");
}
```

`next` takes the state **by value** and returns a new one, so the `url` string is moved from state to state — never cloned — and the old state can't be used by mistake. The or-pattern `Running { url, .. } | Queued { url }` handles two states at once, because both bind the same `url` variable.

:::quiz single
Why does `next` take `state: Download` by value instead of `&mut Download`?
- [ ] References to enums aren't allowed
- [x] So it can move the data (like `url`) from the old state into the new one without cloning
- [ ] Enums are always `Copy`
- [ ] For performance only
> With `&mut`, you'd need `mem::take`/`replace` to move fields out of the borrowed state.
:::

:::quiz multi
Which benefits come from modelling states as enum variants?
- [x] Each state carries only the data that's valid in that state
- [x] `match` forces every state to be considered
- [x] Adding a new state makes the compiler point at every `match` that must handle it
- [ ] The program uses less memory than with any other design
> The payload area is sized for the largest state; the win is correctness, not size.
:::

:::exercise A combination lock
Implement `fn step(state: Lock, input: Input) -> Lock` for a lock with code 4242: `enum Lock { Locked { failures: u8 }, Open, Blocked }` and `enum Input { Code(u16), Close }`. Rules: in `Locked`, the right code opens it (and resets failures); a wrong code increments `failures`, and the **third** consecutive failure blocks the lock permanently. `Close` on an `Open` lock gives `Locked { failures: 0 }`. Every other input leaves the state unchanged (`Blocked` stays blocked).
```rust starter
#[derive(Debug, PartialEq)]
enum Lock { Locked { failures: u8 }, Open, Blocked }
enum Input { Code(u16), Close }

fn step(state: Lock, input: Input) -> Lock {
    match (state, input) {
        (Lock::Locked { .. }, Input::Code(4242)) => Lock::Open,
        (Lock::Locked { failures }, Input::Code(_)) => Lock::Locked { failures: failures + 1 },
        (_, Input::Close) => Lock::Locked { failures: 0 },
        (s, _) => s,
    }
}
```
```rust solution
#[derive(Debug, PartialEq)]
enum Lock { Locked { failures: u8 }, Open, Blocked }
enum Input { Code(u16), Close }

fn step(state: Lock, input: Input) -> Lock {
    match (state, input) {
        (Lock::Locked { .. }, Input::Code(4242)) => Lock::Open,
        (Lock::Locked { failures }, Input::Code(_)) if failures + 1 >= 3 => Lock::Blocked,
        (Lock::Locked { failures }, Input::Code(_)) => Lock::Locked { failures: failures + 1 },
        (Lock::Open, Input::Close) => Lock::Locked { failures: 0 },
        (s, _) => s,
    }
}
```
```rust tests
fn run(inputs: Vec<Input>) -> Lock {
    let mut s = Lock::Locked { failures: 0 };
    for i in inputs { s = step(s, i); }
    s
}

fn main() {
    check_eq!(run(vec![Input::Code(4242)]), Lock::Open);
    check_eq!(run(vec![Input::Code(1), Input::Code(2)]), Lock::Locked { failures: 2 });
    check_eq!(run(vec![Input::Code(1), Input::Code(2), Input::Code(3)]), Lock::Blocked);
    check_eq!(run(vec![Input::Code(1), Input::Code(2), Input::Code(3), Input::Code(4242)]), Lock::Blocked);
    check_eq!(run(vec![Input::Code(1), Input::Code(4242), Input::Close]), Lock::Locked { failures: 0 });
    check_eq!(run(vec![Input::Code(1), Input::Code(2), Input::Code(3), Input::Close]), Lock::Blocked);
    cm::done();
}
```
- **L7** The right code opens a locked lock whatever the failure count.
- **L8** A guard: the third wrong code blocks. Guards let one pattern split into cases; the next arm handles the rest.
- **L9** Otherwise count the failure.
- **L10** Only an **open** lock can be closed. The starter's `(_, Input::Close)` also matched `Blocked`, so closing a blocked lock un-blocked it — exactly the kind of bug that matching on the full `(state, input)` pair makes easy to spot. It also never reached `Blocked` at all.
- **L11** Everything else keeps the current state.
:::

## 9.6 The complete pattern language, and states as a table

Many programs are a set of states and rules for moving between them: a connection, an order, a parser. An enum holds the state, one function holds the rules, and `match` on a **pair** (state, event) reads like a table:

```rust
#[derive(Debug, Clone, Copy, PartialEq)]
enum State { Idle, Connected { user: u32 }, Closed }

#[derive(Debug, Clone, Copy)]
enum Event { Login(u32), Logout, Shutdown }

fn next(state: State, event: Event) -> State {
    match (state, event) {
        (State::Closed, _) => State::Closed,                    // nothing leaves Closed
        (_, Event::Shutdown) => State::Closed,
        (State::Idle, Event::Login(user)) => State::Connected { user },
        (State::Connected { .. }, Event::Logout) => State::Idle,
        (unchanged, _) => unchanged,                            // everything else is ignored
    }
}

fn main() {
    let mut s = State::Idle;
    for e in [Event::Logout, Event::Login(7), Event::Login(8), Event::Logout, Event::Shutdown, Event::Login(9)] {
        let new = next(s, e);
        println!("{s:?} + {e:?} -> {new:?}");
        s = new;
    }
}
```

`user` exists only in the state in which somebody is logged in. A struct with a `connected: bool` and a `user: u32` would allow "not connected, but user 7", and some function would one day believe it.

**Every pattern on one page:**

| Pattern | Example | Matches |
|---|---|---|
| literal | `0`, `'a'`, `"yes"` | that value |
| range | `1..=9`, `'a'..='z'`, `10..` | a value inside |
| wildcard | `_` | anything, binds nothing |
| name | `x` | anything, and binds it |
| or | `1 \| 2 \| 3` | any of them |
| binding | `n @ 1..=9` | a value inside, and binds it |
| tuple, struct | `(0, y)`, `Point { x, .. }` | the parts |
| enum | `Some(x)` | that variant |
| slice | `[first, .., last]`, `[a, rest @ ..]` | by length and content |
| reference | `&x` | what's behind a reference |
| guard | `x if x > 0` | an extra condition |

Patterns also work outside `match`: in `let`, `if let`, `while let`, `let … else`, `for` and function parameters. In the 2024 edition you can chain conditions with `&&`:

```rust
fn main() {
    let input = "port=8080";
    if let Some((key, value)) = input.split_once('=')
        && key == "port"
        && let Ok(n) = value.parse::<u16>()
    {
        println!("port {n}");
    }
}
```

:::quiz single
In the `match` of `next`, what happens if the arm `(_, Event::Shutdown)` is moved below the last arm?
- [ ] Nothing changes
- [x] The compiler warns that it's unreachable, and shutdown no longer works
- [ ] It's a compile error
- [ ] The match becomes non-exhaustive
> Arms are tried from top to bottom. The catch-all arm would take every event first.
:::

:::exercise Strip comments
Write `fn strip(src: &str) -> String` that removes `//` comments (up to, but not including, the newline). Text inside double quotes must stay untouched, even if it contains `//`. Use an enum with the states `Code`, `Text` and `Comment`, and go through the characters once with a peekable iterator.
```rust starter
fn strip(src: &str) -> String {
    src.lines().map(|l| l.split("//").next().unwrap()).collect::<Vec<_>>().join("\n")
}
```
```rust solution
enum Mode { Code, Text, Comment }

fn strip(src: &str) -> String {
    let mut out = String::new();
    let mut mode = Mode::Code;
    let mut chars = src.chars().peekable();
    while let Some(c) = chars.next() {
        mode = match (mode, c) {
            (Mode::Code, '/') if chars.peek() == Some(&'/') => Mode::Comment,
            (Mode::Code, '"') => Mode::Text,
            (Mode::Text, '"') => Mode::Code,
            (Mode::Comment, '\n') => Mode::Code,
            (same, _) => same,
        };
        if !matches!(mode, Mode::Comment) {
            out.push(c);
        }
    }
    out
}
```
```rust tests
fn main() {
    check_eq!(strip("a // b\nc"), "a \nc");
    check_eq!(strip("let u = \"http://x\"; // link"), "let u = \"http://x\"; ");
    check_eq!(strip("a / b"), "a / b");
    check_eq!(strip("// \"quoted\nx"), "\nx");
    check_eq!(strip(""), "");
    cm::done();
}
```
- **L1** Three states, and it's always exactly one of them.
- **L8–L14** The rules as a table. The guard looks one character ahead, because a single `/` is a division.
- **L12** The newline ends the comment and is kept, since the mode is already `Code` when we get to L15.
- **L15–L17** Copy everything except comments. The starter cut the web address in half.
:::

## This module on one page

- Struct: all of these. Enum: one of these.
- `Option<T>` replaces null, and the compiler makes you handle `None`.
- `match` must be exhaustive. Avoid `_` for your own enums, so that a new variant shows you every place to update.
- `if let` for one case, `let … else` to leave early, `matches!` for a yes/no answer.
- `Option<&T>` and `Option<Box<T>>` need no extra space.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `match x { limit => … }` with a variable you meant to compare | a guard: `n if n == limit` |
| `unwrap()` on an `Option` that can be `None` | `match`, `?`, `unwrap_or` |
| Several `bool` fields that depend on each other | one enum |

## Module project: a symbolic differentiator

**Goal.** Represent algebraic expressions as a recursive enum, and implement — each as one `match` — evaluation, **symbolic differentiation** with respect to `x` (sum, product, quotient, power and chain rules, plus `sin`, `cos`, `exp`, `ln`), algebraic **simplification** (`0 + e → e`, `1 · e → e`, constant folding…), and **pretty-printing** with the minimal number of parentheses. A recursive enum needs `Box` to give each node a fixed size (Module 15 explains `Box`; here, `Box<Expr>` is simply "an `Expr` stored on the heap").

:::answer Full solution with line-by-line explanation
```rust
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
enum Expr {
    Num(f64),
    X,
    Add(Box<Expr>, Box<Expr>),
    Mul(Box<Expr>, Box<Expr>),
    Div(Box<Expr>, Box<Expr>),
    Pow(Box<Expr>, f64),
    Neg(Box<Expr>),
    Func(Fn1, Box<Expr>),
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Fn1 { Sin, Cos, Exp, Ln }

use Expr::*;

fn add(a: Expr, b: Expr) -> Expr { Add(Box::new(a), Box::new(b)) }
fn mul(a: Expr, b: Expr) -> Expr { Mul(Box::new(a), Box::new(b)) }
fn div(a: Expr, b: Expr) -> Expr { Div(Box::new(a), Box::new(b)) }
fn pow(a: Expr, n: f64) -> Expr { Pow(Box::new(a), n) }
fn neg(a: Expr) -> Expr { Neg(Box::new(a)) }
fn func(f: Fn1, a: Expr) -> Expr { Func(f, Box::new(a)) }

impl Expr {
    fn eval(&self, x: f64) -> f64 {
        match self {
            Num(v) => *v,
            X => x,
            Add(a, b) => a.eval(x) + b.eval(x),
            Mul(a, b) => a.eval(x) * b.eval(x),
            Div(a, b) => a.eval(x) / b.eval(x),
            Pow(a, n) => a.eval(x).powf(*n),
            Neg(a) => -a.eval(x),
            Func(f, a) => {
                let v = a.eval(x);
                match f {
                    Fn1::Sin => v.sin(),
                    Fn1::Cos => v.cos(),
                    Fn1::Exp => v.exp(),
                    Fn1::Ln => v.ln(),
                }
            }
        }
    }

    fn derive(&self) -> Expr {
        match self {
            Num(_) => Num(0.0),
            X => Num(1.0),
            Add(a, b) => add(a.derive(), b.derive()),
            Mul(a, b) => add(mul(a.derive(), (**b).clone()), mul((**a).clone(), b.derive())),
            Div(a, b) => div(
                add(mul(a.derive(), (**b).clone()), neg(mul((**a).clone(), b.derive()))),
                pow((**b).clone(), 2.0),
            ),
            Pow(a, n) => mul(mul(Num(*n), pow((**a).clone(), n - 1.0)), a.derive()),
            Neg(a) => neg(a.derive()),
            Func(f, a) => {
                let inner = (**a).clone();
                let outer = match f {
                    Fn1::Sin => func(Fn1::Cos, inner),
                    Fn1::Cos => neg(func(Fn1::Sin, inner)),
                    Fn1::Exp => func(Fn1::Exp, inner),
                    Fn1::Ln => div(Num(1.0), inner),
                };
                mul(outer, a.derive())
            }
        }
    }

    fn simplify(self) -> Expr {
        match self {
            Add(a, b) => match (a.simplify(), b.simplify()) {
                (Num(x), Num(y)) => Num(x + y),
                (Num(z), e) | (e, Num(z)) if z == 0.0 => e,
                (e, Neg(f)) if e == *f => Num(0.0),
                (a, b) => add(a, b),
            },
            Mul(a, b) => match (a.simplify(), b.simplify()) {
                (Num(x), Num(y)) => Num(x * y),
                (Num(z), _) | (_, Num(z)) if z == 0.0 => Num(0.0),
                (Num(o), e) | (e, Num(o)) if o == 1.0 => e,
                (Num(x), Mul(c, e)) if matches!(*c, Num(_)) => {
                    let Num(y) = *c else { unreachable!() };
                    mul(Num(x * y), *e)
                }
                (e, Num(k)) => mul(Num(k), e),
                (a, b) => mul(a, b),
            },
            Div(a, b) => match (a.simplify(), b.simplify()) {
                (Num(x), Num(y)) if y != 0.0 => Num(x / y),
                (e, Num(o)) if o == 1.0 => e,
                (a, b) => div(a, b),
            },
            Pow(a, n) => match (a.simplify(), n) {
                (_, n) if n == 0.0 => Num(1.0),
                (e, n) if n == 1.0 => e,
                (Num(x), n) => Num(x.powf(n)),
                (e, n) => pow(e, n),
            },
            Neg(a) => match a.simplify() {
                Num(x) => Num(-x),
                Neg(e) => *e,
                e => neg(e),
            },
            Func(f, a) => func(f, a.simplify()),
            leaf => leaf,
        }
    }

    fn precedence(&self) -> u8 {
        match self {
            Add(..) => 1,
            Mul(..) | Div(..) => 2,
            Neg(..) => 3,
            Pow(..) => 4,
            Num(v) if *v < 0.0 => 3,
            _ => 5,
        }
    }
}

impl fmt::Display for Expr {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        let wrap = |e: &Expr, min: u8, f: &mut fmt::Formatter| -> fmt::Result {
            if e.precedence() < min { write!(f, "({e})") } else { write!(f, "{e}") }
        };
        match self {
            Num(v) => write!(f, "{v}"),
            X => write!(f, "x"),
            Add(a, b) => match &**b {
                Neg(inner) => { wrap(a, 1, f)?; write!(f, " - ")?; wrap(inner, 2, f) }
                _ => { wrap(a, 1, f)?; write!(f, " + ")?; wrap(b, 1, f) }
            },
            Mul(a, b) => { wrap(a, 2, f)?; write!(f, "·")?; wrap(b, 3, f) }
            Div(a, b) => { wrap(a, 2, f)?; write!(f, "/")?; wrap(b, 3, f) }
            Pow(a, n) => { wrap(a, 5, f)?; write!(f, "^{n}") }
            Neg(a) => { write!(f, "-")?; wrap(a, 3, f) }
            Func(func, a) => {
                let name = match func { Fn1::Sin => "sin", Fn1::Cos => "cos", Fn1::Exp => "exp", Fn1::Ln => "ln" };
                write!(f, "{name}({a})")
            }
        }
    }
}

fn main() {
    let examples = vec![
        add(mul(Num(3.0), pow(X, 2.0)), mul(Num(2.0), X)),
        mul(X, func(Fn1::Sin, X)),
        div(func(Fn1::Ln, X), X),
        func(Fn1::Exp, mul(Num(-0.5), pow(X, 2.0))),
        pow(add(X, Num(1.0)), 3.0),
    ];
    let x0 = 1.3;
    for e in examples {
        let d = e.derive();
        let ds = d.clone().simplify();
        let h = 1e-6;
        let numeric = (e.eval(x0 + h) - e.eval(x0 - h)) / (2.0 * h);
        println!("f(x)  = {e}");
        println!("f'(x) = {ds}");
        println!("        f'({x0}) = {:.6}, central difference = {:.6}\n", ds.eval(x0), numeric);
        assert!((d.eval(x0) - ds.eval(x0)).abs() < 1e-9);
    }
}
```
- **L3–L13** The expression tree. `Box<Expr>` stores child nodes on the heap: without it, `Expr` would contain itself and have infinite size (error E0072).
- **L15–L16** The supported functions, a separate small `Copy` enum.
- **L18** `use Expr::*` brings the variants into scope, so we can write `Num(2.0)` instead of `Expr::Num(2.0)`.
- **L20–L25** Helper constructors hide the `Box::new` calls.
- **L28–L47** Evaluation is one `match`, recursing into children. Matching on `&self` binds `a` and `b` as `&Box<Expr>`, and method calls see through the box.
- **L49–L72** Differentiation, one arm per rule: constant → 0, x → 1, the sum rule, the product rule (a′b + ab′), the quotient rule ((a′b − ab′)/b²), the power rule with the chain rule (n·aⁿ⁻¹·a′), and the chain rule for functions (outer′(inner) · inner′). `(**b).clone()` goes through the reference and the box to clone the subtree, because the result needs its own copies.
- **L74–L112** Simplification takes `self` **by value** so the tree can be rebuilt by moving nodes instead of cloning them. Children are simplified first (bottom-up), then the pair is matched: constant folding, `e + 0 → e`, `e − e → 0`, `0 · e → 0`, `1 · e → e`, merging constant factors, and moving constants to the left so they combine. Or-patterns with a guard, like `(Num(z), e) | (e, Num(z)) if z == 0.0`, handle both orders in one arm.
- **L114–L123** Precedence levels drive the minimal parenthesisation. Negative numbers count as negations so that `x·(-1)` gets brackets.
- **L126–L148** `Display` prints infix notation. `wrap` adds brackets only when a child binds more loosely than its position requires; the right operand of `·` and `/` needs a higher level, because those operators aren't associative in the way they print. `a + (-b)` prints as `a - b`.
- **L151–L157** Five test functions.
- **L159–L168** For each: differentiate, simplify, then check the symbolic derivative against a numerical **central difference**, and assert that simplification didn't change the value. The simplifier is deliberately small — it doesn't reduce `1/x·x` to 1 or `-1·x` to `-x`; a full computer-algebra system needs canonical forms for that — but every derivative agrees with the numerical one.

Output:

```text
f(x)  = 3·x^2 + 2·x
f'(x) = 6·x + 2
        f'(1.3) = 9.800000, central difference = 9.800000

f(x)  = x·sin(x)
f'(x) = sin(x) + x·cos(x)
        f'(1.3) = 1.311307, central difference = 1.311307

f(x)  = ln(x)/x
f'(x) = (1/x·x - ln(x))/x^2
        f'(1.3) = 0.436471, central difference = 0.436471

f(x)  = exp(-0.5·x^2)
f'(x) = exp(-0.5·x^2)·(-1·x)
        f'(1.3) = -0.558425, central difference = -0.558425

f(x)  = (x + 1)^3
f'(x) = 3·(x + 1)^2
        f'(1.3) = 15.870000, central difference = 15.870000
```
:::

## Five books, one chapter

:::merge
all: Make impossible states impossible to write down, and let `match` check that you've covered the rest.
trpl | has two chapters: enums early on, and near the end every place and every form of pattern.
progrust | shows how enums are stored, then uses patterns to build a binary tree.
inaction | uses an enum as a connection's state machine for a hand-made HTTP request (section 9.6 here).
differ: *The Rust Book* separates enums from the full pattern syntax by thirteen chapters. Here the full table comes at once. Skim it now, and return when you need it.
:::

**Further reading on this topic**

:::books
effective | Items 1 and 3 | Making invalid states unrepresentable, and transforming `Option`
rbe | Enums; match | One small program per pattern
:::
