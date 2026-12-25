---
title: ★ Generics and Traits
part: Part III · Abstraction and Real Programs
focus: ★★★ Essential
time: 14 h
summary: Writing code once for many types. Generic functions, structs and enums, const generics, and monomorphisation (what generics compile to); defining and implementing traits, default methods, trait bounds, where clauses and impl Trait; implementing the standard traits by hand (Display, FromStr, PartialOrd, From) and the orphan rule; trait objects, vtables and dynamic dispatch; and associated types, operator overloading, supertraits and blanket implementations. Project: a trait-based ODE solver comparing Euler, midpoint and Runge-Kutta integrators.
tag: Write it once for many types, and say exactly which abilities you need.
first: 1,2,4
---

**Generics** let one function or type work with many types. **Traits** describe what a type can do — its capabilities — and generic code asks for exactly the capabilities it needs. Together they are Rust's answer to interfaces, templates and inheritance, with a crucial property: in the common case they cost **nothing** at run time.

:::start
plain: A trait is a job description: "can be printed", "can be compared". A generic function says which jobs it needs done, and any type that has those skills may apply.
can: write generic functions with the bounds they need
can: define and implement traits
can: choose between generics and trait objects
words: generic, trait, trait bound, monomorphisation, trait object, vtable, orphan rule, blanket implementation
:::

## 13.1 Generics and monomorphisation

```rust
fn largest<T: PartialOrd + Copy>(items: &[T]) -> Option<T> {   // T is a type parameter
    let mut best = *items.first()?;
    for &x in items {
        if x > best {
            best = x;
        }
    }
    Some(best)
}

#[derive(Debug, Clone, Copy)]
struct Pair<T> {                       // a generic struct
    a: T,
    b: T,
}

impl<T: PartialOrd + Copy> Pair<T> {   // methods for any T with these capabilities
    fn max(&self) -> T {
        if self.a > self.b { self.a } else { self.b }
    }
}

fn sum_all<const N: usize>(values: [i64; N]) -> i64 {   // a const generic: the array length
    let mut s = 0;
    for v in values {
        s += v;
    }
    s
}

fn main() {
    println!("{:?} {:?} {:?}", largest(&[3, 9, 2]), largest(&[1.5, -2.0]), largest(&['x', 'b']));
    println!("{:?}", largest::<u8>(&[]));
    let p = Pair { a: "pear", b: "apple" };
    println!("{}", p.max());
    println!("{} {}", sum_all([1, 2, 3]), sum_all([10; 8]));
}
```

The bounds `T: PartialOrd + Copy` are the contract: inside `largest`, you may only use what those traits provide (`>` and copying). Without the bound, `x > best` wouldn't compile, because not every type can be compared.

**Monomorphisation.** The compiler generates a separate copy of a generic function for each concrete type it's used with: `largest::<i32>`, `largest::<f64>`, `largest::<char>`. Each copy is optimised for its type, as if you'd written it by hand. The cost is compile time and binary size, never run time.

:::figure Monomorphisation: one generic definition, one specialised machine-code copy per type actually used
<svg class="dg" viewBox="0 0 680 170" width="680" role="img">
<defs><marker id="ah131" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxa" x="20" y="60" width="230" height="44" rx="6"/><text x="135" y="80" text-anchor="middle">fn largest&lt;T: PartialOrd + Copy&gt;</text><text x="135" y="96" text-anchor="middle">(source, written once)</text>
<rect class="boxg" x="400" y="14" width="260" height="34" rx="4"/><text x="530" y="35" text-anchor="middle">largest::&lt;i32&gt;   (cmp on registers)</text>
<rect class="boxg" x="400" y="66" width="260" height="34" rx="4"/><text x="530" y="87" text-anchor="middle">largest::&lt;f64&gt;   (float compare)</text>
<rect class="boxg" x="400" y="118" width="260" height="34" rx="4"/><text x="530" y="139" text-anchor="middle">largest::&lt;char&gt;  (u32 compare)</text>
</g>
<line class="lnA" x1="250" y1="76" x2="396" y2="32" marker-end="url(#ah131)"/>
<line class="lnA" x1="250" y1="82" x2="396" y2="83" marker-end="url(#ah131)"/>
<line class="lnA" x1="250" y1="88" x2="396" y2="134" marker-end="url(#ah131)"/>
<text x="270" y="160" class="sm t-mut">compile time</text>
</svg>
:::

:::quiz single
What does the compiler produce for a generic function called with `i32` and with `f64`?
- [ ] One function that checks the type at run time
- [x] Two separate, specialised functions
- [ ] One function working on boxed values
- [ ] Nothing until the program runs
> That's monomorphisation: zero-cost at run time, paid for in compile time and code size.
:::

:::quiz multi
Which statements about generics are true?
- [x] A generic function can only use operations granted by its trait bounds
- [x] Structs and enums can be generic (`Vec<T>`, `Option<T>`)
- [x] `const N: usize` lets a function be generic over array lengths
- [ ] Generic code is slower than the same code written for one type
> After monomorphisation, there is no difference.
:::

:::exercise The most common element
Write `fn most_common<T: PartialEq + Copy>(items: &[T]) -> Option<(T, usize)>` returning the element that occurs most often and its count (the one that appears **first** in the slice, if several tie), or `None` for an empty slice. `T` only offers `==` and copying — no hashing or ordering — so count by comparing (O(n²) is fine here).
```rust starter
fn most_common<T: PartialEq + Copy>(items: &[T]) -> Option<(T, usize)> {
    let first = *items.first()?;
    let count = items.iter().filter(|&&x| x == first).count();
    Some((first, count))
}
```
```rust solution
fn most_common<T: PartialEq + Copy>(items: &[T]) -> Option<(T, usize)> {
    let mut best: Option<(T, usize)> = None;
    for &candidate in items {
        let count = items.iter().filter(|&&x| x == candidate).count();
        match best {
            Some((_, c)) if c >= count => {}
            _ => best = Some((candidate, count)),
        }
    }
    best
}
```
```rust tests
#[derive(Debug, Clone, Copy, PartialEq)]
enum Coin { Heads, Tails }

fn main() {
    check_eq!(most_common(&[3, 1, 3, 2, 1, 3]), Some((3, 3)));
    check_eq!(most_common(&['a', 'b', 'b', 'a']), Some(('a', 2)));
    check_eq!(most_common(&[Coin::Tails, Coin::Heads, Coin::Heads]), Some((Coin::Heads, 2)));
    check_eq!(most_common::<f64>(&[]), None);
    check_eq!(most_common(&[0.5, 0.25, 0.25]), Some((0.25, 2)));
    cm::done();
}
```
- **L1** The bounds are exactly what the body uses: `==` (from `PartialEq`) and copying elements out (from `Copy`). That's why it works for integers, chars, floats and the test's own `Coin` enum.
- **L3–L4** Count each candidate's occurrences. The starter only counted the first element.
- **L5–L8** Replace the best only on a strictly higher count, so ties keep the earlier element.
:::

## 13.2 Defining and implementing traits

A **trait** is a set of method signatures (and optionally default implementations) that types can implement:

```rust
trait Summary {
    fn author(&self) -> String;                      // required

    fn summarize(&self) -> String {                  // provided: a default implementation
        format!("(read more from {}...)", self.author())
    }
}

struct Article { title: String, by: String }
struct Post { user: String, text: String }

impl Summary for Article {
    fn author(&self) -> String { self.by.clone() }
    fn summarize(&self) -> String {                  // overrides the default
        format!("{}, by {}", self.title, self.by)
    }
}

impl Summary for Post {
    fn author(&self) -> String { format!("@{} ({} chars)", self.user, self.text.len()) }   // keeps the default summarize
}

fn notify(item: &impl Summary) {                     // "any type that implements Summary"
    println!("breaking: {}", item.summarize());
}

fn notify_all<T>(items: &[T]) where T: Summary {    // the same idea, with a where clause
    for i in items {
        notify(i);
    }
}

fn make_post() -> impl Summary {                     // return "some type that implements Summary"
    Post { user: "ferris".into(), text: "hello".into() }
}

fn main() {
    let a = Article { title: "Rust 2024".into(), by: "Ana".into() };
    notify(&a);
    notify(&make_post());
    notify_all(&[Post { user: "a".into(), text: "x".into() }, Post { user: "b".into(), text: "y".into() }]);
    let p = make_post();
    println!("{}", p.author());
}
```

| Syntax | Meaning |
|---|---|
| `fn f(x: &impl Trait)` | shorthand for a generic parameter with a bound |
| `fn f<T: Trait>(x: &T)` | the same, with a named type parameter |
| `fn f<T>(x: &T) where T: Trait + Other` | long bounds moved to a `where` clause |
| `fn f() -> impl Trait` | returns one concrete type, whose name the caller doesn't see |
| `T: A + B` | `T` must implement both |

`impl Trait` in return position is how functions return closures and iterators (Module 14), whose types can't be written out. It must still be a **single** concrete type: an `if` that returns a `Post` in one branch and an `Article` in the other doesn't compile — that needs a trait object (§13.4).

:::quiz single
What does `fn f() -> impl Display` promise the caller?
- [ ] It returns a different type each time
- [x] It returns one specific type that implements `Display`, without naming it
- [ ] It returns a `Box<dyn Display>`
- [ ] It returns a `String`
> The concrete type is fixed at compile time; only its name is hidden.
:::

:::quiz multi
Which statements about traits are true?
- [x] A trait can provide default method implementations
- [x] An implementation can override a default method
- [x] Default methods can call the trait's required methods
- [ ] A type can implement only one trait
> Types usually implement many traits: `String` implements dozens.
:::

:::exercise A trait with a default method
The tests define `trait Shape { fn area(&self) -> f64; fn name(&self) -> String; fn describe(&self) -> String { format!("{} with area {:.2}", self.name(), self.area()) } }`. Implement it for `struct Circle { r: f64 }` (name `"circle"`) and `struct Square { side: f64 }` (name `"square"`, and override `describe` to also print the side: `"square of side 2 with area 4.00"`). Then write `fn total_area<T: Shape>(shapes: &[T]) -> f64`.
```rust starter
struct Circle { r: f64 }
struct Square { side: f64 }

impl Shape for Circle {
    fn area(&self) -> f64 { self.r * self.r }
    fn name(&self) -> String { "circle".to_string() }
}

impl Shape for Square {
    fn area(&self) -> f64 { self.side * self.side }
    fn name(&self) -> String { "square".to_string() }
}

fn total_area<T: Shape>(shapes: &[T]) -> f64 {
    shapes.iter().map(|s| s.area()).sum()
}
```
```rust solution
struct Circle { r: f64 }
struct Square { side: f64 }

impl Shape for Circle {
    fn area(&self) -> f64 {
        std::f64::consts::PI * self.r * self.r
    }
    fn name(&self) -> String {
        "circle".to_string()
    }
}

impl Shape for Square {
    fn area(&self) -> f64 {
        self.side * self.side
    }
    fn name(&self) -> String {
        "square".to_string()
    }
    fn describe(&self) -> String {
        format!("square of side {} with area {:.2}", self.side, self.area())
    }
}

fn total_area<T: Shape>(shapes: &[T]) -> f64 {
    shapes.iter().map(|s| s.area()).sum()
}
```
```rust tests
trait Shape {
    fn area(&self) -> f64;
    fn name(&self) -> String;
    fn describe(&self) -> String { format!("{} with area {:.2}", self.name(), self.area()) }
}

fn main() {
    check_eq!(Circle { r: 1.0 }.describe(), "circle with area 3.14");
    check_eq!(Square { side: 2.0 }.describe(), "square of side 2 with area 4.00");
    check_approx!(total_area(&[Square { side: 1.0 }, Square { side: 3.0 }]), 10.0, 1e-12);
    check_approx!(total_area(&[Circle { r: 2.0 }]), 4.0 * std::f64::consts::PI, 1e-12);
    cm::done();
}
```
- **L4–L11** `Circle` implements the two required methods and inherits the default `describe`. The starter forgot π in the circle's area.
- **L13–L23** `Square` also overrides `describe`; inside it, `self.area()` calls `Square`'s own `area`. The starter didn't override it, so the side was missing from the text.
- **L25–L27** A generic function that works on a slice of any one shape type. (A slice mixing circles and squares needs trait objects, next section but one.)
:::

## 13.3 Implementing standard traits

Most of the standard library is built on traits, and implementing the right ones makes your types work with everything else:

| Trait | Enables | Derive? |
|---|---|---|
| `Debug` | `{:?}` | yes |
| `Display` | `{}`, `.to_string()` | no: you decide the user-facing format |
| `Clone`, `Copy` | `.clone()`, implicit copies | yes |
| `PartialEq`, `Eq`, `PartialOrd`, `Ord`, `Hash` | comparisons, sorting, map keys | yes (field-wise) |
| `Default` | `T::default()`, `..Default::default()` | yes |
| `From<T>` / `Into<T>` | conversions, `?` error conversion | no |
| `FromStr` | `"…".parse::<T>()` | no |
| `AsRef<T>`, `Borrow<T>` | cheap reference conversions | no |
| `Iterator`, `IntoIterator` | `for` loops, adapters (Module 14) | no |
| `Drop` | custom cleanup (Module 15) | no |

```rust
use std::cmp::Ordering;
use std::fmt;
use std::str::FromStr;

#[derive(Debug, Clone, Copy, PartialEq)]
struct Celsius(f64);

impl fmt::Display for Celsius {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{:.1}°C", self.0)
    }
}

impl From<f64> for Celsius {            // implementing From gives you Into for free
    fn from(v: f64) -> Self { Celsius(v) }
}

impl FromStr for Celsius {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let num = s.trim().trim_end_matches("°C").trim_end_matches('C');
        num.parse::<f64>().map(Celsius).map_err(|e| format!("{s:?}: {e}"))
    }
}

impl PartialOrd for Celsius {           // hand-written ordering
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        self.0.partial_cmp(&other.0)
    }
}

fn main() {
    let a: Celsius = 21.5.into();
    let b: Celsius = "18C".parse().unwrap();
    println!("{a} vs {b}: warmer is {}", if a > b { a } else { b });
    println!("{:?}", "warm".parse::<Celsius>());
    let mut temps = vec![a, b, Celsius(30.0)];
    temps.sort_by(|x, y| x.partial_cmp(y).unwrap());
    let labels: Vec<String> = temps.iter().map(|t| t.to_string()).collect();
    println!("{}", labels.join(" < "));
}
```

**The orphan rule.** You may implement a trait for a type only if the trait **or** the type is defined in your crate. You can implement `Display` for your `Celsius`, or your own trait for `Vec<i32>`, but not `Display` for `Vec<i32>`. This keeps two crates from providing conflicting implementations. The workaround is a **newtype**: `struct Readings(Vec<f64>)` is your type, so you can implement anything for it.

:::quiz single
Which implementation does the orphan rule forbid in your crate?
- [ ] `impl Display for MyType`
- [ ] `impl MyTrait for String`
- [x] `impl Display for Vec<u8>`
- [ ] `impl From<u8> for MyType`
> Both `Display` and `Vec` are foreign to your crate. Wrap the vector in a newtype instead.
:::

:::quiz multi
Which statements are true?
- [x] Implementing `From<A> for B` also gives `Into<B> for A`
- [x] `"text".parse::<T>()` works for any `T: FromStr`
- [x] `Display` can't be derived
- [ ] `Display` and `Debug` must produce the same text
> `Debug` is for programmers; `Display` is the polished, user-facing form.
:::

:::exercise Parse and print colours
Implement `Display` and `FromStr` for `#[derive(Debug, PartialEq)] struct Rgb(u8, u8, u8)`. The text form is `#rrggbb` in lower-case hex (`Rgb(255, 136, 0)` displays as `#ff8800`). Parsing accepts `#rrggbb` (either case) and the short form `#rgb`, where each digit is doubled (`#f80` = `#ff8800`). Any other input is an `Err(String)`. Parse hex with `u8::from_str_radix(s, 16)`.
```rust starter
use std::fmt;
use std::str::FromStr;

#[derive(Debug, PartialEq)]
struct Rgb(u8, u8, u8);

impl fmt::Display for Rgb {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "#{:x}{:x}{:x}", self.0, self.1, self.2)
    }
}

impl FromStr for Rgb {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let h = s.trim_start_matches('#');
        let p = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).map_err(|e| e.to_string());
        Ok(Rgb(p(0)?, p(2)?, p(4)?))
    }
}
```
```rust solution
use std::fmt;
use std::str::FromStr;

#[derive(Debug, PartialEq)]
struct Rgb(u8, u8, u8);

impl fmt::Display for Rgb {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "#{:02x}{:02x}{:02x}", self.0, self.1, self.2)
    }
}

impl FromStr for Rgb {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let hex = s.strip_prefix('#').ok_or_else(|| format!("{s:?} must start with #"))?;
        if !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(format!("{s:?} contains a non-hex digit"));
        }
        let digit = |i: usize, len: usize| -> Result<u8, String> {
            let v = u8::from_str_radix(&hex[i..i + len], 16).map_err(|e| e.to_string())?;
            Ok(if len == 1 { v * 17 } else { v })
        };
        match hex.len() {
            6 => Ok(Rgb(digit(0, 2)?, digit(2, 2)?, digit(4, 2)?)),
            3 => Ok(Rgb(digit(0, 1)?, digit(1, 1)?, digit(2, 1)?)),
            n => Err(format!("{s:?} has {n} hex digits, expected 3 or 6")),
        }
    }
}
```
```rust tests
fn main() {
    check_eq!(Rgb(255, 136, 0).to_string(), "#ff8800");
    check_eq!(Rgb(1, 2, 3).to_string(), "#010203");
    check_eq!("#FF8800".parse::<Rgb>(), Ok(Rgb(255, 136, 0)));
    check_eq!("#f80".parse::<Rgb>(), Ok(Rgb(255, 136, 0)));
    check!("ff8800".parse::<Rgb>().is_err());
    check!("#ff88".parse::<Rgb>().is_err());
    check!("#gg8800".parse::<Rgb>().is_err());
    check!("#é12".parse::<Rgb>().is_err());
    let c: Rgb = "#123456".parse().unwrap();
    check_eq!(c.to_string().parse::<Rgb>(), Ok(c));
    cm::done();
}
```
- **L9** `{:02x}` zero-pads each component to two hex digits; the starter printed `Rgb(1, 2, 3)` as `#123`, which reads back as a different colour.
- **L16** The `#` is required: `strip_prefix` plus `ok_or_else` produces a descriptive error.
- **L17–L19** Validating the characters first also guarantees that every byte index below is a char boundary — the starter **panicked** on `"#é12"` (slicing inside `é`) and on short inputs like `"#ff88"` (slicing past the end).
- **L20–L23** One closure parses a 1- or 2-digit component; a single hex digit `v` expands to `vv`, which is `v × 17` (`0xf` × 17 = `0xff`).
- **L24–L28** Dispatch on the length, rejecting everything else.
:::

## 13.4 Trait objects and dynamic dispatch

Generics need the concrete type at compile time. When you need a **collection of different types** that share a trait, or a type chosen at run time, use a **trait object**: `dyn Trait` behind a pointer (`&dyn Trait`, `Box<dyn Trait>`, `Rc<dyn Trait>`).

```rust
trait Widget {
    fn draw(&self) -> String;
    fn width(&self) -> usize { self.draw().chars().count() }
}

struct Label(String);
struct Button { text: String, pressed: bool }

impl Widget for Label {
    fn draw(&self) -> String { self.0.clone() }
}
impl Widget for Button {
    fn draw(&self) -> String {
        if self.pressed { format!("[*{}*]", self.text) } else { format!("[ {} ]", self.text) }
    }
}

fn main() {
    let ui: Vec<Box<dyn Widget>> = vec![                       // different types, one Vec
        Box::new(Label("Name:".into())),
        Box::new(Button { text: "OK".into(), pressed: false }),
        Box::new(Button { text: "Cancel".into(), pressed: true }),
    ];
    let line: Vec<String> = ui.iter().map(|w| w.draw()).collect();
    println!("{}", line.join(" "));
    let total: usize = ui.iter().map(|w| w.width()).sum();
    println!("total width {total}");
    println!("&dyn Widget is {} bytes, &Label is {} bytes",
             std::mem::size_of::<&dyn Widget>(), std::mem::size_of::<&Label>());
}
```

A trait-object pointer is a **fat pointer**: a pointer to the data plus a pointer to a **vtable**, a table of function pointers for that concrete type's implementation. A call like `w.draw()` loads the function's address from the vtable and calls it — **dynamic dispatch**.

:::figure &dyn Widget is two pointers: one to the value, one to the vtable of its concrete type. The vtable also records the type's size, alignment and destructor
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<defs><marker id="ah132" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<text x="20" y="22" class="b">Box&lt;dyn Widget&gt;</text>
<rect class="boxa" x="20" y="34" width="100" height="32"/><text x="70" y="55" text-anchor="middle">data ptr</text>
<rect class="boxa" x="120" y="34" width="100" height="32"/><text x="170" y="55" text-anchor="middle">vtable ptr</text>
<text x="300" y="22" class="b">heap: the Button</text>
<rect class="boxg" x="300" y="34" width="200" height="32"/><text x="400" y="55" text-anchor="middle">text: String | pressed</text>
<text x="300" y="108" class="b">vtable for Button as Widget (static)</text>
<rect class="box" x="300" y="120" width="200" height="22"/><text x="400" y="136" text-anchor="middle">drop_in_place::&lt;Button&gt;</text>
<rect class="box" x="300" y="142" width="200" height="22"/><text x="400" y="158" text-anchor="middle">size 32, align 8</text>
<rect class="boxg" x="300" y="164" width="200" height="22"/><text x="400" y="180" text-anchor="middle">&lt;Button as Widget&gt;::draw</text>
<rect class="boxg" x="500" y="164" width="160" height="22"/><text x="580" y="180" text-anchor="middle">…::width (default)</text>
</g>
<line class="lnA" x1="120" y1="50" x2="296" y2="50" marker-end="url(#ah132)"/>
<path class="lnA" d="M170,66 C170,130 250,130 296,130" fill="none" marker-end="url(#ah132)"/>
</svg>
:::

| | Generics (`impl Trait`, `<T: Trait>`) | Trait objects (`dyn Trait`) |
|---|---|---|
| Dispatch | static: resolved at compile time | dynamic: through the vtable |
| Cost per call | none; can be inlined | an indirect call; no inlining |
| Code size | a copy per type | one copy |
| Mixed types in one collection | no | yes |
| Type known at compile time | required | not required (plugins, config-driven choices) |

Not every trait can be used as `dyn Trait`. A trait is **dyn-compatible** (formerly "object safe") only if its methods can be called through a vtable: no generic methods, no methods returning `Self` by value, no associated constants, among other rules. `Clone` isn't dyn-compatible, for example, because `clone` returns `Self`.

:::quiz single
How large is a `&dyn Widget` on a 64-bit machine?
- [ ] 8 bytes
- [x] 16 bytes: a data pointer and a vtable pointer
- [ ] The size of the concrete type
- [ ] 24 bytes
> `&[T]` and `&str` are also fat pointers, with a length instead of a vtable.
:::

:::quiz multi
When is `Vec<Box<dyn Trait>>` the right choice over a generic `Vec<T>`?
- [x] When the vector must hold several different concrete types
- [x] When the concrete type is chosen at run time, e.g. from a configuration file
- [ ] When every element has the same type and maximum speed matters
- [x] When you want to reduce code size from many monomorphised copies
> For a single known type, generics are faster and simpler.
:::

:::exercise Render a toolbar of mixed widgets
The tests define `trait Widget { fn render(&self) -> String; fn enabled(&self) -> bool { true } }`. Implement it for `struct Icon(char)` (renders as the character) and `struct Text { s: String, greyed: bool }` (renders as `s`; `enabled` returns `!greyed`). Then write `fn toolbar(items: &[Box<dyn Widget>]) -> String` that renders the **enabled** widgets only, joined with `" | "`.
```rust starter
struct Icon(char);
struct Text { s: String, greyed: bool }

impl Widget for Icon {
    fn render(&self) -> String { self.0.to_string() }
}

impl Widget for Text {
    fn render(&self) -> String { self.s.clone() }
}

fn toolbar(items: &[Box<dyn Widget>]) -> String {
    items.iter().map(|w| w.render()).collect::<Vec<_>>().join(" | ")
}
```
```rust solution
struct Icon(char);
struct Text { s: String, greyed: bool }

impl Widget for Icon {
    fn render(&self) -> String {
        self.0.to_string()
    }
}

impl Widget for Text {
    fn render(&self) -> String {
        self.s.clone()
    }
    fn enabled(&self) -> bool {
        !self.greyed
    }
}

fn toolbar(items: &[Box<dyn Widget>]) -> String {
    items
        .iter()
        .filter(|w| w.enabled())
        .map(|w| w.render())
        .collect::<Vec<_>>()
        .join(" | ")
}
```
```rust tests
trait Widget {
    fn render(&self) -> String;
    fn enabled(&self) -> bool { true }
}

fn main() {
    let items: Vec<Box<dyn Widget>> = vec![
        Box::new(Icon('★')),
        Box::new(Text { s: "Save".into(), greyed: false }),
        Box::new(Text { s: "Undo".into(), greyed: true }),
        Box::new(Icon('⚙')),
    ];
    check_eq!(toolbar(&items), "★ | Save | ⚙");
    check_eq!(toolbar(&[]), "");
    let only_grey: Vec<Box<dyn Widget>> = vec![Box::new(Text { s: "x".into(), greyed: true })];
    check_eq!(toolbar(&only_grey), "");
    cm::done();
}
```
- **L4–L8** `Icon` relies on the default `enabled`, which returns `true`.
- **L10–L17** `Text` overrides it. The starter didn't, so greyed-out items appeared. Overriding a default method also replaces the vtable entry, so the right version is called through `dyn Widget`.
- **L19–L26** Each `w` is a `&Box<dyn Widget>`; method calls go through the box and the vtable. The starter didn't filter at all.
:::

## 13.5 Associated types, operators and blanket implementations

A trait can have **associated types**, which an implementation fixes: `Iterator` has `type Item`, `Add` has `type Output`. Operators in Rust are traits from `std::ops` — `Add` for `+`, `Mul` for `*`, `Neg` for unary `-`, `Index` for `v[i]`, `AddAssign` for `+=` — so implementing them overloads the operator:

```rust
use std::ops::{Add, Index, Mul, Neg};

#[derive(Debug, Clone, Copy, PartialEq)]
struct V2 { x: f64, y: f64 }

impl Add for V2 {
    type Output = V2;                                   // associated type
    fn add(self, o: V2) -> V2 { V2 { x: self.x + o.x, y: self.y + o.y } }
}
impl Mul<f64> for V2 {                                  // V2 * f64
    type Output = V2;
    fn mul(self, k: f64) -> V2 { V2 { x: self.x * k, y: self.y * k } }
}
impl Mul<V2> for f64 {                                  // f64 * V2: allowed, V2 is ours
    type Output = V2;
    fn mul(self, v: V2) -> V2 { v * self }
}
impl Neg for V2 {
    type Output = V2;
    fn neg(self) -> V2 { V2 { x: -self.x, y: -self.y } }
}
impl Index<usize> for V2 {
    type Output = f64;
    fn index(&self, i: usize) -> &f64 {
        match i { 0 => &self.x, 1 => &self.y, _ => panic!("V2 index {i} out of range") }
    }
}

// A supertrait: anything Describe must also be Display.
trait Describe: std::fmt::Display {
    fn describe(&self) -> String { format!("<<{self}>>") }
}
// A blanket implementation: EVERY Display type gets Describe.
impl<T: std::fmt::Display> Describe for T {}

fn main() {
    let a = V2 { x: 1.0, y: 2.0 };
    let b = V2 { x: 0.5, y: -1.0 };
    println!("{:?} {:?} {:?} {}", a + b, 2.0 * a, -b, a[1]);
    println!("{} {}", 42.describe(), "hi".describe());
}
```

**Blanket implementations** like `impl<T: Display> Describe for T` implement a trait for every type that meets a bound. The standard library uses them everywhere: `impl<T: Display> ToString for T` is why every displayable type has `.to_string()`, and `impl<T, U: From<T>> Into<U> for T` is why implementing `From` gives you `Into`.

:::quiz single
Which trait must you implement so that `matrix[(1, 2)]` works?
- [ ] `Mul`
- [x] `Index<(usize, usize)>`
- [ ] `Deref`
- [ ] `AsRef`
> `Index<Idx>` is generic over the index type, so a tuple of two `usize`s is allowed. `IndexMut` adds `matrix[(1, 2)] = x`.
:::

:::quiz multi
Which statements are true?
- [x] `type Output` in `Add` is an associated type chosen by each implementation
- [x] `.to_string()` exists for every `Display` type thanks to a blanket impl
- [x] `trait A: B` means every type implementing `A` must also implement `B`
- [ ] Operator overloading requires unsafe code
> Operators are ordinary trait methods.
:::

:::exercise A 2×2 matrix type
Implement, for `#[derive(Debug, Clone, Copy, PartialEq)] struct M2([[i64; 2]; 2])`: `Mul<M2>` (matrix product), `Index<(usize, usize)>` (row, column), and a method `fn pow(self, n: u32) -> M2` using fast exponentiation by squaring (identity for `n = 0`). The tests compute Fibonacci numbers from `[[1, 1], [1, 0]]ⁿ`.
```rust starter
use std::ops::{Index, Mul};

#[derive(Debug, Clone, Copy, PartialEq)]
struct M2([[i64; 2]; 2]);

impl Mul for M2 {
    type Output = M2;
    fn mul(self, o: M2) -> M2 {
        let a = self.0;
        let b = o.0;
        M2([[a[0][0] * b[0][0], a[0][1] * b[0][1]], [a[1][0] * b[1][0], a[1][1] * b[1][1]]])
    }
}

impl Index<(usize, usize)> for M2 {
    type Output = i64;
    fn index(&self, (r, c): (usize, usize)) -> &i64 { &self.0[r][c] }
}

impl M2 {
    fn pow(self, n: u32) -> M2 {
        let mut result = self;
        for _ in 1..n { result = result * self; }
        result
    }
}
```
```rust solution
use std::ops::{Index, Mul};

#[derive(Debug, Clone, Copy, PartialEq)]
struct M2([[i64; 2]; 2]);

impl Mul for M2 {
    type Output = M2;
    fn mul(self, o: M2) -> M2 {
        let (a, b) = (self.0, o.0);
        let mut c = [[0; 2]; 2];
        for r in 0..2 {
            for k in 0..2 {
                for j in 0..2 {
                    c[r][j] += a[r][k] * b[k][j];
                }
            }
        }
        M2(c)
    }
}

impl Index<(usize, usize)> for M2 {
    type Output = i64;
    fn index(&self, (r, c): (usize, usize)) -> &i64 {
        &self.0[r][c]
    }
}

impl M2 {
    const IDENTITY: M2 = M2([[1, 0], [0, 1]]);

    fn pow(self, mut n: u32) -> M2 {
        let mut base = self;
        let mut result = M2::IDENTITY;
        while n > 0 {
            if n & 1 == 1 {
                result = result * base;
            }
            n >>= 1;
            if n > 0 {
                base = base * base;
            }
        }
        result
    }
}
```
```rust tests
fn main() {
    let a = M2([[1, 2], [3, 4]]);
    let b = M2([[5, 6], [7, 8]]);
    check_eq!(a * b, M2([[19, 22], [43, 50]]));
    check_eq!((a * b)[(1, 0)], 43);
    let fib = M2([[1, 1], [1, 0]]);
    check_eq!(fib.pow(0), M2([[1, 0], [0, 1]]));
    check_eq!(fib.pow(10)[(0, 1)], 55);
    check_eq!(fib.pow(90)[(0, 1)], 2880067194370816120);
    cm::done();
}
```
- **L6–L20** The real matrix product: `c[r][j] = Σₖ a[r][k] · b[k][j]`. The starter multiplied element by element, which isn't matrix multiplication.
- **L22–L27** Indexing with a tuple, destructured directly in the parameter list. `Index` returns a **reference** to the element, which is why the signature is `-> &i64`.
- **L30** An associated constant holds the identity matrix.
- **L32–L45** Exponentiation by squaring: for each bit of `n`, multiply the current power of the base into the result when the bit is set, then square the base — O(log n) multiplications. Squaring only while bits remain avoids computing one power too many, which for n = 90 would overflow `i64`. The starter did n − 1 multiplications and returned `self` instead of the identity for `n = 0`. The 90th Fibonacci number needs only 7 squarings.
:::

## 13.6 The utility traits everybody expects

A type feels at home in Rust when it implements the small standard traits. Each unlocks something for the people who use it:

| Trait | Question it answers | What it unlocks |
|---|---|---|
| `Debug` | how do I print it for a programmer? | `{:?}`, `dbg!`, `assert_eq!` |
| `Clone`, `Copy` | may I duplicate it? | `.clone()`, implicit copies |
| `Default` | what's an empty one? | `..Default::default()`, `mem::take`, `or_default()` |
| `PartialEq`, `Eq` | are two equal? | `==`, `assert_eq!`, `contains` |
| `PartialOrd`, `Ord` | which is smaller? | `<`, `sort`, `max`, `BTreeMap` keys |
| `Hash` | can it be a key? | `HashMap`, `HashSet` |
| `From`, `TryFrom` | can it be made from something else? | `.into()`, `?` |
| `AsRef<T>`, `Borrow<T>` | can it be viewed as a `T`? | flexible parameters, map lookups |
| `Deref` | does it act as a pointer? | method calls pass through |
| `Drop` | is there something to clean up? | automatic cleanup |

**Implement `From`, get `Into` free.** The standard library contains a blanket implementation, so never write `Into` yourself. If the conversion can fail, it's `TryFrom`.

**`AsRef` or `Borrow`?** Both turn `&String` into `&str`. `Borrow` promises more: the borrowed form is equal, ordered and hashed exactly like the owned one. That's why `map.get("key")` works on a `HashMap<String, V>`, and why you should implement `AsRef` but hardly ever `Borrow`.

```rust
use std::path::Path;

fn extension(p: impl AsRef<Path>) -> Option<String> {        // &str, String, PathBuf…
    Some(p.as_ref().extension()?.to_str()?.to_lowercase())
}

struct Celsius(f64);
struct Fahrenheit(f64);

impl From<Celsius> for Fahrenheit {
    fn from(c: Celsius) -> Self { Fahrenheit(c.0 * 9.0 / 5.0 + 32.0) }
}

fn main() {
    println!("{:?} {:?}", extension("Photo.JPG"), extension(String::from("notes")));
    let f: Fahrenheit = Celsius(100.0).into();               // Into came for free
    println!("{}", f.0);
}
```

:::quiz single
You have `impl From<Row> for User`. Which line needs another implementation?
- [ ] `let u: User = row.into();`
- [ ] `let u = User::from(row);`
- [ ] `let v: Vec<User> = rows.into_iter().map(User::from).collect();`
- [x] `let r: Row = user.into();`
> `From` works in one direction. The way back is a separate conversion.
:::

:::exercise Ordering a leaderboard
Players are ordered by score, **highest first**, and players with equal scores by name from A to Z. Implement `Ord` for `Player` (and `PartialOrd` through it), so that a plain `sort()` gives that order.
:::hint Hint
`other.score.cmp(&self.score)` reverses the order, and `.then_with(…)` settles ties.
:::
```rust starter
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Player { name: String, score: u32 }
```
```rust solution
use std::cmp::Ordering;

#[derive(Debug, Clone, PartialEq, Eq)]
struct Player { name: String, score: u32 }

impl Ord for Player {
    fn cmp(&self, other: &Self) -> Ordering {
        other
            .score
            .cmp(&self.score)
            .then_with(|| self.name.cmp(&other.name))
    }
}

impl PartialOrd for Player {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
```
```rust tests
fn p(name: &str, score: u32) -> Player { Player { name: name.into(), score } }
fn main() {
    let mut v = vec![p("bo", 10), p("al", 10), p("cy", 30)];
    v.sort();
    check_eq!(v, vec![p("cy", 30), p("al", 10), p("bo", 10)]);
    check!(p("zed", 99) < p("amy", 1));
    check_eq!(v.iter().min().map(|x| x.name.as_str()), Some("cy"));
    cm::done();
}
```
- **L8–L10** Other before self: the higher score comes first.
- **L11** Only if the scores are equal does the name decide.
- **L15–L19** `PartialOrd` must agree with `Ord`, so it simply calls it. The derived version compared the fields in the order they're declared, the name first.
:::

## This module on one page

- A trait is a set of abilities. A bound says which ones you need.
- Generics are compiled separately for each type: fast, but more code.
- `dyn Trait` decides at run time through a vtable: one copy, and mixed types in one list.
- You can implement a trait only if the trait or the type is yours.
- Derive the standard traits early.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Bounds "just in case" on a struct | put them on the `impl` or function that needs them |
| `Vec<Box<dyn Shape>>` when the types are few and fixed | an enum |
| Implementing `Into` | implement `From` |

## Module project: a trait-based ODE solver

**Goal.** Solve ordinary differential equations **dy/dt = f(t, y)** with interchangeable numerical methods, and measure their accuracy. A `System` trait describes the equations (with an associated type for the state), a `Stepper` trait describes an integration method, and a generic `State` trait provides the vector-space operations the methods need. Three steppers — explicit Euler, midpoint (RK2) and classical Runge-Kutta (RK4) — are compared on a harmonic oscillator, whose exact solution is known, by halving the step size and measuring how fast the error shrinks: the **order of convergence**.

:::answer Full solution with line-by-line explanation
```rust
use std::ops::{Add, Mul};

trait State: Copy + Add<Output = Self> + Mul<f64, Output = Self> {
    fn norm(self) -> f64;
}

#[derive(Debug, Clone, Copy)]
struct Vec2(f64, f64);

impl Add for Vec2 {
    type Output = Vec2;
    fn add(self, o: Vec2) -> Vec2 { Vec2(self.0 + o.0, self.1 + o.1) }
}
impl Mul<f64> for Vec2 {
    type Output = Vec2;
    fn mul(self, k: f64) -> Vec2 { Vec2(self.0 * k, self.1 * k) }
}
impl State for Vec2 {
    fn norm(self) -> f64 { self.0.hypot(self.1) }
}

trait System {
    type S: State;
    fn deriv(&self, t: f64, y: Self::S) -> Self::S;
}

struct Oscillator { omega: f64 }

impl System for Oscillator {
    type S = Vec2;
    fn deriv(&self, _t: f64, y: Vec2) -> Vec2 {
        Vec2(y.1, -self.omega * self.omega * y.0)
    }
}

trait Stepper {
    fn name(&self) -> &'static str;
    fn step<Sys: System>(&self, sys: &Sys, t: f64, y: Sys::S, h: f64) -> Sys::S;
}

struct Euler;
struct Midpoint;
struct Rk4;

impl Stepper for Euler {
    fn name(&self) -> &'static str { "Euler" }
    fn step<Sys: System>(&self, sys: &Sys, t: f64, y: Sys::S, h: f64) -> Sys::S {
        y + sys.deriv(t, y) * h
    }
}

impl Stepper for Midpoint {
    fn name(&self) -> &'static str { "midpoint" }
    fn step<Sys: System>(&self, sys: &Sys, t: f64, y: Sys::S, h: f64) -> Sys::S {
        let k1 = sys.deriv(t, y);
        let k2 = sys.deriv(t + h / 2.0, y + k1 * (h / 2.0));
        y + k2 * h
    }
}

impl Stepper for Rk4 {
    fn name(&self) -> &'static str { "RK4" }
    fn step<Sys: System>(&self, sys: &Sys, t: f64, y: Sys::S, h: f64) -> Sys::S {
        let k1 = sys.deriv(t, y);
        let k2 = sys.deriv(t + h / 2.0, y + k1 * (h / 2.0));
        let k3 = sys.deriv(t + h / 2.0, y + k2 * (h / 2.0));
        let k4 = sys.deriv(t + h, y + k3 * h);
        y + (k1 + k2 * 2.0 + k3 * 2.0 + k4) * (h / 6.0)
    }
}

fn integrate<Sys: System, St: Stepper>(sys: &Sys, st: &St, y0: Sys::S, t_end: f64, steps: usize) -> Sys::S {
    let h = t_end / steps as f64;
    let mut y = y0;
    for i in 0..steps {
        y = st.step(sys, i as f64 * h, y, h);
    }
    y
}

fn convergence<St: Stepper>(st: &St) {
    let sys = Oscillator { omega: 2.0 };
    let t_end = 10.0;
    let exact = Vec2((sys.omega * t_end).cos(), -sys.omega * (sys.omega * t_end).sin());
    println!("{:<9} {:>8} {:>14} {:>8}", st.name(), "steps", "error", "order");
    let mut prev: Option<f64> = None;
    for steps in [100, 200, 400, 800, 1600] {
        let y = integrate(&sys, st, Vec2(1.0, 0.0), t_end, steps);
        let err = (y + exact * -1.0).norm();
        let order = prev.map(|p| format!("{:.2}", (p / err).log2())).unwrap_or_default();
        println!("{:<9} {:>8} {:>14.3e} {:>8}", "", steps, err, order);
        prev = Some(err);
    }
}

fn main() {
    convergence(&Euler);
    convergence(&Midpoint);
    convergence(&Rk4);
}
```
- **L3–L5** `State` is the set of capabilities a method needs: copyable, addable, scalable by `f64`, with a norm for errors. **Supertraits** with associated-type constraints (`Add<Output = Self>`) say that `a + b` must produce another state.
- **L7–L20** A 2D state with the operator traits and `State` implemented.
- **L22–L25** A system of ODEs: an **associated type** `S` fixes its state type, so each system decides its own representation.
- **L27–L34** The harmonic oscillator x″ = −ω²x as a first-order system: y = (x, v), y′ = (v, −ω²x).
- **L36–L39** A stepper advances one step. Its `step` method is **generic** over the system, so a single stepper works with any `System` and is monomorphised for each. (That makes `Stepper` not dyn-compatible; here static dispatch is exactly what we want, for speed.)
- **L41–L43** Unit structs: the methods carry no data.
- **L45–L50** Explicit Euler: one derivative evaluation, first-order accurate.
- **L52–L59** Midpoint: estimate the slope at the middle of the step, second order.
- **L61–L70** Classical Runge-Kutta: a weighted average of four slopes, fourth order.
- **L72–L79** One generic driver for every system and every stepper.
- **L81–L94** Integrate to t = 10 with 100, 200, … steps and compare with the exact solution x = cos ωt, v = −ω sin ωt. If the error is proportional to hᵖ, halving h divides it by 2ᵖ, so log₂(previous / current) estimates the order p.

Output:

```text
Euler        steps          error    order
               100        1.008e1         
               200        3.077e0     1.71
               400        1.195e0     1.36
               800       5.280e-1     1.18
              1600       2.484e-1     1.09
midpoint     steps          error    order
               100       1.754e-1         
               200       4.269e-2     2.04
               400       1.046e-2     2.03
               800       2.585e-3     2.02
              1600       6.422e-4     2.01
RK4          steps          error    order
               100       3.694e-4         
               200       2.172e-5     4.09
               400       1.316e-6     4.04
               800       8.098e-8     4.02
              1600       5.022e-9     4.01
```

The measured orders approach 1, 2 and 4, exactly as theory predicts. The practical lesson is dramatic: with 100 steps, Euler's error (10) is larger than the oscillation itself, while RK4's is below 0.001 — and RK4 costs only four derivative evaluations per step. Adding a new method or a new system (a pendulum, the Lorenz equations) means implementing one trait, without touching the rest.
:::

## Five books, one chapter

:::merge
all: Generic code states its needs as traits, and the compiler checks both sides of the bargain.
trpl | removes duplicated code step by step until a generic function remains.
progrust | gives traits three chapters: the idea, operator overloading, and the utility traits (section 13.6 here).
inaction | meets traits through `Read` and `Display`, and adds trait objects with a small game.
rustaceans | shows what the compiler really does: dispatch, coherence, and how to keep an interface flexible.
differ: The first three teach you to *use* traits; the fourth how to *design* with them, for code that others depend on. That part is in Modules 25 and 28 here.
:::

**Further reading on this topic**

:::books
effective | Items 2, 5, 10 and 12 | Standard traits, conversions, and generics versus trait objects
rbe | Generics; Traits | Bounds, associated types and derive
:::
