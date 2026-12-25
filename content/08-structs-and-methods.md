---
title: ★ Structs, Methods and Data Layout
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 12 h
summary: Building your own types. Named-field structs, tuple structs, unit structs and the newtype pattern; struct update syntax and how it moves fields; memory layout, alignment, padding and #[repr(C)]; methods and associated functions with self, &self and &mut self; the derivable traits (Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Default) and exactly what they generate; and encapsulation - keeping invariants with private fields. Project: a particle physics simulation with energy conservation checks.
tag: Give related values one name, and attach the functions that work on them.
first: 1,2,3,5
---

A **struct** groups related values into one named type. With **methods** attached, it becomes the basic building block of Rust programs: there are no classes and no inheritance, but structs, `impl` blocks and traits (Module 13) cover the same ground with less machinery.

:::start
plain: A struct is a form with labelled boxes: name, email, age. Methods are the things you can do with a filled-in form. Because each box has a type, nobody can write a date in the box for the price.
can: define structs and build them safely
can: choose between `&self`, `&mut self` and `self`
can: explain why field order can change a struct's size
words: struct, field, method, associated function, constructor, derive, padding, alignment, newtype
:::

## 8.1 Defining and using structs

```rust
#[derive(Debug)]                       // lets us print it with {:?}
struct User {
    name: String,                      // the struct OWNS its String
    email: String,
    login_count: u64,
    active: bool,
}

struct Point(f64, f64);                // a tuple struct: fields are .0 and .1
struct Meters(f64);                    // a newtype: a distinct type wrapping one value
struct Marker;                         // a unit struct: no fields, zero bytes

fn new_user(name: &str, email: &str) -> User {
    User {
        name: name.to_string(),
        email: email.to_string(),
        login_count: 0,
        active: true,
    }
}

fn main() {
    let mut ada = new_user("Ada", "ada@example.com");
    ada.login_count += 1;              // the whole instance must be `mut` to change a field

    let name = String::from("Grace");
    let grace = User {
        name,                          // field init shorthand: same as `name: name`
        email: String::from("grace@example.com"),
        ..new_user("", "")             // struct update syntax: remaining fields from another value
    };
    println!("{} <{}> logged in {} times, active: {}", ada.name, ada.email, ada.login_count, ada.active);
    println!("{grace:#?}");

    let p = Point(3.0, 4.0);
    let d = Meters(p.0.hypot(p.1));
    println!("distance {} m, Marker is {} bytes", d.0, std::mem::size_of::<Marker>());
}
```

- Mutability belongs to the **binding**, not to individual fields: either the whole `ada` is `mut`, or nothing in it can change. (Interior mutability, Module 15, is the controlled exception.)
- **Struct update syntax** `..other` **moves** the remaining fields out of `other`. If any of those fields isn't `Copy` (a `String`, say), `other` can't be used as a whole afterwards — only its fields that weren't moved.
- A **newtype** like `Meters(f64)` costs nothing at run time but is a different type from `f64` and from `Feet(f64)`: the compiler won't let you add meters to feet by accident.

:::quiz single
After `let b = User { name: String::from("B"), ..a };`, can you still use `a.email`?
- [ ] Yes: struct update syntax copies
- [x] No: `email` was moved from `a` into `b`
- [ ] Only if `a` was declared `mut`
- [ ] Yes, because `name` was specified explicitly
> `a.name` is still usable (it wasn't taken), and so are any `Copy` fields such as `a.login_count`.
:::

:::quiz multi
Which statements are true?
- [x] Tuple structs access fields by position: `.0`, `.1`
- [x] A unit struct occupies zero bytes
- [ ] Individual fields can be declared `mut`
- [x] Two newtypes wrapping `f64` are different, incompatible types
> Zero-sized types are common in Rust: markers, states and the like cost nothing at run time.
:::

:::exercise Override a few settings
The tests define `#[derive(Debug, Clone, PartialEq)] struct Config { title: String, width: u32, height: u32, fullscreen: bool, vsync: bool }`. Write `fn fullscreen_variant(base: Config, title: &str) -> Config` that returns a config with the given title and `fullscreen: true`, and **every other field from `base`**, using struct update syntax.
```rust starter
fn fullscreen_variant(base: Config, title: &str) -> Config {
    Config {
        title: title.to_string(),
        fullscreen: true,
        width: 800,
        height: 600,
        vsync: false,
    }
}
```
```rust solution
fn fullscreen_variant(base: Config, title: &str) -> Config {
    Config {
        title: title.to_string(),
        fullscreen: true,
        ..base
    }
}
```
```rust tests
#[derive(Debug, Clone, PartialEq)]
struct Config { title: String, width: u32, height: u32, fullscreen: bool, vsync: bool }

fn main() {
    let base = Config { title: "Game".into(), width: 1920, height: 1080, fullscreen: false, vsync: true };
    let f = fullscreen_variant(base.clone(), "Game (full)");
    check_eq!(f, Config { title: "Game (full)".into(), width: 1920, height: 1080, fullscreen: true, vsync: true });
    let small = Config { title: "x".into(), width: 320, height: 200, fullscreen: true, vsync: false };
    check_eq!(fullscreen_variant(small, "y").width, 320);
    cm::done();
}
```
- **L3–L4** The fields that change.
- **L5** `..base` fills in `width`, `height` and `vsync` from `base`. It must come last. The function owns `base`, so moving its fields is fine; `base.title` is simply dropped, since it was replaced. The starter hard-coded the other fields, silently discarding the caller's settings.
:::

## 8.2 Memory layout and padding

A struct's fields are stored together in one block. Every type has an **alignment**: a `u32` must start at an address divisible by 4, a `u64` at one divisible by 8. To satisfy alignment, the compiler may insert unused **padding** bytes between fields and at the end.

Unlike C, **Rust may reorder fields** in the default layout to minimise padding. If you need a predictable layout — to share the struct with C code, or to map it onto a binary file format — mark it `#[repr(C)]`, which keeps declaration order and uses C's rules. Try both:

:::widget structpad fields=u8,u64,u8,u32,u16
:::

```rust
use std::mem::{align_of, size_of};

#[repr(C)]
struct CLayout { a: u8, b: u64, c: u8, d: u32, e: u16 }   // declaration order kept

struct RustLayout { a: u8, b: u64, c: u8, d: u32, e: u16 } // compiler may reorder

fn main() {
    println!("repr(C): size {} align {}", size_of::<CLayout>(), align_of::<CLayout>());
    println!("default: size {} align {}", size_of::<RustLayout>(), align_of::<RustLayout>());
    println!("Option<Box<u8>>: {} bytes, the same as Box<u8>: {}",
             size_of::<Option<Box<u8>>>(), size_of::<Box<u8>>());   // niche optimisation (Module 9)
    let r = RustLayout { a: 1, b: 2, c: 3, d: 4, e: 5 };
    println!("{}", r.a as u64 + r.b + r.c as u64 + r.d as u64 + r.e as u64);
}
```

The `#[repr(C)]` version is 32 bytes, of which 14 are padding; the default layout packs the same fields into 16. Other representations exist for special purposes: `#[repr(packed)]` removes padding (at the cost of slow or unsafe unaligned access), and `#[repr(align(64))]` raises the alignment, for example to keep a value on its own cache line (Module 19).

:::quiz single
Why is `#[repr(C)] struct S { a: u8, b: u64 }` 16 bytes, not 9?
- [ ] `u8` takes 8 bytes in a struct
- [x] `b` must be 8-byte aligned, so 7 padding bytes follow `a`
- [ ] Rust adds a header to every struct
- [ ] Structs are always rounded up to 16 bytes
> And the struct's size is always a multiple of its alignment, so arrays of it keep every element aligned.
:::

:::quiz multi
Which statements about Rust struct layout are true?
- [x] Without a `repr` attribute, the compiler may reorder fields
- [x] `#[repr(C)]` guarantees declaration order and C-compatible padding
- [ ] Rust structs carry a hidden type tag
- [x] A struct's size is a multiple of its alignment
> There is no hidden header: a struct is exactly its fields plus padding.
:::

:::exercise Pack a C struct
A network library needs this `#[repr(C)]` struct, which is currently 32 bytes. Reorder its fields — keeping the same names and types, and `#[repr(C)]` — so that it occupies only **16** bytes. The tests check `size_of::<Packet>()` and that every field still works.
```rust starter
#[repr(C)]
struct Packet {
    flag: u8,
    id: u64,
    kind: u8,
    len: u32,
    crc: u16,
}
```
```rust solution
#[repr(C)]
struct Packet {
    id: u64,
    len: u32,
    crc: u16,
    flag: u8,
    kind: u8,
}
```
```rust tests
fn main() {
    check_eq!(std::mem::size_of::<Packet>(), 16);
    check_eq!(std::mem::align_of::<Packet>(), 8);
    let p = Packet { flag: 1, id: 2, kind: 3, len: 4, crc: 5 };
    check_eq!((p.flag, p.id, p.kind, p.len, p.crc), (1, 2, 3, 4, 5));
    cm::done();
}
```
- **L1** `#[repr(C)]` stays: the C side depends on declaration order, so it's up to us to choose a good one.
- **L3–L7** Order fields from the **largest alignment to the smallest**: 8 + 4 + 2 + 1 + 1 = 16 bytes with no padding at all. In the starter, `flag` (1 byte) was followed by 7 padding bytes before `id`, `kind` by 3 before `len`, and the struct needed 6 more at the end to round up to a multiple of 8. (In a real protocol, both sides of the connection would need the new order.)
:::

## 8.3 Methods and associated functions

Functions attached to a type live in an `impl` block. A **method** has a `self` parameter, in one of three forms that mirror ownership:

| First parameter | Meaning | Called as |
|---|---|---|
| `&self` | reads the instance | `r.area()` |
| `&mut self` | modifies the instance | `r.scale(2.0)` (needs `r` to be `mut`) |
| `self` | consumes the instance | `r.into_square()` — `r` is moved |

Functions in an `impl` without `self` are **associated functions**, called with `Type::name(…)`. Constructors are conventionally called `new`. Inside an `impl`, `Self` is an alias for the type being implemented.

```rust
#[derive(Debug, Clone, Copy, PartialEq)]
struct Rect {
    w: f64,
    h: f64,
}

impl Rect {
    fn new(w: f64, h: f64) -> Self {           // associated function (constructor)
        Self { w, h }
    }
    fn square(side: f64) -> Self {
        Self::new(side, side)
    }
    fn area(&self) -> f64 {                    // borrows immutably
        self.w * self.h
    }
    fn scale(&mut self, k: f64) {              // borrows mutably
        self.w *= k;
        self.h *= k;
    }
    fn can_hold(&self, other: &Rect) -> bool {
        self.w >= other.w && self.h >= other.h
    }
    fn rotated(self) -> Self {                 // takes ownership (Rect is Copy, so this copies)
        Self { w: self.h, h: self.w }
    }
}

fn main() {
    let mut r = Rect::new(3.0, 2.0);
    r.scale(2.0);                              // auto-borrows: (&mut r).scale(2.0)
    let s = Rect::square(4.0);
    println!("{r:?} area {} holds {s:?}? {}", r.area(), r.can_hold(&s));
    println!("{:?}", r.rotated());
    println!("{}", Rect::area(&s));            // methods are functions too
}
```

Method calls **auto-reference**: `r.scale(2.0)` borrows `r` mutably by itself, so you never write `(&mut r).scale(…)`. A type can have several `impl` blocks, and there's no `this` hiding in method bodies: you always write `self.field`.

:::quiz single
Which `self` parameter should a `fn len` method on a collection take?
- [x] `&self`
- [ ] `&mut self`
- [ ] `self`
- [ ] none: it should be an associated function
> Taking `self` would consume the collection just to measure it; `&mut self` would forbid calling it while anything else reads the collection.
:::

:::quiz multi
Which statements about `impl` blocks are true?
- [x] Associated functions without `self` are called with `Type::function()`
- [x] `Self` inside an `impl` names the type being implemented
- [x] `v.method()` automatically borrows `v` as `&` or `&mut` as the method requires
- [ ] A type may have only one `impl` block
> Multiple `impl` blocks are common, for example one per trait implementation or one behind a feature flag.
:::

:::exercise A fixed-size ring buffer
Implement the methods of `struct Ring { data: [i32; 4], start: usize, len: usize }`, a buffer that keeps the **last 4** values pushed:
- `fn new() -> Self` — empty;
- `fn push(&mut self, v: i32)` — appends; when full, overwrites the **oldest** value;
- `fn to_vec(&self) -> Vec<i32>` — the values from oldest to newest;
- `fn len(&self) -> usize`.
The physical index of the i-th logical element is `(start + i) % 4`.
```rust starter
struct Ring { data: [i32; 4], start: usize, len: usize }

impl Ring {
    fn new() -> Self { Ring { data: [0; 4], start: 0, len: 0 } }
    fn push(&mut self, v: i32) {
        self.data[self.len % 4] = v;
        if self.len < 4 { self.len += 1; }
    }
    fn to_vec(&self) -> Vec<i32> {
        self.data[..self.len].to_vec()
    }
    fn len(&self) -> usize { self.len }
}
```
```rust solution
struct Ring { data: [i32; 4], start: usize, len: usize }

impl Ring {
    fn new() -> Self {
        Ring { data: [0; 4], start: 0, len: 0 }
    }
    fn push(&mut self, v: i32) {
        if self.len < self.data.len() {
            let end = (self.start + self.len) % self.data.len();
            self.data[end] = v;
            self.len += 1;
        } else {
            self.data[self.start] = v;
            self.start = (self.start + 1) % self.data.len();
        }
    }
    fn to_vec(&self) -> Vec<i32> {
        let mut out = Vec::with_capacity(self.len);
        for i in 0..self.len {
            out.push(self.data[(self.start + i) % self.data.len()]);
        }
        out
    }
    fn len(&self) -> usize {
        self.len
    }
}
```
```rust tests
fn main() {
    let mut r = Ring::new();
    check_eq!(r.to_vec(), Vec::<i32>::new());
    r.push(1); r.push(2); r.push(3);
    check_eq!(r.to_vec(), vec![1, 2, 3]);
    r.push(4); r.push(5);
    check_eq!(r.to_vec(), vec![2, 3, 4, 5]);
    for v in 6..=11 { r.push(v); }
    check_eq!(r.to_vec(), vec![8, 9, 10, 11]);
    check_eq!(r.len(), 4);
    cm::done();
}
```
- **L1** The data lives inline in the struct: 16 bytes of `i32`s plus two `usize`s, no heap.
- **L4–L6** The constructor is an associated function returning `Self`.
- **L7–L16** `&mut self` because pushing changes the buffer. While not full, write just past the last element, wrapping with `%`. When full, the oldest element is at `start`: overwrite it and advance `start`, so the next-oldest becomes the oldest. The starter wrote at `len % 4`, which stopped moving once `len` reached 4, so every later push overwrote slot 0.
- **L17–L23** `&self` because reading doesn't change anything. Walk the logical order and map each logical index to a physical one. The starter returned the physical order, which is wrong as soon as the buffer has wrapped.
:::

## 8.4 Deriving traits

`#[derive(...)]` asks the compiler to write standard trait implementations for you, field by field:

| Derive | Gives you | Generated behaviour |
|---|---|---|
| `Debug` | `{:?}` and `{:#?}` formatting | prints the type and each field |
| `Clone` | `.clone()` | clones each field |
| `Copy` | implicit copies (requires `Clone`) | only if every field is `Copy` |
| `PartialEq`, `Eq` | `==`, `!=` | equal if all fields are equal |
| `PartialOrd`, `Ord` | `<`, `>`, `.cmp()`, sorting | **lexicographic by field, in declaration order** |
| `Hash` | use as a `HashMap` key | hashes each field |
| `Default` | `Type::default()` | each field's default (0, `""`, `false`, empty…) |

```rust
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Default)]
struct Student {
    grade: u8,          // compared first
    name: String,       // then by name
}

fn main() {
    let mut class = vec![
        Student { grade: 2, name: "Zoe".into() },
        Student { grade: 1, name: "Max".into() },
        Student { grade: 2, name: "Amy".into() },
    ];
    class.sort();                                  // uses the derived Ord
    println!("{class:#?}");
    println!("{:?}", Student::default());
    println!("{}", class[0] < class[1]);
}
```

The derived ordering compares the **first** field, then the second if the first are equal, and so on. Field order therefore *is* the sort order, which is either very convenient or a subtle bug, as the exercise shows. `Eq` and `Ord` promise a total order; that's why a struct containing an `f64` can derive `PartialEq` and `PartialOrd` but not `Eq` or `Ord` (Module 2, NaN).

:::quiz single
With `#[derive(PartialOrd, PartialEq)] struct P { x: i32, y: i32 }`, which is true?
- [ ] `P { x: 1, y: 9 } > P { x: 2, y: 0 }`
- [x] `P { x: 1, y: 9 } < P { x: 2, y: 0 }`
- [ ] They compare equal
- [ ] Comparing them doesn't compile
> `x` is compared first: 1 < 2 decides it, and `y` is never looked at.
:::

:::quiz multi
Which derives are allowed for `struct S { v: f64, name: String }`?
- [x] `Debug`
- [x] `Clone`
- [x] `PartialOrd`
- [ ] `Copy`
> `String` isn't `Copy`, so `S` can't be. And `f64` rules out `Eq`, `Ord` and `Hash`.
:::

:::exercise Semantic version ordering
The `Version` type below derives `Ord`, so versions can be sorted — but they sort wrongly. Fix the type so that versions compare like semantic versions (major first, then minor, then patch), and complete `fn parse(s: &str) -> Option<Version>` for strings like `"1.10.2"`: exactly three parts separated by dots, each a valid `u32`.
```rust starter
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Version {
    patch: u32,
    minor: u32,
    major: u32,
}

fn parse(s: &str) -> Option<Version> {
    let parts: Vec<&str> = s.split('.').collect();
    Some(Version {
        major: parts[0].parse().ok()?,
        minor: parts[1].parse().ok()?,
        patch: parts[2].parse().ok()?,
    })
}
```
```rust solution
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Version {
    major: u32,
    minor: u32,
    patch: u32,
}

fn parse(s: &str) -> Option<Version> {
    let mut parts = s.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some(Version { major, minor, patch })
}
```
```rust tests
fn main() {
    let v = |s| parse(s).unwrap();
    check!(v("1.10.0") > v("1.9.9"));
    check!(v("2.0.0") > v("1.99.99"));
    check!(v("0.1.1") > v("0.1.0"));
    let mut list = vec![v("1.2.3"), v("0.9.12"), v("1.10.0"), v("1.2.10")];
    list.sort();
    check_eq!(list, vec![v("0.9.12"), v("1.2.3"), v("1.2.10"), v("1.10.0")]);
    check_eq!(parse("1.2"), None);
    check_eq!(parse("1.2.3.4"), None);
    check_eq!(parse("1.x.3"), None);
    cm::done();
}
```
- **L2–L6** Declaration order is comparison order, so `major` must come first. The starter listed `patch` first, so `1.10.0` compared as less than `1.9.9` (patch 0 < 9). Another fix would be implementing `Ord` by hand (Module 13), but reordering fields is simplest.
- **L9–L12** Pull the three parts from the iterator one by one; `?` returns `None` if a part is missing or doesn't parse. The starter indexed `parts[2]`, which **panics** for `"1.2"` instead of returning `None`.
- **L13–L15** Reject extra parts.
- **L16** Field init shorthand builds the value.
:::

## 8.5 Encapsulation and invariants

Fields are **private** by default: code outside the module that defines the struct can't read or set them (modules are Module 16). Private fields plus public methods let a type maintain an **invariant** — a property that is always true of every value of the type, because the only way to create or change one goes through code that checks it.

```rust
mod temperature {
    #[derive(Debug, Clone, Copy)]
    pub struct Kelvin(f64);                         // the field is private

    impl Kelvin {
        pub fn new(k: f64) -> Option<Kelvin> {      // the only way to make one
            if k >= 0.0 && k.is_finite() { Some(Kelvin(k)) } else { None }
        }
        pub fn from_celsius(c: f64) -> Option<Kelvin> {
            Kelvin::new(c + 273.15)
        }
        pub fn value(self) -> f64 {
            self.0
        }
    }
}

use temperature::Kelvin;

fn main() {
    let room = Kelvin::from_celsius(21.0).unwrap();
    println!("{:.2} K", room.value());
    println!("{:?}", Kelvin::new(-5.0));             // None: invalid values can't exist
    // let bad = Kelvin(-5.0);                       // error: the field is private here
}
```

Every function that receives a `Kelvin` can rely on it being non-negative without checking again. "Make invalid states unrepresentable" is a core Rust design principle, and you'll see it again with enums (Module 9) and the typestate pattern (Module 25).

:::quiz single
Why make a struct's fields private and provide a constructor?
- [ ] Private fields are faster
- [x] So every value is created through code that checks the type's invariants
- [ ] Rust requires constructors
- [ ] To prevent the struct from being moved
> Privacy is enforced per module: code in the same module can still access the fields.
:::

:::quiz multi
Which statements are true?
- [x] Struct fields are private to their module unless marked `pub`
- [x] A `pub fn new` returning `Option<Self>` can refuse invalid input
- [ ] A private field can't be read even inside its own `impl` block
- [x] Validating once in the constructor means other functions don't need to re-check
> Inside the type's own module, including its `impl` blocks, everything is visible.
:::

:::exercise A vector that stays sorted
Implement `struct SortedVec { items: Vec<i32> }` whose invariant is that `items` is always sorted ascending (duplicates allowed). Provide `fn new() -> Self`, `fn insert(&mut self, v: i32)` — which must keep the order by inserting at the right place, found with `self.items.binary_search(&v)` (both `Ok(i)` and `Err(i)` give a valid insertion index: use `unwrap_or_else(|i| i)`) — `fn contains(&self, v: i32) -> bool` using binary search, and `fn as_slice(&self) -> &[i32]`.
```rust starter
struct SortedVec { items: Vec<i32> }

impl SortedVec {
    fn new() -> Self { SortedVec { items: Vec::new() } }
    fn insert(&mut self, v: i32) {
        self.items.push(v);
    }
    fn contains(&self, v: i32) -> bool {
        self.items.binary_search(&v).is_ok()
    }
    fn as_slice(&self) -> &[i32] { &self.items }
}
```
```rust solution
struct SortedVec { items: Vec<i32> }

impl SortedVec {
    fn new() -> Self {
        SortedVec { items: Vec::new() }
    }
    fn insert(&mut self, v: i32) {
        let i = self.items.binary_search(&v).unwrap_or_else(|i| i);
        self.items.insert(i, v);
    }
    fn contains(&self, v: i32) -> bool {
        self.items.binary_search(&v).is_ok()
    }
    fn as_slice(&self) -> &[i32] {
        &self.items
    }
}
```
```rust tests
fn main() {
    let mut s = SortedVec::new();
    for v in [5, 1, 4, 1, 9, -3] { s.insert(v); }
    check_eq!(s.as_slice(), &[-3, 1, 1, 4, 5, 9]);
    check!(s.contains(4));
    check!(s.contains(-3));
    check!(!s.contains(2));
    check!(s.as_slice().windows(2).all(|w| w[0] <= w[1]));
    cm::done();
}
```
- **L1** The vector is a private field, so (outside this module) nothing can break the order by pushing to it directly.
- **L7–L10** `binary_search` returns `Ok(index)` if the value is present and `Err(index)` with the position where it **would** go if it isn't; either way that index keeps the vector sorted. `Vec::insert` shifts the later elements up by one. The starter just pushed, breaking the invariant — and then `contains`, whose binary search **relies** on the invariant, gave wrong answers (it reported that 4 wasn't there).
- **L14–L16** Read-only access as a slice, so callers can't modify the elements.
:::

## 8.6 Defaults and constructors that can't be misused

Rust has no built-in constructors. A function called `new` is only a convention, and this freedom raises a question: how do you make sure that a value is always valid?

**`Default`** supplies the obvious starting value. Derive it when each field's own default (0, `false`, empty) is right, and write it by hand when it isn't:

```rust
#[derive(Debug, Clone, PartialEq)]
struct Settings {
    threads: usize,
    title: String,
    verbose: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { threads: 4, title: String::from("untitled"), verbose: false }
    }
}

fn main() {
    let s = Settings { verbose: true, ..Default::default() };
    println!("{s:?}");
}
```

**Private fields plus a checking constructor** protect a rule. Outside the module, nobody can build the value any other way, so every function that receives one may rely on the rule:

```rust
mod range {
    #[derive(Debug, Clone, Copy, PartialEq)]
    pub struct Interval { lo: f64, hi: f64 }        // private fields: lo <= hi always holds

    impl Interval {
        pub fn new(a: f64, b: f64) -> Interval {
            Interval { lo: a.min(b), hi: a.max(b) }
        }
        pub fn width(&self) -> f64 { self.hi - self.lo }
        pub fn contains(&self, x: f64) -> bool { self.lo <= x && x <= self.hi }
    }
}

fn main() {
    let r = range::Interval::new(5.0, 2.0);
    println!("{r:?} width {} contains 3: {}", r.width(), r.contains(3.0));
    // range::Interval { lo: 9.0, hi: 1.0 }  would be error E0451: the fields are private
}
```

A rule like "lo ≤ hi" is called an **invariant**. A `pub` field gives it up for ever, because anyone may then write to it.

:::quiz single
Why does `Settings { verbose: true, ..Default::default() }` work when `title` isn't `Copy`?
- [ ] Struct update always clones
- [x] The default value is a temporary, so its fields can be moved out
- [ ] `String` is `Copy` inside a struct
- [ ] It only works because `title` is empty
> Update syntax moves the remaining fields from the source value. Nobody needs the temporary afterwards.
:::

:::exercise A struct that stays valid
Finish `Fraction`. `new(n, d)` must store the fraction in lowest terms with a **positive** denominator, and panic with a clear message if `d` is 0. `add` returns the sum, again in lowest terms. The equality in the tests is derived, so two equal fractions must have identical fields.
:::hint Hint
`gcd(a, b)`: while `b` isn't 0, replace `(a, b)` by `(b, a % b)`. Use absolute values.
:::
```rust starter
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Fraction { n: i64, d: i64 }

impl Fraction {
    fn new(n: i64, d: i64) -> Fraction {
        Fraction { n, d }
    }
    fn add(self, o: Fraction) -> Fraction {
        Fraction { n: self.n * o.d + o.n * self.d, d: self.d * o.d }
    }
}
```
```rust solution
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Fraction { n: i64, d: i64 }

fn gcd(mut a: i64, mut b: i64) -> i64 {
    while b != 0 {
        (a, b) = (b, a % b);
    }
    a.abs()
}

impl Fraction {
    fn new(n: i64, d: i64) -> Fraction {
        assert!(d != 0, "a fraction needs a non-zero denominator");
        let g = gcd(n, d) * d.signum();
        Fraction { n: n / g, d: d / g }
    }
    fn add(self, o: Fraction) -> Fraction {
        Fraction::new(self.n * o.d + o.n * self.d, self.d * o.d)
    }
}
```
```rust tests
fn main() {
    check_eq!(Fraction::new(2, 4), Fraction { n: 1, d: 2 });
    check_eq!(Fraction::new(3, -6), Fraction { n: -1, d: 2 });
    check_eq!(Fraction::new(0, -5), Fraction { n: 0, d: 1 });
    check_eq!(Fraction::new(1, 6).add(Fraction::new(1, 3)), Fraction { n: 1, d: 2 });
    check_panics!(Fraction::new(1, 0));
    cm::done();
}
```
- **L4–L9** Euclid's algorithm. The tuple assignment swaps without a helper variable.
- **L13** Refuse the impossible value at the door.
- **L14** Giving the divisor the sign of `d` makes the new denominator positive.
- **L18** `add` goes through `new`, so the rule is written in exactly one place.
:::

## This module on one page

- A struct groups named fields; a tuple struct has numbered ones.
- `&self` reads, `&mut self` changes, `self` consumes.
- Functions without `self` (such as `new`) are called with `Type::name`.
- Derive what you need: `Debug` almost always, `Clone` and `PartialEq` often.
- The compiler may reorder fields to save padding. `#[repr(C)]` fixes the order.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| All fields `pub` | private fields and methods |
| Printing with `{}` | derive `Debug` and use `{:?}`, or implement `Display` |
| A method takes `self` by accident and eats the value | `&self` |

## Module project: a particle simulation

**Goal.** Simulate particles moving under gravity with the **velocity Verlet** integrator, using small `Copy` structs for vectors and a `Particle` struct with methods. Particles bounce elastically off the ground. The simulation tracks the total energy (kinetic + potential), which should stay nearly constant: a built-in check that the physics and the code are right. It prints a table of states and an ASCII trajectory plot.

:::answer Full solution with line-by-line explanation
```rust
use std::ops::{Add, Mul, Sub};

#[derive(Debug, Clone, Copy, PartialEq, Default)]
struct Vec2 {
    x: f64,
    y: f64,
}

impl Vec2 {
    const fn new(x: f64, y: f64) -> Self {
        Vec2 { x, y }
    }
    fn length_sq(self) -> f64 {
        self.x * self.x + self.y * self.y
    }
}

impl Add for Vec2 {
    type Output = Vec2;
    fn add(self, o: Vec2) -> Vec2 { Vec2::new(self.x + o.x, self.y + o.y) }
}
impl Sub for Vec2 {
    type Output = Vec2;
    fn sub(self, o: Vec2) -> Vec2 { Vec2::new(self.x - o.x, self.y - o.y) }
}
impl Mul<f64> for Vec2 {
    type Output = Vec2;
    fn mul(self, k: f64) -> Vec2 { Vec2::new(self.x * k, self.y * k) }
}

const GRAVITY: Vec2 = Vec2::new(0.0, -9.81);

#[derive(Debug, Clone)]
struct Particle {
    name: String,
    mass: f64,
    pos: Vec2,
    vel: Vec2,
}

impl Particle {
    fn new(name: &str, mass: f64, pos: Vec2, vel: Vec2) -> Self {
        Particle { name: name.to_string(), mass, pos, vel }
    }

    fn energy(&self) -> f64 {
        0.5 * self.mass * self.vel.length_sq() - self.mass * GRAVITY.y * self.pos.y
    }

    fn step(&mut self, dt: f64) {
        let a = GRAVITY;
        self.pos = self.pos + self.vel * dt + a * (0.5 * dt * dt);
        self.vel = self.vel + a * dt;
        if self.pos.y < 0.0 {
            self.pos.y = -self.pos.y;
            self.vel.y = -self.vel.y;
        }
    }
}

fn plot(trails: &[(char, Vec<Vec2>)], width: usize, height: usize, max_x: f64, max_y: f64) {
    let mut grid = vec![vec![' '; width]; height];
    for (symbol, points) in trails {
        for p in points {
            let col = ((p.x / max_x) * (width - 1) as f64).round() as usize;
            let row = ((p.y / max_y) * (height - 1) as f64).round() as usize;
            if col < width && row < height {
                grid[height - 1 - row][col] = *symbol;
            }
        }
    }
    for row in grid {
        println!("|{}", row.into_iter().collect::<String>());
    }
    println!("+{}", "-".repeat(width));
}

fn main() {
    let mut particles = vec![
        Particle::new("ball", 0.5, Vec2::new(0.0, 10.0), Vec2::new(2.0, 0.0)),
        Particle::new("rock", 2.0, Vec2::new(0.0, 0.0), Vec2::new(3.0, 12.0)),
    ];
    let symbols = ['o', '*'];
    let dt = 0.001;
    let start_energy: Vec<f64> = particles.iter().map(|p| p.energy()).collect();
    let mut trails: Vec<(char, Vec<Vec2>)> = symbols.iter().map(|&s| (s, Vec::new())).collect();

    println!("{:>5} {:>18} {:>18}", "t (s)", "ball (x, y)", "rock (x, y)");
    for step in 0..=4000 {
        if step % 500 == 0 {
            let t = step as f64 * dt;
            let a = particles[0].pos;
            let b = particles[1].pos;
            println!("{t:>5.1} ({:>7.3}, {:>7.3}) ({:>7.3}, {:>7.3})", a.x, a.y, b.x, b.y);
        }
        if step % 40 == 0 {
            for (i, p) in particles.iter().enumerate() {
                trails[i].1.push(p.pos);
            }
        }
        for p in particles.iter_mut() {
            p.step(dt);
        }
    }

    for (p, e0) in particles.iter().zip(&start_energy) {
        let e1 = p.energy();
        println!("{:<5} energy {:>8.4} J -> {:>8.4} J (drift {:.4}%)", p.name, e0, e1, (e1 - e0) / e0 * 100.0);
    }
    println!();
    plot(&trails, 60, 14, 12.0, 10.5);
}
```
- **L1** Importing the operator traits lets `Vec2` support `+`, `-` and `*` (operator overloading is covered in Module 25).
- **L3–L7** A 16-byte `Copy` struct: passing it by value is as cheap as passing a reference, so its methods take `self`.
- **L9–L16** `const fn new` can be used to initialise constants (line 31); `length_sq` avoids a needless square root.
- **L18–L29** `impl Add for Vec2` etc. make `a + b` and `v * k` work; `type Output` says what the operator produces.
- **L31** A constant vector, built at compile time by the `const fn`.
- **L33–L39** `Particle` owns its `name` (a `String`), so it can be `Clone` but not `Copy`.
- **L42–L44** A constructor taking `&str` and storing an owned copy.
- **L46–L48** Total energy: kinetic ½mv² plus potential mgh (with `GRAVITY.y` negative, hence the minus sign). `&self`: reading only.
- **L50–L58** One velocity-Verlet step under constant acceleration: the position uses the current velocity and acceleration, then the velocity is updated. `&mut self` because the particle changes. Hitting the ground reflects both the position and the vertical velocity, an elastic bounce that conserves energy.
- **L61–L76** The ASCII plot maps each recorded position to a grid cell; rows are flipped so that y grows upward. `&[(char, Vec<Vec2>)]` borrows the trails without taking them.
- **L79–L82** Two particles with different masses and launch conditions.
- **L85–L86** Record the initial energies, and one trail per particle.
- **L89–L104** Run 4 000 steps of 1 ms. Every 500 steps, print a row of the table; every 40 steps, record a point for the plot. `iter_mut()` gives `&mut Particle`s so each can step itself.
- **L106–L109** The energy check: the drift stays a small fraction of a percent.

Output:

```text
t (s)        ball (x, y)        rock (x, y)
  0.0 (  0.000,  10.000) (  0.000,   0.000)
  0.5 (  1.000,   8.774) (  1.500,   4.774)
  1.0 (  2.000,   5.095) (  3.000,   7.095)
  1.5 (  3.000,   0.985) (  4.500,   6.964)
  2.0 (  4.000,   6.410) (  6.000,   4.380)
  2.5 (  5.000,   9.383) (  7.500,   0.629)
  3.0 (  6.000,   9.903) (  9.000,   5.145)
  3.5 (  7.000,   7.970) ( 10.500,   7.209)
  4.0 (  8.000,   3.585) ( 12.000,   6.820)
ball  energy  50.0500 J ->  50.0716 J (drift 0.0431%)
rock  energy 153.0000 J -> 153.2434 J (drift 0.1591%)

|                                                            
|ooooo                   oooooooo                            
|    oo                 oo       oo                          
|      oo              o           oo                        
|       o      *********            oo             ********* 
|        oo ***     oo  ***          oo         ***         *
|         **       oo      **         oo      **             
|       ** o       o         **        oo   **               
|     **    o     o            **       o  *                 
|    **     oo    o             **      o**                  
|   **       o   o               **     **                   
|  *          o o                  *   *                     
| *           o o                   * *                      
|*             o                     **                      
+------------------------------------------------------------
```

Between bounces, velocity Verlet is exact for constant acceleration, so the energy only changes at the bounces: the reflection happens at the end of a time step rather than at the exact moment of impact, which costs a fraction of a percent. Halve `dt` and the drift halves. Replace `step` with the naive Euler method (`pos += vel * dt; vel += a * dt`) and the drift grows steadily even without bounces.
:::

## Five books, one chapter

:::merge
all: Name the parts of your data, keep the rules about them next to the data, and let methods be the only way to change it.
trpl | turns loose width and height variables into a `Rectangle`, step by step.
progrust | explains the three kinds of struct, their layout in memory, and generic and associated items.
inaction | models a file as a struct and improves it version by version.
rustaceans | explains alignment, padding and `repr` for readers who must control every byte.
differ: *The Rust Book* keeps layout out of the picture. *Programming Rust* draws it. *Rust for Rustaceans* measures it. Section 8.5 here lets you do so yourself.
:::

**Further reading on this topic**

:::books
effective | Items 1 and 7 | Types that express your design, and builders for complex ones
rbe | Custom Types; Methods | Runnable basics
:::
