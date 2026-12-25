---
title: Advanced Traits and Types
part: Part IV · Systems and Expert
focus: ★★★ Expert
time: 14 h
summary: The type system as a design tool. Associated types versus generic parameters, associated constants, generic associated types (GATs) and lending iterators; operator overloading with std::ops (Add, Mul, Index, Neg, AddAssign); newtypes, PhantomData and units of measure checked at compile time; the typestate pattern that turns protocol violations into compile errors; trait objects in depth - vtables, fat pointers, dyn compatibility, Any and downcasting; supertraits, blanket impls, the orphan rule, sealed traits; variance and the never type; impl Trait in argument and return position, ?Sized and dynamically sized types, and higher-ranked trait bounds (for<'a>). Project: a dimensional-analysis library where adding metres to seconds fails to compile.
tag: Let types carry facts, and let the compiler prove them.
first: 1,2,3
---

By now you know traits as "interfaces" and generics as "templates". This module shows how far the type system can be pushed: types that carry information the compiler checks but that costs nothing at run time. Scientific codes benefit directly — units of measure, matrix shapes, and protocol states can all be checked before the program runs.

:::start
plain: Plugs are shaped so that you can't push a 12-volt cable into a mains socket. With types you can do the same: give metres and seconds different shapes, and nobody can add them by accident.
can: use associated types and constants
can: make illegal steps impossible with typestate
can: understand trait objects from the inside
words: associated type, operator overloading, newtype, phantom type, typestate, trait object, coherence, higher-ranked trait bound
:::

## 25.1 Associated types, constants and GATs

A trait can have **associated types**: the implementation chooses one type for each, once. `Iterator` is the classic example: `type Item;`. Compare with a generic parameter, which lets a type implement the trait **many times**:

| | Generic parameter `trait From<T>` | Associated type `trait Iterator { type Item; }` |
|---|---|---|
| Implementations per type | many (`String: From<&str>`, `From<char>`…) | exactly one |
| Caller must name it | often (`From::<&str>::from`) | no, it's determined by the type |
| Use when | the relationship is many-to-many | the type *determines* the other type |

**Associated constants** attach values to types: `const ZERO: Self;`, `const DIM: usize;`. **Generic associated types (GATs)** let an associated type have its own generic parameters — most usefully a lifetime, for iterators that lend out references into themselves:

```rust
trait Shape {
    const SIDES: u32;
    type Measure;
    fn area(&self) -> Self::Measure;
}

struct Square(f64);
impl Shape for Square {
    const SIDES: u32 = 4;
    type Measure = f64;
    fn area(&self) -> f64 { self.0 * self.0 }
}

trait LendingIterator {
    type Item<'a> where Self: 'a;                   // a GAT: the item borrows from the iterator itself
    fn next(&mut self) -> Option<Self::Item<'_>>;
}

struct WindowsMut<'s> { data: &'s mut [i32], pos: usize, size: usize }

impl<'s> LendingIterator for WindowsMut<'s> {
    type Item<'a> = &'a mut [i32] where Self: 'a;
    fn next(&mut self) -> Option<&mut [i32]> {
        let w = self.data.get_mut(self.pos..self.pos + self.size)?;
        self.pos += 1;
        Some(w)
    }
}

fn main() {
    println!("{} sides, area {}", Square::SIDES, Square(1.5).area());
    let mut v = [1, 2, 3, 4, 5];
    let mut it = WindowsMut { data: &mut v, pos: 0, size: 2 };
    while let Some(w) = it.next() {
        w[1] += w[0];                               // overlapping mutable windows: running sum
    }
    println!("{v:?}");
}
```

A standard `Iterator` can't yield overlapping `&mut` windows: all its items may be alive at once, and overlapping mutable borrows would alias. The lending iterator ties each item to a borrow of the iterator, so the previous window must be dead before `next` is called again.

:::quiz single
When should a trait use an associated type rather than a generic parameter?
- [ ] Whenever the type is a number
- [x] When each implementing type determines exactly one choice for that type
- [ ] When the trait must be implemented many times for the same type
- [ ] Never; generic parameters are always better
> `Iterator::Item` is fixed by the iterator; `Add<Rhs>` is generic because a type can be added to several right-hand types.
:::

:::quiz multi
Which statements are true?
- [x] Associated constants can be used in const contexts such as array lengths (with concrete types)
- [x] A GAT is an associated type with its own generic parameters, such as a lifetime
- [x] A lending iterator can hand out overlapping mutable slices one at a time
- [ ] A type can implement `Iterator` twice with different `Item` types
> Only one `impl Iterator for T` can exist.
:::

:::exercise Vector spaces with associated constants
Implement a trait `Space { const DIM: usize; const NAME: &'static str; fn zero() -> Self; fn norm(&self) -> f64; }` for `V2([f64; 2])` (named `"R2"`) and `V3([f64; 3])` (named `"R3"`), with the Euclidean norm, and write a generic `fn describe<S: Space>(v: &S) -> String` returning e.g. `"R3 (dim 3): |v| = 13.000"` (norm with 3 decimals).
```rust starter
trait Space {
    const DIM: usize;
    const NAME: &'static str;
    fn zero() -> Self;
    fn norm(&self) -> f64;
}
struct V2([f64; 2]);
struct V3([f64; 3]);
impl Space for V2 {
    const DIM: usize = 2;
    const NAME: &'static str = "R2";
    fn zero() -> Self { V2([0.0; 2]) }
    fn norm(&self) -> f64 { self.0.iter().sum() }
}
impl Space for V3 {
    const DIM: usize = 3;
    const NAME: &'static str = "R3";
    fn zero() -> Self { V3([0.0; 3]) }
    fn norm(&self) -> f64 { self.0.iter().sum() }
}
fn describe<S: Space>(v: &S) -> String {
    format!("{} (dim {}): |v| = {:.3}", S::NAME, S::DIM, v.norm())
}
```
```rust solution
trait Space {
    const DIM: usize;
    const NAME: &'static str;
    fn zero() -> Self;
    fn norm(&self) -> f64;
}

struct V2([f64; 2]);
struct V3([f64; 3]);

fn euclid(xs: &[f64]) -> f64 {
    xs.iter().map(|x| x * x).sum::<f64>().sqrt()
}

impl Space for V2 {
    const DIM: usize = 2;
    const NAME: &'static str = "R2";
    fn zero() -> Self { V2([0.0; 2]) }
    fn norm(&self) -> f64 { euclid(&self.0) }
}

impl Space for V3 {
    const DIM: usize = 3;
    const NAME: &'static str = "R3";
    fn zero() -> Self { V3([0.0; 3]) }
    fn norm(&self) -> f64 { euclid(&self.0) }
}

fn describe<S: Space>(v: &S) -> String {
    format!("{} (dim {}): |v| = {:.3}", S::NAME, S::DIM, v.norm())
}
```
```rust tests
fn main() {
    check_eq!(describe(&V3([3.0, 4.0, 12.0])), "R3 (dim 3): |v| = 13.000");
    check_eq!(describe(&V2([3.0, -4.0])), "R2 (dim 2): |v| = 5.000");
    check_eq!(V3::zero().norm(), 0.0);
    check_eq!(<V2 as Space>::DIM + <V3 as Space>::DIM, 5);
    cm::done();
}
```
- **L1–L6** The trait declares two associated constants alongside its methods; each implementor provides values.
- **L11–L13** A shared helper: square, sum, square root. The starter summed the raw components, which is neither a norm nor non-negative.
- **L15–L27** The implementations supply constants and methods; the constants are compile-time values, usable as `S::DIM` inside generic code.
- **L29–L31** `S::NAME` and `S::DIM` are resolved per type at compile time, with no run-time lookup.
:::

## 25.2 Operator overloading

Operators are traits in `std::ops`: `a + b` calls `Add::add(a, b)`, `-a` is `Neg`, `a[i]` is `Index`/`IndexMut`, `a += b` is `AddAssign`, and comparisons come from `PartialEq`/`PartialOrd`. Implementing them for your own numeric types makes scientific code read like the mathematics:

```rust
use std::ops::{Add, AddAssign, Index, Mul, Neg, Sub};

#[derive(Debug, Clone, Copy, PartialEq)]
struct Complex { re: f64, im: f64 }

impl Add for Complex {
    type Output = Complex;
    fn add(self, o: Complex) -> Complex { Complex { re: self.re + o.re, im: self.im + o.im } }
}
impl Sub for Complex {
    type Output = Complex;
    fn sub(self, o: Complex) -> Complex { Complex { re: self.re - o.re, im: self.im - o.im } }
}
impl Mul for Complex {
    type Output = Complex;
    fn mul(self, o: Complex) -> Complex {
        Complex { re: self.re * o.re - self.im * o.im, im: self.re * o.im + self.im * o.re }
    }
}
impl Mul<f64> for Complex {                       // Complex * scalar: a different Rhs type
    type Output = Complex;
    fn mul(self, k: f64) -> Complex { Complex { re: self.re * k, im: self.im * k } }
}
impl Neg for Complex {
    type Output = Complex;
    fn neg(self) -> Complex { Complex { re: -self.re, im: -self.im } }
}
impl AddAssign for Complex {
    fn add_assign(&mut self, o: Complex) { self.re += o.re; self.im += o.im; }
}

struct Poly(Vec<f64>);                            // coefficients c0 + c1 x + …
impl Index<usize> for Poly {
    type Output = f64;
    fn index(&self, i: usize) -> &f64 { self.0.get(i).unwrap_or(&0.0) }   // missing coefficients are 0
}

fn main() {
    let i = Complex { re: 0.0, im: 1.0 };
    let z = Complex { re: 2.0, im: 3.0 };
    println!("i*i = {:?}", i * i);
    println!("z*2 - z = {:?}", z * 2.0 - z);
    let mut acc = -z;
    acc += z * i;
    println!("acc = {:?}", acc);
    let p = Poly(vec![1.0, 0.0, 3.0]);
    println!("p[2] = {}, p[7] = {}", p[2], p[7]);
}
```

`Output` is an associated type because `a + b` must have exactly one result type for given operand types, while `Rhs` is a generic parameter (defaulting to `Self`) because one type may be combined with several others. `Mul<Complex> for f64` (scalar on the left) is also allowed, since `Complex` is your type. Implement operators for references too (`impl Add<&Matrix> for &Matrix`) when values are expensive to move or copy.

:::quiz single
Why is `Rhs` in `Add<Rhs = Self>` a generic parameter while `Output` is an associated type?
- [x] A type may be added to several right-hand types, but each combination must have one result type
- [ ] Generic parameters are faster
- [ ] Associated types can't have defaults
- [ ] It's an accident of history
> `Complex * Complex` and `Complex * f64` are two different impls, each with its own `Output`.
:::

:::quiz multi
Which statements are true?
- [x] `a[i]` desugars to `*a.index(i)` (or `index_mut` in a mutable context)
- [x] `a += b` uses `AddAssign`, which takes `&mut self`
- [x] Operators can be implemented for references, avoiding moves of large values
- [ ] You can overload `&&` and `||`
> The short-circuit operators can't be overloaded.
:::

:::exercise 2×2 matrices
Make `M2 { a: f64, b: f64, c: f64, d: f64 }` (the matrix `[[a, b], [c, d]]`) support `*` with another `M2` (matrix product), `*` with a `V2 { x: f64, y: f64 }` (matrix-vector product, returning `V2`), and `-` (negation). Derive `Debug, Clone, Copy, PartialEq` for both.
```rust starter
use std::ops::{Mul, Neg};
#[derive(Debug, Clone, Copy, PartialEq)]
struct M2 { a: f64, b: f64, c: f64, d: f64 }
#[derive(Debug, Clone, Copy, PartialEq)]
struct V2 { x: f64, y: f64 }
impl Mul for M2 {
    type Output = M2;
    fn mul(self, o: M2) -> M2 { M2 { a: self.a * o.a, b: self.b * o.b, c: self.c * o.c, d: self.d * o.d } }
}
impl Mul<V2> for M2 {
    type Output = V2;
    fn mul(self, v: V2) -> V2 { V2 { x: self.a * v.x, y: self.d * v.y } }
}
impl Neg for M2 {
    type Output = M2;
    fn neg(self) -> M2 { self }
}
```
```rust solution
use std::ops::{Mul, Neg};

#[derive(Debug, Clone, Copy, PartialEq)]
struct M2 { a: f64, b: f64, c: f64, d: f64 }

#[derive(Debug, Clone, Copy, PartialEq)]
struct V2 { x: f64, y: f64 }

impl Mul for M2 {
    type Output = M2;
    fn mul(self, o: M2) -> M2 {
        M2 {
            a: self.a * o.a + self.b * o.c,
            b: self.a * o.b + self.b * o.d,
            c: self.c * o.a + self.d * o.c,
            d: self.c * o.b + self.d * o.d,
        }
    }
}

impl Mul<V2> for M2 {
    type Output = V2;
    fn mul(self, v: V2) -> V2 {
        V2 { x: self.a * v.x + self.b * v.y, y: self.c * v.x + self.d * v.y }
    }
}

impl Neg for M2 {
    type Output = M2;
    fn neg(self) -> M2 { M2 { a: -self.a, b: -self.b, c: -self.c, d: -self.d } }
}
```
```rust tests
fn main() {
    let rot = M2 { a: 0.0, b: -1.0, c: 1.0, d: 0.0 };   // 90° rotation
    let v = V2 { x: 1.0, y: 0.0 };
    check_eq!(rot * v, V2 { x: 0.0, y: 1.0 });
    check_eq!(rot * rot * v, V2 { x: -1.0, y: 0.0 });
    check_eq!(rot * rot, -M2 { a: 1.0, b: 0.0, c: 0.0, d: 1.0 });
    let m = M2 { a: 1.0, b: 2.0, c: 3.0, d: 4.0 };
    check_eq!(m * m, M2 { a: 7.0, b: 10.0, c: 15.0, d: 22.0 });
    cm::done();
}
```
- **L9–L19** Row times column: entry (i, j) of the product is row i of `self` dotted with column j of `o`. The starter multiplied element-wise (the Hadamard product), which is a different operation.
- **L21–L26** A second `Mul` impl with `Rhs = V2` and its own `Output = V2`; the compiler picks the impl from the operand types.
- **L28–L31** Unary minus negates every entry.
:::

## 25.3 Newtypes, PhantomData and typestate

A **newtype** wraps a type in a one-field tuple struct: `struct Meters(f64)`. It has the same size and run-time cost as the inner type, but the compiler treats it as distinct, so you can't pass `Seconds` where `Meters` is expected, and you can implement foreign traits on it (the orphan rule forbids `impl Display for Vec<T>`, but `impl Display for MyVec<T>` is fine).

**`PhantomData<T>`** is a zero-sized marker that says "this type logically involves `T`" without storing one. It lets a type carry a type parameter used only at compile time — a unit, a state, an ID's target type:

```rust
use std::marker::PhantomData;

struct Id<T> { raw: u32, _of: PhantomData<T> }    // an ID that remembers what it identifies
impl<T> Id<T> { fn new(raw: u32) -> Self { Id { raw, _of: PhantomData } } }

struct User;
struct Order;

fn cancel(order: Id<Order>) -> String { format!("order #{} cancelled", order.raw) }

fn main() {
    let u: Id<User> = Id::new(7);
    let o: Id<Order> = Id::new(7);
    println!("{}", cancel(o));
    // cancel(u);   // error[E0308]: expected Id<Order>, found Id<User>
    println!("user id {} — same number, different type; size {} bytes", u.raw, std::mem::size_of::<Id<User>>());
}
```

The **typestate pattern** encodes an object's state in its type, so methods exist only in the states where they make sense, and each transition consumes the old value:

```rust error E0599
use std::marker::PhantomData;

struct Closed;
struct Open;
struct Port<S> { name: String, _s: PhantomData<S> }

impl Port<Closed> {
    fn new(name: &str) -> Self { Port { name: name.into(), _s: PhantomData } }
    fn open(self) -> Port<Open> { Port { name: self.name, _s: PhantomData } }
}
impl Port<Open> {
    fn send(&self, msg: &str) { println!("{} <- {msg}", self.name); }
    fn close(self) -> Port<Closed> { Port { name: self.name, _s: PhantomData } }
}

fn main() {
    let p = Port::new("ttyUSB0");
    p.send("hello");           // error: `send` exists only on Port<Open>
}
```

Using a closed port, sending after close, or opening twice are all compile errors, and the state markers vanish at run time. Builders that require certain fields, connection handshakes and instrument-control sequences are natural fits.

:::quiz single
What does `PhantomData<T>` cost at run time?
- [x] Nothing — it's zero-sized
- [ ] One pointer
- [ ] The size of `T`
- [ ] A heap allocation
> It exists only to tell the compiler about `T` (for type checking, drop check and variance).
:::

:::quiz multi
What does the typestate pattern achieve?
- [x] Invalid state transitions become compile errors
- [x] Methods are only callable in the states where they're valid
- [x] Transitions consume the old value, so stale handles can't be used
- [ ] It adds a run-time state field that is checked on every call
> State lives in the type, not in a run-time field.
:::

:::exercise A typestate experiment protocol
An instrument must be `calibrate`d before it can `measure`, and must be `stop`ped to get its readings out. Implement: `Instrument<Idle>::new()`, `fn calibrate(self, offset: f64) -> Instrument<Ready>`, `Instrument<Ready>::measure(&mut self, raw: f64)` (stores `raw - offset`), and `fn stop(self) -> Vec<f64>` on `Ready`. The struct holds `offset: f64`, `data: Vec<f64>` and a `PhantomData<S>`.
```rust starter
use std::marker::PhantomData;
struct Idle;
struct Ready;
struct Instrument<S> { offset: f64, data: Vec<f64>, _s: PhantomData<S> }
impl Instrument<Idle> {
    fn new() -> Self { Instrument { offset: 0.0, data: Vec::new(), _s: PhantomData } }
    fn calibrate(self, _offset: f64) -> Instrument<Ready> {
        Instrument { offset: 0.0, data: self.data, _s: PhantomData }
    }
}
impl Instrument<Ready> {
    fn measure(&mut self, raw: f64) { self.data.push(raw); }
    fn stop(self) -> Vec<f64> { self.data }
}
```
```rust solution
use std::marker::PhantomData;

struct Idle;
struct Ready;

struct Instrument<S> { offset: f64, data: Vec<f64>, _s: PhantomData<S> }

impl Instrument<Idle> {
    fn new() -> Self { Instrument { offset: 0.0, data: Vec::new(), _s: PhantomData } }
    fn calibrate(self, offset: f64) -> Instrument<Ready> {
        Instrument { offset, data: self.data, _s: PhantomData }
    }
}

impl Instrument<Ready> {
    fn measure(&mut self, raw: f64) { self.data.push(raw - self.offset); }
    fn stop(self) -> Vec<f64> { self.data }
}
```
```rust tests
fn main() {
    let mut inst = Instrument::new().calibrate(0.5);
    for raw in [1.5, 2.0, 0.5] { inst.measure(raw); }
    check_eq!(inst.stop(), vec![1.0, 1.5, 0.0]);
    check_eq!(std::mem::size_of::<Instrument<Idle>>(), std::mem::size_of::<Instrument<Ready>>());
    // Instrument::new().measure(1.0);   // would not compile: no `measure` on Instrument<Idle>
    cm::done();
}
```
- **L6** One struct definition for all states; `S` exists only in the type.
- **L8–L13** `calibrate` exists only in the `Idle` state and consumes `self`, moving its data into a `Ready` instrument. The starter dropped the offset on the floor.
- **L15–L18** `measure` and `stop` exist only on `Ready`; `stop` consumes the instrument, so it can't be used afterwards. The starter stored raw values without applying the calibration.
:::

## 25.4 Trait objects in depth

A `&dyn Trait` (or `Box<dyn Trait>`) is a **fat pointer**: a data pointer plus a pointer to a **vtable**, a static table with the concrete type's size, alignment, drop function and one entry per trait method. A method call loads the function pointer from the vtable and calls it.

:::figure
<svg viewBox="0 0 640 220" xmlns="http://www.w3.org/2000/svg" font-family="ui-monospace, monospace" font-size="13">
<rect x="20" y="40" width="150" height="70" rx="6" fill="none" stroke="currentColor"/>
<text x="30" y="30" fill="currentColor">&amp;dyn Shape (16 bytes)</text>
<line x1="20" y1="75" x2="170" y2="75" stroke="currentColor"/>
<text x="30" y="62" fill="currentColor">data ptr</text>
<text x="30" y="97" fill="currentColor">vtable ptr</text>
<rect x="260" y="20" width="150" height="50" rx="6" fill="#b7410e22" stroke="#b7410e"/>
<text x="270" y="40" fill="currentColor">Circle { r }</text>
<text x="270" y="58" fill="currentColor" font-size="11">the value (stack/heap)</text>
<rect x="260" y="100" width="210" height="110" rx="6" fill="none" stroke="currentColor"/>
<text x="270" y="95" fill="currentColor">vtable for Circle as Shape</text>
<text x="270" y="122" fill="currentColor">drop_in_place::&lt;Circle&gt;</text>
<text x="270" y="142" fill="currentColor">size = 8, align = 8</text>
<text x="270" y="162" fill="currentColor">&lt;Circle as Shape&gt;::area</text>
<text x="270" y="182" fill="currentColor">&lt;Circle as Shape&gt;::name</text>
<path d="M170 57 C 210 57, 220 45, 258 45" fill="none" stroke="currentColor" marker-end="url(#a)"/>
<path d="M170 93 C 210 93, 220 120, 258 120" fill="none" stroke="currentColor" marker-end="url(#a)"/>
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>
<text x="490" y="130" fill="currentColor" font-size="11">one vtable per</text>
<text x="490" y="146" fill="currentColor" font-size="11">(type, trait) pair,</text>
<text x="490" y="162" fill="currentColor" font-size="11">in static memory</text>
</svg>
A trait object is two pointers: one to the value, one to the vtable of its concrete type.
:::


The same picture, step by step, for a reference and a box:

:::mem &dyn Trait and Box<dyn Trait> are fat pointers: a data pointer plus a vtable pointer
```rust
trait Shape { fn area(&self) -> f64; }
struct Circle { r: f64 }
impl Shape for Circle { fn area(&self) -> f64 { 3.14159 * self.r * self.r } }

fn main() {
    let c = Circle { r: 2.0 };
    let s: &dyn Shape = &c;
    let b: Box<dyn Shape> = Box::new(Circle { r: 1.0 });
    let total = s.area() + b.area();
}
```
@ 6 | a plain Circle on the stack: 8 bytes, no hidden header (Rust values carry no type information at run time)
stack main
  c : Circle = r=2.0 *
@ 7 | coercing &Circle to &dyn Shape builds a 16-byte fat pointer: the address of c plus the vtable for (Circle, Shape) in static memory
stack main
  c : Circle = r=2.0
  s : &dyn Shape = data->main.c | vtable=Circle as Shape *
static
  vt : Circle as Shape = drop fn | size 8 | align 8 | area fn *
@ 8 | Box<dyn Shape> is the same shape of pointer, but its data lives on the heap and the Box owns it
stack main
  c : Circle = r=2.0
  s : &dyn Shape = data->main.c | vtable=Circle as Shape
  b : Box<dyn Shape> = data->#bx | vtable=Circle as Shape *
heap
  #bx : Circle = r=1.0 *
static
  vt : Circle as Shape = drop fn | size 8 | align 8 | area fn
@ 9 | s.area() loads the function pointer from the vtable and calls it with the data pointer as self: dynamic dispatch
stack main
  c : Circle = r=2.0
  s : &dyn Shape = data->main.c | vtable=Circle as Shape
  b : Box<dyn Shape> = data->#bx | vtable=Circle as Shape
  total : f64 = 15.70795 *
heap
  #bx : Circle = r=1.0
static
  vt : Circle as Shape = drop fn | size 8 | align 8 | area fn
@ 10 | when b is dropped, the vtable's drop and size entries tell Box how to destroy and free a value whose type it no longer knows
stack main
heap
  #bx (freed) : Circle = ?
static
  vt : Circle as Shape = drop fn | size 8 | align 8 | area fn
:::

**Dyn compatibility** (formerly "object safety"): a trait can be used as `dyn Trait` only if its methods can be called through a vtable. Methods must take `self` by reference (or `Box<Self>` etc.), and must not be generic over types or return `Self`. Methods that break the rules can be excluded with `where Self: Sized`, which keeps the rest of the trait usable as an object.

**`Any` and downcasting.** `std::any::Any` is implemented for every `'static` type and carries a `TypeId`, so a `&dyn Any` can be tested and converted back to a concrete type at run time — useful for plugin systems, heterogeneous component stores and error inspection:

```rust
use std::any::Any;

trait Component: Any {
    fn name(&self) -> String;
    fn as_any(&self) -> &dyn Any;
}

struct Position(f64, f64);
struct Health(u32);

impl Component for Position {
    fn name(&self) -> String { "Position".into() }
    fn as_any(&self) -> &dyn Any { self }
}
impl Component for Health {
    fn name(&self) -> String { "Health".into() }
    fn as_any(&self) -> &dyn Any { self }
}

fn main() {
    let parts: Vec<Box<dyn Component>> = vec![Box::new(Position(1.0, 2.5)), Box::new(Health(80))];
    for p in &parts {
        if let Some(Position(x, y)) = p.as_any().downcast_ref::<Position>() {
            println!("{} at ({x}, {y})", p.name());
        } else if let Some(h) = p.as_any().downcast_ref::<Health>() {
            println!("{} = {}", p.name(), h.0);
        }
    }
    println!("sizes: &Position {}, &dyn Component {}",
        std::mem::size_of::<&Position>(), std::mem::size_of::<&dyn Component>());
}
```

:::quiz single
Why can't `trait Cloneish { fn dup(&self) -> Self; }` be used as `dyn Cloneish`?
- [ ] It has no methods
- [x] Returning `Self` requires knowing the concrete type's size at the call site, which a trait object hides
- [ ] It's missing a lifetime
- [ ] `dup` is a reserved name
> Adding `where Self: Sized` to `dup` would exclude it from the vtable and make the rest of the trait dyn-compatible.
:::

:::quiz multi
Which statements about trait objects are true?
- [x] `&dyn Trait` is twice the size of a thin reference
- [x] The vtable records the size, alignment and drop function of the concrete type
- [x] Calls through `dyn` are usually not inlined
- [ ] Generic methods can be called through a trait object
> Generics need monomorphisation; a vtable can't hold infinitely many instantiations.
:::

:::exercise A heterogeneous property bag
Implement `struct Bag { items: Vec<Box<dyn Any>> }` with `fn put<T: Any>(&mut self, v: T)`, `fn get<T: Any>(&self) -> Option<&T>` returning the **first** stored value of type `T`, and `fn count<T: Any>(&self) -> usize` counting values of type `T`. Use `downcast_ref` and `is::<T>()`.
```rust starter
use std::any::Any;

struct Bag { items: Vec<Box<dyn Any>> }

impl Bag {
    fn put<T: Any>(&mut self, v: T) { self.items.push(Box::new(v)); }
    fn get<T: Any>(&self) -> Option<&T> { None }
    fn count<T: Any>(&self) -> usize { self.items.len() }
}
```
```rust solution
use std::any::Any;

struct Bag { items: Vec<Box<dyn Any>> }

impl Bag {
    fn put<T: Any>(&mut self, v: T) {
        self.items.push(Box::new(v));
    }
    fn get<T: Any>(&self) -> Option<&T> {
        self.items.iter().find_map(|b| b.downcast_ref::<T>())
    }
    fn count<T: Any>(&self) -> usize {
        self.items.iter().filter(|b| b.is::<T>()).count()
    }
}
```
```rust tests
fn main() {
    let mut bag = Bag { items: Vec::new() };
    bag.put(42u32);
    bag.put(String::from("hello"));
    bag.put(7u32);
    bag.put(2.5f64);
    check_eq!(bag.get::<u32>(), Some(&42));
    check_eq!(bag.get::<String>().map(|s| s.as_str()), Some("hello"));
    check_eq!(bag.get::<i64>(), None);
    check_eq!(bag.count::<u32>(), 2);
    check_eq!(bag.count::<f64>(), 1);
    check_eq!(bag.count::<&str>(), 0);
    cm::done();
}
```
- **L3** Each item is a boxed `dyn Any`: a fat pointer whose vtable includes `type_id`, so the concrete type can be recovered at run time.
- **L6–L8** Any `'static` type can be boxed and coerced to `Box<dyn Any>`.
- **L9–L11** `downcast_ref::<T>()` compares the stored `TypeId` with `T`'s and returns `Some(&T)` on a match; `find_map` returns the first success. The starter never looked.
- **L12–L14** `is::<T>()` is the same test without the conversion. Note that `42u32` and `42i64` are different types: `Any` matches exact types only, with no conversions.
:::

## 25.5 Supertraits, blanket impls and coherence

- A **supertrait** bound `trait Pretty: Display` means every `Pretty` type must also implement `Display`, and `Pretty` methods may use `Display`'s.
- A **blanket impl** implements a trait for every type meeting a bound: `impl<T: Display> Pretty for T { … }`. The standard library does this widely (`impl<T: Display> ToString for T`).
- **Coherence and the orphan rule**: you may implement a trait for a type only if the trait or the type is local to your crate. This guarantees there is at most one impl of a trait for a type in the whole program. Wrap foreign types in a newtype to get around it.
- **Sealed traits**: a public trait with a private supertrait (`pub trait Sealed: private::Sealed`) can't be implemented outside its crate, letting the crate add methods later without breaking anyone.
- The **never type** `!` is the type of expressions that never finish (`panic!`, `loop {}`, `return`, `continue`); it coerces to any type, which is why `let x: u32 = match s { Some(v) => v, None => return };` type-checks.
- **Variance** decides when a `Foo<&'long T>` may be used as a `Foo<&'short T>`. `&'a T` and `Vec<T>` are covariant (a longer lifetime can stand in for a shorter one), `&'a mut T` is invariant in `T`, and `fn(T)` is contravariant in `T`. Variance is inferred from the fields, and `PhantomData` lets you choose it for raw-pointer types: `PhantomData<T>` behaves like owning a `T`, `PhantomData<fn(T)>` like consuming one, `PhantomData<*mut T>` makes the type invariant.

```rust
use std::fmt::Display;

trait Labelled: Display {
    fn label(&self) -> String { format!("<{self}>") }      // a default method using the supertrait
}
impl<T: Display> Labelled for T {}                           // blanket impl: every Display type is Labelled

struct Celsius(f64);
impl Display for Celsius {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { write!(f, "{:.1} °C", self.0) }
}

fn parse_or_exit(s: &str) -> u32 {
    match s.parse() {
        Ok(v) => v,
        Err(_) => { eprintln!("not a number: {s}"); return 0; }   // `return` has type `!`, coercing to u32
    }
}

fn main() {
    println!("{} {} {}", 42.label(), "hi".label(), Celsius(21.456).label());
    println!("{}", parse_or_exit("17"));
}
```

:::quiz single
Which impl does the orphan rule forbid in your crate?
- [ ] `impl Display for MyType`
- [ ] `impl MyTrait for Vec<i32>`
- [x] `impl Display for Vec<i32>`
- [ ] `impl MyTrait for MyType`
> Both the trait and the type are foreign. A newtype `struct MyVec(Vec<i32>)` solves it.
:::

:::quiz multi
Which statements are true?
- [x] `impl<T: Display> ToString for T` is a blanket impl
- [x] `&mut T` is invariant in `T`
- [x] The never type `!` coerces to any type
- [ ] Supertraits make the subtrait's methods available on the supertrait
> It's the other way round: a subtrait can use its supertraits' methods.
:::

:::exercise A summary trait with a blanket impl
Define `trait Stats { fn values(&self) -> Vec<f64>; fn mean(&self) -> Option<f64> { … } fn spread(&self) -> Option<f64> { … } }` where `mean` and `spread` (max − min) are **default methods** written in terms of `values` (`None` when empty). Then make every `Vec<T>` where `T: Into<f64> + Copy` implement `Stats` with a blanket impl, and implement it for `struct Samples(Vec<(String, f64)>)` by returning the numbers.
```rust starter
trait Stats {
    fn values(&self) -> Vec<f64>;
    fn mean(&self) -> Option<f64> { None }
    fn spread(&self) -> Option<f64> { None }
}
impl<T: Into<f64> + Copy> Stats for Vec<T> {
    fn values(&self) -> Vec<f64> { self.iter().map(|&x| x.into()).collect() }
}
struct Samples(Vec<(String, f64)>);
impl Stats for Samples {
    fn values(&self) -> Vec<f64> { Vec::new() }
}
```
```rust solution
trait Stats {
    fn values(&self) -> Vec<f64>;

    fn mean(&self) -> Option<f64> {
        let v = self.values();
        if v.is_empty() { return None; }
        Some(v.iter().sum::<f64>() / v.len() as f64)
    }

    fn spread(&self) -> Option<f64> {
        let v = self.values();
        let max = v.iter().copied().reduce(f64::max)?;
        let min = v.iter().copied().reduce(f64::min)?;
        Some(max - min)
    }
}

impl<T: Into<f64> + Copy> Stats for Vec<T> {
    fn values(&self) -> Vec<f64> { self.iter().map(|&x| x.into()).collect() }
}

struct Samples(Vec<(String, f64)>);

impl Stats for Samples {
    fn values(&self) -> Vec<f64> { self.0.iter().map(|(_, v)| *v).collect() }
}
```
```rust tests
fn main() {
    check_eq!(vec![1u8, 2, 3, 6].mean(), Some(3.0));
    check_eq!(vec![2.5f32, -1.5].spread(), Some(4.0));
    check_eq!(Vec::<i32>::new().mean(), None);
    let s = Samples(vec![("a".into(), 10.0), ("b".into(), 4.0), ("c".into(), 7.0)]);
    check_eq!(s.mean(), Some(7.0));
    check_eq!(s.spread(), Some(6.0));
    check_eq!(Samples(vec![]).spread(), None);
    cm::done();
}
```
- **L2** The one required method; everything else builds on it.
- **L4–L8** A default method: implementors get it for free and may override it.
- **L10–L15** `reduce` returns `None` for an empty iterator, and `?` propagates it, so empty data gives `None` without special-casing. (`f64::max` ignores NaN; with NaN-sensitive data use `total_cmp`.)
- **L18–L20** One blanket impl covers `Vec<u8>`, `Vec<i32>`, `Vec<f32>`, `Vec<f64>`… — every element type convertible to `f64` losslessly.
- **L22–L26** A local type implements only `values`; the starter returned no values and the defaults returned `None` regardless.
:::

## 25.6 impl Trait, ?Sized and higher-ranked bounds

Three features of the trait system appear constantly in real code and library signatures, and each has a sharp edge.

**`impl Trait` in argument position** is shorthand for an anonymous generic parameter: `fn total(xs: impl IntoIterator<Item = u32>)` means `fn total<I: IntoIterator<Item = u32>>(xs: I)`. It's still monomorphised, just shorter — but the caller can't name the type with turbofish.

**`impl Trait` in return position** means "some single concrete type that implements the trait, which I won't name". It's how functions return closures and iterator chains, whose real types are unnameable or enormous (`Map<Filter<std::slice::Iter<'_, i64>, {closure}>, {closure}>`). The caller sees only the trait; the compiler still knows the exact type, so there's no boxing and no dynamic dispatch. The catch: every return path must produce the **same** type.

```rust
fn evens(limit: u32) -> impl Iterator<Item = u32> {          // the real type is a Filter<Range<u32>, closure>
    (0..limit).filter(|n| n % 2 == 0)
}

fn adder(k: i32) -> impl Fn(i32) -> i32 {                    // closures have unnameable types
    move |x| x + k
}

fn words_longer_than<'a>(text: &'a str, n: usize) -> impl Iterator<Item = &'a str> + 'a {
    text.split_whitespace().filter(move |w| w.len() > n)       // borrows `text`, so the iterator carries 'a
}

fn total(xs: impl IntoIterator<Item = u32>) -> u32 {          // argument position: accepts Vec, arrays, ranges…
    xs.into_iter().sum()
}

fn main() {
    println!("{:?}", evens(10).collect::<Vec<_>>());
    let add5 = adder(5);
    println!("{}", add5(10));
    println!("{:?}", words_longer_than("the quick brown fox jumps", 4).collect::<Vec<_>>());
    println!("{} {} {}", total(vec![1, 2, 3]), total([4, 5]), total(1..=10));
}
```

```rust error E0308
fn numbers(descending: bool) -> impl Iterator<Item = u32> {
    if descending {
        (1..=5).rev()            // type: Rev<RangeInclusive<u32>>
    } else {
        1..=5                    // type: RangeInclusive<u32> — a different type
    }
}

fn main() {
    println!("{:?}", numbers(true).collect::<Vec<_>>());
}
```

To return one of several types, either box it (`Box<dyn Iterator<Item = u32>>`, paying for an allocation and dynamic dispatch) or return an enum that implements the trait (the `either` crate's `Either` does exactly that).

**`?Sized`.** Every generic parameter carries an implicit `T: Sized` bound: the compiler must know the size of a `T` to put one on the stack. But some of the most useful types are **dynamically sized** — `str`, `[T]` and `dyn Trait` — and only ever live behind a pointer (`&str`, `Box<[T]>`, `&dyn Trait`). A function that only handles `&T` doesn't need `T` to be sized, and should say so with `T: ?Sized` ("T may or may not be sized"), or it will reject perfectly good arguments:

```rust error E0277
use std::fmt::Debug;

fn describe<T: Debug>(x: &T) -> String {      // implicitly T: Sized
    format!("<{x:?}>")
}

fn main() {
    let s: &str = "text";
    println!("{}", describe(s));                // T = str, which is not Sized
}
```

```rust
use std::fmt::Debug;

fn describe<T: Debug + ?Sized>(x: &T) -> String {      // now str, [T] and dyn Debug are welcome
    format!("<{x:?}> ({} bytes behind the pointer)", std::mem::size_of_val(x))
}

fn main() {
    let s: &str = "text";
    let slice: &[i32] = &[1, 2, 3];
    let obj: &dyn Debug = &3.5_f64;
    println!("{}", describe(s));
    println!("{}", describe(slice));
    println!("{}", describe(obj));
    println!("{}", describe(&42_u8));
}
```

The standard library is full of `?Sized`: `Box<T: ?Sized>`, `Rc<T: ?Sized>`, `impl<T: ?Sized> Deref for &T`, `HashMap::get<Q: ?Sized>(&self, k: &Q)` (which is why `map.get("key")` works on a `HashMap<String, _>`). Traits are the opposite: inside a trait, `Self` is `?Sized` by default, which is what allows `dyn Trait` to exist.

**Higher-ranked trait bounds (HRTB).** Sometimes a bound must hold for **every** lifetime, not one particular lifetime chosen by the caller. The classic case is a closure that will be called with references to data the *callee* creates:

```rust error E0597
fn apply_to_local<'a, F>(f: F)
where
    F: Fn(&'a str) -> &'a str,                    // 'a is chosen by the caller…
{
    let s = String::from("hello world");          // …but this String lives only inside the function
    println!("{}", f(&s));
}

fn main() {
    apply_to_local(|t| t.split(' ').next().unwrap());
}
```

The fix is `for<'a>`, read "for all lifetimes 'a": the closure must work whatever lifetime the reference has.

```rust
fn apply_to_local<F>(f: F)
where
    F: for<'a> Fn(&'a str) -> &'a str,            // works for any lifetime, including local ones
{
    let s = String::from("hello world");
    println!("{}", f(&s));
}

// The usual sugar: lifetime elision in Fn bounds already means `for<'a>`.
fn apply_elided(f: impl Fn(&str) -> &str) {
    let s = String::from("good morning");
    println!("{}", f(&s));
}

fn main() {
    apply_to_local(|t| t.split(' ').next().unwrap());
    apply_elided(|t| &t[5..]);
}
```

You rarely write `for<'a>` by hand, because elided lifetimes in `Fn(&T) -> &U` desugar to it. But it appears in error messages ("implementation of `FnOnce` is not general enough") and in trait bounds on generic code such as serde's `for<'de> Deserialize<'de>` (spelled `DeserializeOwned`), so it's worth recognising.

:::quiz single
What does `fn make() -> impl Iterator<Item = u8>` promise?
- [ ] It returns a `Box<dyn Iterator<Item = u8>>`
- [x] It returns one specific concrete type implementing `Iterator<Item = u8>`, whose name is hidden from the caller
- [ ] It can return different iterator types on different calls
- [ ] It returns a trait object without allocation
> Static dispatch, no allocation, but a single type for all return paths.
:::

:::quiz multi
Which statements about `?Sized` are true?
- [x] Generic parameters are implicitly `Sized` unless you write `?Sized`
- [x] `str`, `[T]` and `dyn Trait` are dynamically sized types
- [x] A `T: ?Sized` parameter can only be used behind a pointer such as `&T` or `Box<T>`
- [ ] `?Sized` means the type must be unsized
> `?Sized` relaxes a bound; sized types are still accepted.
:::

:::quiz single
Why does `F: Fn(&'a str) -> &'a str` with `'a` a parameter of the function fail when `f` is called on a local `String`?
- [ ] Closures can't take references
- [x] The caller picks `'a`, which may outlive the local `String`; the bound must instead hold for every lifetime, written `for<'a>`
- [ ] `String` doesn't implement `Fn`
- [ ] Lifetimes can't be used in `where` clauses
> Elided lifetimes in `Fn(&str) -> &str` already mean `for<'a>`.
:::

:::exercise Flexible signatures
Write three functions with signatures that are as flexible as possible: `fn byte_count<T: AsRef<[u8]> + ?Sized>(x: &T) -> usize` returning the number of bytes (it must accept `&str`, `&[u8]`, `&String` and `&Vec<u8>`); `fn running_sum(v: &[i64]) -> impl Iterator<Item = i64> + '_` yielding the running totals of `v`; and `fn compose(f: impl Fn(i64) -> i64, g: impl Fn(i64) -> i64) -> impl Fn(i64) -> i64` returning the function `x ↦ g(f(x))`.
```rust starter
fn byte_count<T: AsRef<[u8]> + ?Sized>(x: &T) -> usize {
    x.as_ref().iter().filter(|b| b.is_ascii()).count()
}

fn running_sum(v: &[i64]) -> impl Iterator<Item = i64> + '_ {
    v.iter().copied()
}

fn compose(f: impl Fn(i64) -> i64, g: impl Fn(i64) -> i64) -> impl Fn(i64) -> i64 {
    move |x| f(g(x))
}
```
```rust solution
fn byte_count<T: AsRef<[u8]> + ?Sized>(x: &T) -> usize {
    x.as_ref().len()
}

fn running_sum(v: &[i64]) -> impl Iterator<Item = i64> + '_ {
    v.iter().scan(0, |acc, &x| {
        *acc += x;
        Some(*acc)
    })
}

fn compose(f: impl Fn(i64) -> i64, g: impl Fn(i64) -> i64) -> impl Fn(i64) -> i64 {
    move |x| g(f(x))
}
```
```rust tests
fn main() {
    check_eq!(byte_count("héllo"), 6);
    check_eq!(byte_count(&[1u8, 2, 3][..]), 3);
    check_eq!(byte_count(&String::from("abc")), 3);
    check_eq!(byte_count(&vec![0u8; 10]), 10);
    check_eq!(running_sum(&[1, 2, 3, -4]).collect::<Vec<_>>(), vec![1, 3, 6, 2]);
    check_eq!(running_sum(&[]).count(), 0);
    let inc_then_double = compose(|x| x + 1, |x| x * 2);
    check_eq!(inc_then_double(5), 12);
    check_eq!(compose(|x| x * x, |x| x - 1)(3), 8);
    cm::done();
}
```
- **L1–L3** `?Sized` lets `T` be `str` or `[u8]` themselves, not only sized types like `String`; the bound `AsRef<[u8]>` gives a byte-slice view of all four argument types. The starter counted ASCII bytes only, so `"héllo"` (6 bytes, one non-ASCII character spanning two) came out as 4.
- **L5–L10** `scan` carries state (the running total) through an iterator and yields each new total. The return type hides the real `Scan<Copied<Iter<i64>>, …>` type; `+ '_` says the iterator borrows from `v`. The starter returned the values unsummed.
- **L12–L14** Composition: apply `f` first, then `g`. `move` transfers both closures into the returned closure, whose type is unnameable — exactly what return-position `impl Trait` is for. The starter applied them in the wrong order.
:::

## 25.7 The odd types: never, unsized, and function pointers

**`!`, the never type,** is the type of an expression that never finishes: `return`, `break`, `continue`, `panic!`, an endless `loop`, `process::exit`. Because no value ever arrives, it fits where any type is expected. That's why both arms agree in `let n = match x { Some(n) => n, None => return };`. As a return type it's a promise to the caller:

```rust
fn fail(msg: &str) -> ! {
    eprintln!("fatal: {msg}");
    std::process::exit(2)
}

fn half(n: i32) -> i32 {
    if n % 2 == 0 { n / 2 } else { fail("odd number") }     // both branches fit i32
}

fn main() {
    println!("{}", half(8));
}
```

**Unsized types** (`str`, `[T]`, `dyn Trait`) have a length known only at run time. You can't put one in a variable, only behind a pointer, and that pointer is twice as wide: it carries the length or the vtable. A struct may have one unsized field if it's the last. `Path` and `CStr` are built like that.

**Function pointers.** Every function has its own invisible type of size zero, and so does every closure. The type `fn(i32) -> i32` is something else: a real pointer, one word, which can point to any function or *non-capturing* closure with that signature. It's what you need for tables, and for C.

```rust
use std::mem::size_of_val;

fn double(x: i32) -> i32 { x * 2 }

fn main() {
    let table: [(&str, fn(i32) -> i32); 3] = [("double", double), ("negate", |x| -x), ("abs", i32::abs)];
    for (name, f) in table { println!("{name}: {}", f(-21)); }
    let k = 10;
    let add_k = move |x: i32| x + k;                          // captures: not a fn pointer
    println!("{} {} {}", size_of_val(&double), size_of_val(&table[0].1), size_of_val(&add_k));
}
```

Tuple structs and enum variants are functions as well, so `.map(Some)` and `.map(Metres)` work.

:::quiz single
`size_of_val(&double)` prints 0. Why?
- [ ] The function was removed by the optimiser
- [x] The type of `double` identifies one particular function, so there's nothing to store
- [ ] Functions live in static memory, which counts as size 0
- [ ] It's a bug
> The compiler knows from the type alone what to call. That's also why passing a function to a generic parameter can be inlined, and passing a `fn` pointer usually can't.
:::

:::exercise A dispatch table
Write `fn run(program: &str) -> Result<i64, String>`. The words of the program are applied from left to right to a value that starts at 0. Known words are in a table of function pointers: `inc` (+1), `dbl` (×2), `neg` (−x), `sqr` (x²). An unknown word gives `Err("unknown word: …")`.
```rust starter
fn run(program: &str) -> Result<i64, String> {
    let mut x = 0;
    for w in program.split_whitespace() {
        x = match w { "inc" => x + 1, "dbl" => x * 2, _ => x };
    }
    Ok(x)
}
```
```rust solution
type Op = fn(i64) -> i64;

const TABLE: [(&str, Op); 4] = [
    ("inc", |x| x + 1),
    ("dbl", |x| x * 2),
    ("neg", |x| -x),
    ("sqr", |x| x * x),
];

fn run(program: &str) -> Result<i64, String> {
    program.split_whitespace().try_fold(0, |x, word| {
        let (_, op) = TABLE
            .iter()
            .find(|(name, _)| *name == word)
            .ok_or_else(|| format!("unknown word: {word}"))?;
        Ok(op(x))
    })
}
```
```rust tests
fn main() {
    check_eq!(run("inc inc dbl sqr"), Ok(16));
    check_eq!(run("inc neg"), Ok(-1));
    check_eq!(run(""), Ok(0));
    check_eq!(run("inc fly dbl"), Err("unknown word: fly".to_string()));
    cm::done();
}
```
- **L1** A name for the pointer type.
- **L3–L8** Closures that capture nothing turn into function pointers, even in a constant.
- **L11** `try_fold` stops at the first error.
- **L16** Call through the pointer.
:::

## This module on one page

- An associated type: one answer per implementation. A generic parameter: many.
- A newtype costs nothing at run time and prevents mix-ups.
- Typestate: each state is a type, each step a method that consumes the old one.
- `dyn Trait` is a data pointer plus a vtable pointer.
- Coherence: there's at most one implementation of a trait for a type.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Type-level tricks where an `if` would do | the simplest tool that prevents the bug |
| A generic method in a trait that you want as `dyn` | add `where Self: Sized` to it |
| `fn` pointer for a capturing closure | `impl Fn`, or `Box<dyn Fn>` |

## Module project: dimensional analysis at compile time

**Goal.** Build a units-of-measure library in which physical dimensions are part of the type. A `Quantity<L, M, T>` stores one `f64` (in SI units) and carries the exponents of length, mass and time as **const generic parameters**. Adding requires identical dimensions (so `metres + seconds` fails to compile); multiplying and dividing add or subtract exponents. The exponent arithmetic happens in the type system with a small trait trick, because stable Rust doesn't yet allow `Quantity<{L1 + L2}, …>` directly. Use it to compute kinetic energy, the work done by a force, and the period of a pendulum, and display results with their derived units.

:::answer Full solution with line-by-line explanation
```rust
use std::fmt;
use std::marker::PhantomData;
use std::ops::{Add, Div, Mul, Sub};

trait Int { const V: i32; }
struct Z<const N: i32>;
impl<const N: i32> Int for Z<N> { const V: i32 = N; }

trait Sum<R> { type Out; }
trait Diff<R> { type Out; }
macro_rules! exponent_table {
    ($($a:literal)*) => { exponent_table!(@rows [$($a)*] [$($a)*]); };
    (@rows [$($a:literal)*] $all:tt) => { $( exponent_table!(@cols $a $all); )* };
    (@cols $a:literal [$($b:literal)*]) => {
        $(
            impl Sum<Z<$b>> for Z<$a> { type Out = Z<{ $a + $b }>; }
            impl Diff<Z<$b>> for Z<$a> { type Out = Z<{ $a - $b }>; }
        )*
    };
}
exponent_table!(-3 -2 -1 0 1 2 3);

struct Quantity<L, M, T> { si: f64, _d: PhantomData<(L, M, T)> }

impl<L, M, T> Quantity<L, M, T> {
    fn new(si: f64) -> Self { Quantity { si, _d: PhantomData } }
    fn value(&self) -> f64 { self.si }
}
impl<L, M, T> Clone for Quantity<L, M, T> { fn clone(&self) -> Self { *self } }
impl<L, M, T> Copy for Quantity<L, M, T> {}

type Dimensionless = Quantity<Z<0>, Z<0>, Z<0>>;
type Length = Quantity<Z<1>, Z<0>, Z<0>>;
type Mass = Quantity<Z<0>, Z<1>, Z<0>>;
type Time = Quantity<Z<0>, Z<0>, Z<1>>;
type Velocity = Quantity<Z<1>, Z<0>, Z<-1>>;
type Acceleration = Quantity<Z<1>, Z<0>, Z<-2>>;
type Force = Quantity<Z<1>, Z<1>, Z<-2>>;
type Energy = Quantity<Z<2>, Z<1>, Z<-2>>;

fn metres(x: f64) -> Length { Quantity::new(x) }
fn kilometres(x: f64) -> Length { Quantity::new(x * 1000.0) }
fn kilograms(x: f64) -> Mass { Quantity::new(x) }
fn seconds(x: f64) -> Time { Quantity::new(x) }
fn hours(x: f64) -> Time { Quantity::new(x * 3600.0) }

impl<L, M, T> Add for Quantity<L, M, T> {
    type Output = Self;
    fn add(self, o: Self) -> Self { Quantity::new(self.si + o.si) }
}
impl<L, M, T> Sub for Quantity<L, M, T> {
    type Output = Self;
    fn sub(self, o: Self) -> Self { Quantity::new(self.si - o.si) }
}
impl<L1, M1, T1, L2, M2, T2> Mul<Quantity<L2, M2, T2>> for Quantity<L1, M1, T1>
where L1: Sum<L2>, M1: Sum<M2>, T1: Sum<T2> {
    type Output = Quantity<L1::Out, M1::Out, T1::Out>;
    fn mul(self, o: Quantity<L2, M2, T2>) -> Self::Output { Quantity::new(self.si * o.si) }
}
impl<L1, M1, T1, L2, M2, T2> Div<Quantity<L2, M2, T2>> for Quantity<L1, M1, T1>
where L1: Diff<L2>, M1: Diff<M2>, T1: Diff<T2> {
    type Output = Quantity<L1::Out, M1::Out, T1::Out>;
    fn div(self, o: Quantity<L2, M2, T2>) -> Self::Output { Quantity::new(self.si / o.si) }
}
impl<L, M, T> Mul<f64> for Quantity<L, M, T> {
    type Output = Self;
    fn mul(self, k: f64) -> Self { Quantity::new(self.si * k) }
}

impl Length { fn sqrt_over(self, g: Acceleration) -> Time { Quantity::new((self.si / g.si).sqrt()) } }

impl<L: Int, M: Int, T: Int> fmt::Display for Quantity<L, M, T> {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        let named = match (L::V, M::V, T::V) {
            (1, 1, -2) => Some("N"),
            (2, 1, -2) => Some("J"),
            (2, 1, -3) => Some("W"),
            _ => None,
        };
        write!(f, "{:.4}", self.si)?;
        if let Some(n) = named { return write!(f, " {n}"); }
        for (sym, e) in [("m", L::V), ("kg", M::V), ("s", T::V)] {
            match e {
                0 => {}
                1 => write!(f, " {sym}")?,
                e => write!(f, " {sym}^{e}")?,
            }
        }
        Ok(())
    }
}

fn kinetic_energy(m: Mass, v: Velocity) -> Energy { m * v * v * 0.5 }

fn main() {
    let distance = kilometres(42.195);
    let time = hours(2.0) + seconds(35.0 * 60.0 + 9.0);
    let speed: Velocity = distance / time;
    println!("marathon pace: {speed}  ({:.2} km/h)", speed.value() * 3.6);

    let runner = kilograms(60.0);
    let ke = kinetic_energy(runner, speed);
    println!("runner's kinetic energy: {ke}");

    let g: Acceleration = metres(9.81) / (seconds(1.0) * seconds(1.0));
    let weight: Force = runner * g;
    let climb = metres(250.0);
    println!("weight {weight}, work to climb {climb}: {}", weight * climb);
    let power = (weight * climb) / hours(0.5);
    println!("average climbing power over 30 min: {power}");

    let pendulum = metres(0.994);
    let period = pendulum.sqrt_over(g) * (2.0 * std::f64::consts::PI);
    println!("pendulum period: {period}");

    let ratio: Dimensionless = distance / metres(400.0);
    println!("laps of a 400 m track: {ratio}");
    let accel = speed / time;
    let water = kilograms(1.0) / (metres(0.1) * metres(0.1) * metres(0.1));
    println!("units carried through: {accel}; density of water {water}");
    // let nonsense = distance + time;   // error[E0308]: mismatched types: expected Quantity<Z<1>, Z<0>, Z<0>>, found Quantity<Z<0>, Z<0>, Z<1>>
}
```
- **L5–L7** Type-level integers: `Z<N>` is a zero-sized type for each exponent, and the `Int` trait reads its value back as a constant.
- **L9–L21** Exponent arithmetic in the type system: `Z<a>: Sum<Z<b>>` with `Out = Z<a + b>`. A macro generates the table for every pair of exponents from −3 to 3 (49 rows each for `Sum` and `Diff`), which covers all the quantities a mechanics code meets. Inside each impl the exponents are concrete literals, so `{ $a + $b }` is an ordinary constant expression.
- **L23** A quantity is one `f64` plus phantom dimension markers: zero run-time overhead.
- **L25–L30** A constructor and accessor, plus manual `Clone`/`Copy` impls: deriving would wrongly require `L: Copy` etc.
- **L32–L39** Type aliases name the common dimensions; `Energy` is m²·kg·s⁻².
- **L41–L45** Constructors convert to SI units at the boundary, so everything inside is consistent.
- **L47–L54** Addition and subtraction exist only between **identical** dimension types — this is the compile-time check.
- **L55–L64** Multiplication and division work between any dimensions; the output type computes the exponents via `Sum`/`Diff`. The `where` clauses fail to resolve (a compile error) if an exponent would leave the table.
- **L65–L68** Scaling by a plain number keeps the dimension.
- **L70** A square root changes dimensions in a way the generic impls can't express, so it gets a dedicated, correctly typed method: √(L / (L·T⁻²)) = T.
- **L72–L91** Display reads the exponents back from the types: named SI units where they apply (N, J, W), otherwise the base units with powers.
- **L93** A typed formula: the compiler verifies that ½mv² is an energy.
- **L95–L122** The marathon pace, the runner's kinetic energy, the work and power of a climb, the period of a seconds pendulum (≈ 2 s), a dimensionless ratio, and the commented-out line that the compiler rejects.

Output:

```text
marathon pace: 4.5327 m s^-1  (16.32 km/h)
runner's kinetic energy: 616.3639 J
weight 588.6000 N, work to climb 250.0000 m: 147150.0000 J
average climbing power over 30 min: 81.7500 W
pendulum period: 2.0000 s
laps of a 400 m track: 105.4875
units carried through: 0.0005 m s^-2; density of water 1000.0000 m^-3 kg
```
:::

## Five books, one chapter

:::merge
all: Push knowledge into types, and mistakes turn into compile errors.
trpl | closes with a chapter of these tools: associated types, supertraits, newtypes, the never type, function pointers (section 25.7 here).
progrust | has a whole chapter on operators, with every trait you can implement.
rustaceans | is the main source: dispatch, coherence, trait bounds, marker traits and existential types.
inaction | explains trait objects by means of a small role-playing game.
differ: The books of 2021 couldn't use generic associated types or `async fn` in traits. Both are stable now, so some of their workarounds are no longer needed.
:::

**Further reading on this topic**

:::books
effective | Items 2, 6 and 12 | Newtypes, and when to choose trait objects
nomicon | PhantomData | Why the compiler needs a marker at all
:::
