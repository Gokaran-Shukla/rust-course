---
title: ★ Closures and Iterators
part: Part III · Abstraction and Real Programs
focus: ★★★ Essential
time: 14 h
summary: Functional programming in Rust, at zero cost. Closures and how they capture their environment (by reference, by mutable reference, by move), and what a closure is in memory; the Fn, FnMut and FnOnce traits, accepting and returning closures; the Iterator trait and writing your own iterators; the adapter and consumer toolkit (map, filter, flat_map, zip, scan, fold, collect...); laziness, infinite iterators and why iterator chains compile to plain loops. Project: a stock-price analysis pipeline and a moving-average strategy backtest.
tag: Pass behaviour as a value, and turn loops into pipelines.
first: 1,3,4
---

Closures are anonymous functions that can **capture** variables from where they're defined. Iterators are values that produce a sequence of items one at a time. Combined, they let you write data processing as a pipeline of small steps — and, unlike in most languages, that style costs nothing: the compiler turns an iterator chain into the same machine code as a hand-written loop.

:::start
plain: An iterator is a conveyor belt. Each station does one small thing (check, change, count), and nothing moves until somebody at the end takes an item. A closure is the instruction you give to a station.
can: write closures and say what they capture
can: build pipelines with `map`, `filter` and `fold`
can: write an iterator of your own
words: closure, capture, iterator, adapter, consuming method, lazy, function pointer, zero-cost abstraction
:::

## 14.1 Closures and capturing

```rust
fn main() {
    let add_one = |x: i32| x + 1;                 // parameters between pipes
    let square = |x| x * x;                       // types inferred from the first use
    let greet = || println!("hello");             // no parameters
    println!("{} {}", add_one(5), square(7));
    greet();

    let threshold = 10;
    let above = |x: &i32| *x > threshold;         // captures `threshold` by shared reference
    let v = [3, 12, 7, 25];
    let big: Vec<&i32> = v.iter().filter(|x| above(x)).collect();
    println!("{big:?} (threshold still usable: {threshold})");

    let mut count = 0;
    let mut tick = || count += 1;                 // captures `count` by mutable reference
    tick();
    tick();
    println!("count = {count}");                  // the borrow ended after the last call

    let name = String::from("Ferris");
    let owned = move || format!("{name} owns this");   // `move` captures by value
    println!("{}", owned());
    // println!("{name}");                        // error: `name` was moved into the closure
}
```

A closure captures each variable in the **least demanding** way its body allows: by shared reference if it only reads, by mutable reference if it modifies, by value if it consumes (or if the closure is marked `move`). Under the hood, a closure is a struct holding its captures, plus a method that runs the body:

:::figure A closure is an anonymous struct of its captures. |x| x > threshold holds one reference; a move closure holds the values themselves
<svg class="dg" viewBox="0 0 680 170" width="680" role="img">
<defs><marker id="ah141" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<text x="20" y="22" class="b">let above = |x: &amp;i32| *x &gt; threshold;</text>
<rect class="boxa" x="20" y="34" width="220" height="32" rx="4"/><text x="130" y="55" text-anchor="middle">closure { threshold: &amp;i32 }</text>
<rect class="boxg" x="330" y="34" width="150" height="32" rx="4"/><text x="405" y="55" text-anchor="middle">threshold = 10</text>
<text x="20" y="106" class="b">let owned = move || format!("{name} …");</text>
<rect class="boxa" x="20" y="118" width="300" height="32" rx="4"/><text x="170" y="139" text-anchor="middle">closure { name: String (ptr,len,cap) }</text>
<rect class="boxg" x="420" y="118" width="150" height="32" rx="4"/><text x="495" y="139" text-anchor="middle">heap: "Ferris"</text>
</g>
<line class="lnA" x1="240" y1="50" x2="326" y2="50" marker-end="url(#ah141)"/>
<line class="lnA" x1="320" y1="134" x2="416" y2="134" marker-end="url(#ah141)"/>
<text x="500" y="56" class="sm t-mut">main's variable</text>
<text x="20" y="166" class="sm t-mut">8 bytes and 24 bytes respectively; a closure that captures nothing is zero-sized</text>
</svg>
:::

Each closure has its own unique, unnameable type. That's why closures are passed with generics or `impl Fn`, and why a closure that captures nothing can also be coerced to a plain function pointer `fn(…)`.

:::quiz single
How does `let f = |x| x + offset;` capture `offset` (an `i32`) if `f` is not marked `move`?
- [x] By shared reference
- [ ] By mutable reference
- [ ] By value (a copy)
- [ ] It doesn't capture it
> It only reads `offset`, so a shared borrow suffices. With `move`, it would copy the `i32` into the closure.
:::

:::quiz multi
Which statements about closures are true?
- [x] A closure that modifies a captured variable captures it by mutable reference
- [x] `move` makes a closure take ownership of everything it captures
- [x] Each closure has its own unique type
- [ ] Closures always allocate on the heap
> A closure lives wherever you put it, usually on the stack. Only `Box<dyn Fn…>` allocates.
:::

:::exercise A counter factory
Write `fn make_counter(start: u32, step: u32) -> impl FnMut() -> u32` returning a closure that yields `start`, then `start + step`, `start + 2·step`, … on successive calls. Each counter must have its own independent state, which means the closure must **own** it (`move`).
```rust starter
fn make_counter(start: u32, step: u32) -> impl FnMut() -> u32 {
    move || {
        let mut n = start;
        n += step;
        n
    }
}
```
```rust solution
fn make_counter(start: u32, step: u32) -> impl FnMut() -> u32 {
    let mut next = start;
    move || {
        let current = next;
        next += step;
        current
    }
}
```
```rust tests
fn main() {
    let mut a = make_counter(1, 1);
    let mut b = make_counter(10, 5);
    check_eq!((a(), a(), a()), (1, 2, 3));
    check_eq!((b(), b()), (10, 15));
    check_eq!(a(), 4);
    let mut z = make_counter(0, 0);
    check_eq!((z(), z()), (0, 0));
    cm::done();
}
```
- **L2** The state lives **outside** the closure body, so it persists between calls.
- **L3** `move` puts `next` and `step` inside the closure value itself; the closure then owns its own counter, and the function can return it (a borrowed local wouldn't survive the return). The return type `impl FnMut() -> u32` says "some closure that may mutate its state".
- **L4–L6** Return the current value, then advance. The starter declared `n` **inside** the body, so every call started over and always returned `start + step`.
:::

## 14.2 Fn, FnMut and FnOnce

Every closure implements one or more of three traits, depending on what it does with its captures:

| Trait | The closure… | Can be called | Example |
|---|---|---|---|
| `FnOnce` | may consume captured values | once | `move \|\| drop(s)` |
| `FnMut` | may modify captured values | many times, needs `&mut` access | `\|\| count += 1` |
| `Fn` | only reads captured values | many times, even concurrently | `\|x\| x > threshold` |

Every `Fn` is also `FnMut`, and every `FnMut` is also `FnOnce`. A function that accepts a closure should ask for the **least** it needs: `FnOnce` if it calls it once (more closures qualify), `Fn` if it needs to call it many times through a shared reference.

```rust
fn call_twice<F: FnMut()>(mut f: F) {
    f();
    f();
}

fn run_once<F: FnOnce() -> String>(f: F) -> String {
    f()
}

fn apply_all(fs: &[Box<dyn Fn(f64) -> f64>], x: f64) -> Vec<f64> {   // a list of different closures
    fs.iter().map(|f| f(x)).collect()
}

fn make_scaler(k: f64) -> impl Fn(f64) -> f64 {           // returning a closure
    move |x| x * k
}

fn main() {
    let mut log = Vec::new();
    call_twice(|| log.push("tick"));
    println!("{log:?}");

    let s = String::from("consumed");
    println!("{}", run_once(move || s + "!"));           // takes `s` by value: FnOnce only

    let offset = 3.0;
    let fs: Vec<Box<dyn Fn(f64) -> f64>> = vec![
        Box::new(|x| x + 1.0),
        Box::new(make_scaler(10.0)),
        Box::new(move |x| x - offset),
        Box::new(f64::sqrt),                              // plain functions work too
    ];
    println!("{:?}", apply_all(&fs, 16.0));
}
```

:::quiz single
Which trait bound accepts the most closures?
- [ ] `Fn`
- [ ] `FnMut`
- [x] `FnOnce`
- [ ] They all accept the same closures
> Every closure can be called at least once, so every closure implements `FnOnce`.
:::

:::quiz multi
Which closures implement `Fn`?
- [x] `|x: i32| x * 2`
- [x] `|| println!("{}", name)` (reads `name`)
- [ ] `|| counter += 1`
- [ ] `move || drop(buffer)`
> Modifying a capture requires `FnMut`; consuming one allows only `FnOnce`.
:::

:::exercise A pipeline of functions
Write `fn pipeline(steps: Vec<Box<dyn Fn(i64) -> i64>>) -> impl Fn(i64) -> i64` returning a single function that applies the steps **in order**, left to right: `pipeline(vec![f, g, h])(x)` = `h(g(f(x)))`. An empty pipeline is the identity function.
```rust starter
fn pipeline(steps: Vec<Box<dyn Fn(i64) -> i64>>) -> impl Fn(i64) -> i64 {
    move |x| steps.iter().rev().fold(x, |acc, f| f(acc))
}
```
```rust solution
fn pipeline(steps: Vec<Box<dyn Fn(i64) -> i64>>) -> impl Fn(i64) -> i64 {
    move |x| steps.iter().fold(x, |acc, f| f(acc))
}
```
```rust tests
fn main() {
    let p = pipeline(vec![Box::new(|x| x + 1), Box::new(|x| x * 10), Box::new(|x| x - 3)]);
    check_eq!(p(4), 47);
    check_eq!(p(0), 7);
    let id = pipeline(vec![]);
    check_eq!(id(42), 42);
    let k = 5;
    let q = pipeline(vec![Box::new(move |x| x * k), Box::new(|x: i64| x.pow(2))]);
    check_eq!(q(2), 100);
    cm::done();
}
```
- **L2** `move` transfers ownership of the vector of boxed closures into the returned closure, which can then outlive the function. `fold` starts from `x` and feeds each result into the next step; an empty vector returns `x` unchanged. The starter folded over `.rev()`, applying the steps backwards: `(4 − 3) × 10 + 1 = 11` instead of `(4 + 1) × 10 − 3 = 47`.
:::

## 14.3 The Iterator trait

An iterator is any value implementing this trait (simplified):

```rust norun
trait Iterator {
    type Item;
    fn next(&mut self) -> Option<Self::Item>;
    // ... plus about 75 provided methods (map, filter, sum, collect…) built on next()
}
```

`next` returns `Some(item)` until the sequence is exhausted, then `None`. A `for` loop calls `next` until `None`. Implementing `next` gives your type every adapter for free:

```rust
struct Countdown {
    n: u32,
}

impl Iterator for Countdown {
    type Item = u32;
    fn next(&mut self) -> Option<u32> {
        if self.n == 0 {
            None
        } else {
            self.n -= 1;
            Some(self.n + 1)
        }
    }
}

fn main() {
    for x in (Countdown { n: 3 }) {
        print!("{x} ");
    }
    println!("liftoff!");
    let total: u32 = Countdown { n: 100 }.filter(|x| x % 7 == 0).sum();   // free adapters
    println!("{total}");

    let v = vec![String::from("a"), String::from("b")];
    for s in v.iter() { print!("{s} "); }        // iter(): yields &String, v still usable
    let mut w = v.clone();
    for s in w.iter_mut() { s.push('!'); }       // iter_mut(): yields &mut String
    for s in w.into_iter() { print!("{s} "); }   // into_iter(): yields String, consumes w
    println!();
}
```

The three ways to iterate a collection mirror ownership:

| Method | Yields | The collection afterwards |
|---|---|---|
| `c.iter()`, `for x in &c` | `&T` | unchanged, still usable |
| `c.iter_mut()`, `for x in &mut c` | `&mut T` | modified in place |
| `c.into_iter()`, `for x in c` | `T` | consumed (moved) |

:::quiz single
What does `for s in v` do to a `Vec<String>` named `v`?
- [ ] Borrows it
- [x] Consumes it: each `String` is moved out, and `v` can't be used afterwards
- [ ] Clones each string
- [ ] Mutates it in place
> `for s in &v` borrows instead.
:::

:::quiz multi
Which statements about the `Iterator` trait are true?
- [x] Implementing `next` is enough to get `map`, `filter`, `sum` and the rest
- [x] `next` takes `&mut self` because it advances the iterator's state
- [x] After `next` returns `None`, a well-behaved iterator keeps returning `None`
- [ ] An iterator must know its length in advance
> Iterators can even be infinite; only consumers like `count` or `collect` need them to end. (Strictly, only `FusedIterator` guarantees `None` forever; most iterators provide it.)
:::

:::exercise Fibonacci until overflow
Implement `struct Fib { a: u64, b: u64 }` with `fn new() -> Self` and `Iterator<Item = u64>` yielding 0, 1, 1, 2, 3, 5, … and **stopping** (returning `None`) once the next number would overflow `u64`, instead of panicking. Track whether you're done with an `Option`, or use `checked_add`.
```rust starter
struct Fib { a: u64, b: u64 }

impl Fib {
    fn new() -> Self { Fib { a: 0, b: 1 } }
}

impl Iterator for Fib {
    type Item = u64;
    fn next(&mut self) -> Option<u64> {
        let r = self.a;
        let next = self.a + self.b;
        self.a = self.b;
        self.b = next;
        Some(r)
    }
}
```
```rust solution
struct Fib { a: u64, b: Option<u64> }

impl Fib {
    fn new() -> Self {
        Fib { a: 0, b: Some(1) }
    }
}

impl Iterator for Fib {
    type Item = u64;
    fn next(&mut self) -> Option<u64> {
        let b = self.b?;
        let r = self.a;
        self.b = self.a.checked_add(b);
        self.a = b;
        Some(r)
    }
}
```
```rust tests
fn main() {
    check_eq!(Fib::new().take(10).collect::<Vec<_>>(), vec![0, 1, 1, 2, 3, 5, 8, 13, 21, 34]);
    check_eq!(Fib::new().count(), 93);
    check_eq!(Fib::new().last(), Some(7540113804746346429));
    check_eq!(Fib::new().filter(|x| x % 2 == 0).take(4).collect::<Vec<_>>(), vec![0, 2, 8, 34]);
    cm::done();
}
```
- **L1** The second number is an `Option`: `None` means "the next number didn't fit", which marks the end. Changing a private representation is fine as long as the behaviour is right.
- **L11** Once `b` is `None`, `?` returns `None` forever.
- **L12–L15** Yield `a`, and shift: the new pair is `(b, a + b)`, with `checked_add` turning overflow into `None`. The starter computed `a + b` eagerly and **panicked** in a debug build one step before the end of the representable sequence, so `count()` crashed.
:::

## 14.4 Adapters and consumers

Iterator methods come in two kinds. **Adapters** take an iterator and return a new one — they're **lazy** and do nothing until consumed. **Consumers** drive the iteration and produce a result.

```rust
use std::collections::HashMap;

fn main() {
    let words = ["apple", "Bob", "kiwi", "banana", "level", "Rust", "radar"];

    let lens: Vec<usize> = words.iter().map(|w| w.len()).collect();
    let palins: Vec<&str> = words.iter().copied()
        .filter(|w| { let l = w.to_lowercase(); l.chars().eq(l.chars().rev()) })
        .collect();
    let by_first: HashMap<char, Vec<&str>> = words.iter().fold(HashMap::new(), |mut m, w| {
        m.entry(w.chars().next().unwrap().to_ascii_lowercase()).or_insert_with(Vec::new).push(*w);
        m
    });
    let longest = words.iter().max_by_key(|w| w.len());
    let total: usize = lens.iter().sum();
    let has_k = words.iter().any(|w| w.starts_with('k'));
    let pos = words.iter().position(|&w| w == "level");
    let letters: String = words.iter().flat_map(|w| w.chars().take(1)).collect();
    let running: Vec<usize> = lens.iter().scan(0, |acc, &l| { *acc += l; Some(*acc) }).collect();
    let pairs: Vec<(usize, &str)> = words.iter().copied().enumerate().skip(1).step_by(2).collect();
    let (short, long): (Vec<&str>, Vec<&str>) = words.iter().partition(|w| w.len() <= 4);
    let mut keys: Vec<_> = by_first.keys().collect();
    keys.sort();

    println!("{lens:?}\n{palins:?}\n{keys:?}\n{longest:?} {total} {has_k} {pos:?}\n{letters}\n{running:?}\n{pairs:?}\n{short:?} {long:?}");
    let evens_squared: Vec<u64> = (1..=20).filter(|n| n % 2 == 0).map(|n| n * n).take_while(|&sq| sq < 200).collect();
    println!("{evens_squared:?}");
}
```

| Adapters (lazy) | Consumers (run the iterator) |
|---|---|
| `map`, `filter`, `filter_map`, `flat_map`, `flatten` | `collect` (into `Vec`, `String`, `HashMap`, `Result<Vec<_>,_>`…) |
| `enumerate`, `zip`, `chain`, `rev`, `cycle` | `sum`, `product`, `count`, `min`, `max`, `min_by_key`, `max_by` |
| `take`, `skip`, `take_while`, `skip_while`, `step_by` | `fold`, `reduce`, `for_each` |
| `peekable`, `scan`, `inspect`, `copied`, `cloned` | `any`, `all`, `find`, `position`, `last`, `nth` |
| `windows`/`chunks` (on slices) | `partition`, `unzip`, `eq`, `cmp` |

**Laziness** means nothing happens until a consumer pulls: `v.iter().map(|x| expensive(x))` on its own computes nothing (and the compiler warns that the result is unused). It also means work stops as soon as possible: `find` and `any` stop at the first match, `take(5)` stops after five items, even on an infinite iterator.

:::quiz single
What does `(1..).map(|x| x * x).filter(|x| x % 3 == 1).take(3).collect::<Vec<_>>()` return?
- [ ] It never finishes, because `1..` is infinite
- [x] `[1, 4, 16]`
- [ ] `[1, 4, 7]`
- [ ] `[1, 2, 4]`
> Squares are 1, 4, 9, 16, …; those ≡ 1 (mod 3) are 1, 4, 16, …; `take(3)` stops after three, so the infinite range is never exhausted.
:::

:::quiz multi
Which expressions compute the sum of the even numbers in `v: Vec<i32>`?
- [x] `v.iter().filter(|x| *x % 2 == 0).sum::<i32>()`
- [x] `v.iter().fold(0, |acc, &x| if x % 2 == 0 { acc + x } else { acc })`
- [x] `v.iter().copied().filter(|x| x % 2 == 0).sum::<i32>()`
- [ ] `v.iter().map(|x| x % 2 == 0).sum::<i32>()`
> The last one maps to booleans, which can't be summed into an `i32`.
:::

:::exercise A class report with iterator chains
Write `fn report<'a>(scores: &[(&'a str, u32)]) -> (f64, Vec<&'a str>, Option<&'a str>)` returning the mean score (0.0 for an empty class), the names of students scoring **strictly above** the mean, sorted alphabetically, and the name of the top scorer (the first one, if several tie). Use iterator chains, not index loops.
```rust starter
fn report<'a>(scores: &[(&'a str, u32)]) -> (f64, Vec<&'a str>, Option<&'a str>) {
    let mean = scores.iter().map(|&(_, s)| s as f64).sum::<f64>() / scores.len() as f64;
    let above: Vec<&str> = scores.iter().filter(|&&(_, s)| s as f64 >= mean).map(|&(n, _)| n).collect();
    let top = scores.iter().max_by_key(|&&(_, s)| s).map(|&(n, _)| n);
    (mean, above, top)
}
```
```rust solution
fn report<'a>(scores: &[(&'a str, u32)]) -> (f64, Vec<&'a str>, Option<&'a str>) {
    if scores.is_empty() {
        return (0.0, Vec::new(), None);
    }
    let mean = scores.iter().map(|&(_, s)| s as f64).sum::<f64>() / scores.len() as f64;
    let mut above: Vec<&'a str> = scores
        .iter()
        .filter(|&&(_, s)| s as f64 > mean)
        .map(|&(n, _)| n)
        .collect();
    above.sort_unstable();
    let top = scores
        .iter()
        .fold(None, |best: Option<(&'a str, u32)>, &(n, s)| match best {
            Some((_, b)) if b >= s => best,
            _ => Some((n, s)),
        })
        .map(|(n, _)| n);
    (mean, above, top)
}
```
```rust tests
fn main() {
    let class = [("zed", 70), ("amy", 90), ("bob", 90), ("cal", 50)];
    let (mean, above, top) = report(&class);
    check_approx!(mean, 75.0, 1e-12);
    check_eq!(above, vec!["amy", "bob"]);
    check_eq!(top, Some("amy"));
    check_eq!(report(&[]), (0.0, vec![], None));
    let (_, above, top) = report(&[("solo", 60)]);
    check_eq!((above, top), (vec![], Some("solo")));
    cm::done();
}
```
- **L2–L4** An empty class would divide 0.0 by 0 (NaN): handle it first. The starter returned a NaN mean.
- **L5** Sum the scores as `f64`. The pattern `|&(_, s)|` destructures each `&(&str, u32)`.
- **L6–L11** Strictly above the mean (the starter used `>=`), then sort alphabetically.
- **L12–L18** The first top scorer. `max_by_key` returns the **last** maximum among equals, so the starter picked `"bob"`; a `fold` that only replaces the best on a strictly higher score keeps the first.
:::

## 14.5 Zero-cost iterators and infinite sequences

Iterator chains look like they create intermediate collections, but they don't: each adapter is a small struct wrapping the previous one, and the whole chain is inlined into one loop. These two functions compile to essentially the same machine code (in release mode, often vectorised with SIMD instructions):

```rust
fn sum_sq_loop(v: &[i64]) -> i64 {
    let mut s = 0;
    for i in 0..v.len() {
        if v[i] % 2 == 1 {
            s += v[i] * v[i];
        }
    }
    s
}

fn sum_sq_iter(v: &[i64]) -> i64 {
    v.iter().filter(|&&x| x % 2 == 1).map(|&x| x * x).sum()
}

fn main() {
    let v: Vec<i64> = (1..=1000).collect();
    println!("{} {}", sum_sq_loop(&v), sum_sq_iter(&v));
    // The iterator version can even be faster: it has no bounds checks to elide.

    // Infinite iterators, made finite by a consumer:
    let powers: Vec<u64> = std::iter::successors(Some(1u64), |&x| x.checked_mul(3)).take(6).collect();
    let cycle: String = "ab".chars().cycle().take(7).collect();
    let mut rng = 12345u64;
    let randoms: Vec<u64> = std::iter::repeat_with(|| { rng = rng.wrapping_mul(6364136223846793005).wrapping_add(1); rng >> 60 }).take(8).collect();
    println!("{powers:?} {cycle} {randoms:?}");
}
```

Useful constructors: `std::iter::once(x)`, `repeat(x)`, `repeat_with(f)`, `successors(first, f)`, `from_fn(f)`, `empty()`, and `(a..)` ranges. When a chain gets long and hard to read, a plain `for` loop is fine; clarity wins. The `itertools` crate adds many more adapters (`sorted`, `group_by`, `tuple_windows`, `join`…).

:::quiz single
Why are iterator chains "zero-cost"?
- [ ] They run in parallel
- [x] Each adapter is a small struct, and after inlining the whole chain becomes one loop with no intermediate collections
- [ ] They're cached
- [ ] The compiler converts them to SQL
> No heap allocation happens unless a consumer like `collect` asks for it.
:::

:::quiz multi
Which of these produce finite results?
- [x] `(0..).take(5).count()`
- [x] `std::iter::repeat(1).take(3).collect::<Vec<_>>()`
- [ ] `(0..).filter(|x| *x < 0).next()`
- [x] `(1..).find(|x| x * x > 50)`
> The third one searches forever for a negative number in `0..`.
:::

:::exercise An infinite prime iterator
Write `fn primes() -> impl Iterator<Item = u64>` yielding 2, 3, 5, 7, 11, … forever. Build it from `(2..)` and `filter`, with a helper `fn is_prime(n: u64) -> bool` that tries divisors up to √n (stop when `d * d > n`).
```rust starter
fn is_prime(n: u64) -> bool {
    (2..n / 2).all(|d| n % d != 0)
}

fn primes() -> impl Iterator<Item = u64> {
    (1..).filter(|&n| is_prime(n))
}
```
```rust solution
fn is_prime(n: u64) -> bool {
    if n < 2 {
        return false;
    }
    (2..).take_while(|d| d * d <= n).all(|d| n % d != 0)
}

fn primes() -> impl Iterator<Item = u64> {
    (2..).filter(|&n| is_prime(n))
}
```
```rust tests
fn main() {
    check_eq!(primes().take(10).collect::<Vec<_>>(), vec![2, 3, 5, 7, 11, 13, 17, 19, 23, 29]);
    check_eq!(primes().nth(999), Some(7919));
    check_eq!(primes().take_while(|&p| p < 100).count(), 25);
    check!(!is_prime(1));
    check!(!is_prime(4));
    check!(is_prime(97));
    cm::done();
}
```
- **L2–L4** 0 and 1 aren't prime.
- **L5** An infinite range of candidate divisors, cut off lazily at √n: O(√n) work instead of O(n). The starter's `2..n / 2` is an **empty** range for n = 4 (`2..2`), so it declared 4 prime, and it started counting from 1, which it also treated as prime.
- **L9** `impl Iterator` hides the closure-carrying type. Because the range is infinite and adapters are lazy, `primes()` costs nothing until a consumer pulls values.
:::

## 14.6 From both ends, and stopping early

**Double-ended iterators.** `.rev()`, `.next_back()` and `.rfind()` work only when the iterator can also be taken from the back. You can offer that by implementing `DoubleEndedIterator`. Front and back share one remaining range, and the walk ends when they meet:

```rust
struct Countdown { from: u32, to: u32 }       // yields from, from-1, … to

impl Iterator for Countdown {
    type Item = u32;
    fn next(&mut self) -> Option<u32> {
        if self.from < self.to { return None; }
        self.from -= 1;
        Some(self.from + 1)
    }
    fn size_hint(&self) -> (usize, Option<usize>) {
        let n = (self.from + 1).saturating_sub(self.to) as usize;
        (n, Some(n))                          // lets collect() allocate once
    }
}

impl DoubleEndedIterator for Countdown {
    fn next_back(&mut self) -> Option<u32> {
        if self.from < self.to { return None; }
        self.to += 1;
        Some(self.to - 1)
    }
}

fn main() {
    println!("{:?}", Countdown { from: 5, to: 1 }.collect::<Vec<_>>());
    println!("{:?}", Countdown { from: 5, to: 1 }.rev().collect::<Vec<_>>());
    let mut c = Countdown { from: 5, to: 1 };
    println!("{:?} {:?} {:?}", c.next(), c.next_back(), c.next());
}
```

**Stopping early.** `fold` always runs to the end. When a step can fail or finish, use its relatives:

| Method | Stops when |
|---|---|
| `try_fold` | the closure returns `None`, `Err` or `ControlFlow::Break` |
| `map_while` | the closure returns `None` |
| `take_while` | the condition is false |
| `sum::<Result<_, _>>()` | an item is an `Err` |
| `collect::<Option<Vec<_>>>()` | an item is `None` |

```rust
fn main() {
    let sum = [100u8, 100, 100].iter().try_fold(0u8, |acc, &x| acc.checked_add(x));
    println!("{sum:?}");                                       // None: it would overflow
    let nums: Vec<i32> = "3 1 4 x 9".split(' ').map_while(|w| w.parse().ok()).collect();
    println!("{nums:?}");
    let all: Result<i32, _> = "3 1 4 x 9".split(' ').map(|w| w.parse::<i32>()).sum();
    println!("{}", all.is_err());
}
```

:::quiz single
Which call can't work on `(1..)`, the endless range?
- [ ] `.take(3)`
- [ ] `.map(|x| x * 2)`
- [x] `.rev()`
- [ ] `.find(|x| x % 7 == 0)`
> There's no last element to start from. `RangeFrom` doesn't implement `DoubleEndedIterator`, so this is a compile error.
:::

:::exercise Balanced brackets with try_fold
Write `fn balanced(s: &str) -> bool`: the round brackets of `s` must match. The depth may never go below zero and must end at zero. Use `try_fold`, so that the walk stops at the first bad bracket. Other characters are ignored.
```rust starter
fn balanced(s: &str) -> bool {
    s.chars().filter(|&c| c == '(').count() == s.chars().filter(|&c| c == ')').count()
}
```
```rust solution
fn balanced(s: &str) -> bool {
    s.chars().try_fold(0u32, |depth, c| match c {
        '(' => Some(depth + 1),
        ')' => depth.checked_sub(1),
        _ => Some(depth),
    }) == Some(0)
}
```
```rust tests
fn main() {
    check!(balanced("(a(b)c)"));
    check!(balanced("no brackets"));
    check!(!balanced(")("));
    check!(!balanced("(()"));
    check!(!balanced("())"));
    check!(balanced(""));
    cm::done();
}
```
- **L2** The accumulator is the current depth.
- **L4** `checked_sub` gives `None` when the depth is already 0, and `try_fold` stops there. The starter only counted, so it accepted `)(`.
- **L6** A finished walk returns `Some(depth)`, and only depth 0 is balanced.
:::

## This module on one page

- `Fn` reads its captures, `FnMut` changes them, `FnOnce` consumes them.
- `move` puts the captured values into the closure. Threads need it.
- `iter()` lends, `iter_mut()` lends for writing, `into_iter()` gives away.
- Adapters are lazy. Without a consumer nothing happens.
- Pipelines compile to the same machine code as hand-written loops, or better.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `v.iter().map(…);` that does nothing | add a consumer, or use a `for` loop |
| `collect()` followed by another `iter()` | continue the chain |
| A ten-step chain that nobody can read | name the intermediate steps |

## Module project: a stock-analysis pipeline

**Goal.** Analyse a daily price series using only closures and iterator chains: generate a reproducible random-walk series with a stateful closure; compute daily returns, volatility, the best and worst days, and the **maximum drawdown** (the largest peak-to-trough fall); then backtest a **moving-average crossover** strategy (hold the stock while the 5-day average is above the 20-day average, stay in cash otherwise) and compare it with buy-and-hold. Every computation is a pipeline: `windows`, `zip`, `scan`, `fold`, `max_by`, `filter`, `sum`.

:::answer Full solution with line-by-line explanation
```rust
fn price_series(days: usize, seed: u64) -> Vec<f64> {
    let mut state = seed;
    let mut uniform = move || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state >> 11) as f64 / (1u64 << 53) as f64
    };
    std::iter::successors(Some(100.0), |&p| {
        let shock = (uniform() + uniform() + uniform() - 1.5) * 0.03;
        Some(p * (1.0 + 0.0004 + shock))
    })
    .take(days)
    .collect()
}

fn sma(prices: &[f64], n: usize) -> Vec<Option<f64>> {
    (0..prices.len())
        .map(|i| (i + 1 >= n).then(|| prices[i + 1 - n..=i].iter().sum::<f64>() / n as f64))
        .collect()
}

fn max_drawdown(prices: &[f64]) -> (f64, usize, usize) {
    prices
        .iter()
        .enumerate()
        .scan((f64::MIN, 0), |peak, (i, &p)| {
            if p > peak.0 {
                *peak = (p, i);
            }
            Some((1.0 - p / peak.0, peak.1, i))
        })
        .fold((0.0, 0, 0), |best, cur| if cur.0 > best.0 { cur } else { best })
}

fn main() {
    let prices = price_series(250, 2026);
    let returns: Vec<f64> = prices.windows(2).map(|w| w[1] / w[0] - 1.0).collect();

    let mean = returns.iter().sum::<f64>() / returns.len() as f64;
    let var = returns.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / (returns.len() - 1) as f64;
    let vol_annual = var.sqrt() * 252f64.sqrt();
    let (best_day, best) = returns.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).unwrap();
    let (worst_day, worst) = returns.iter().enumerate().min_by(|a, b| a.1.total_cmp(b.1)).unwrap();
    let up_days = returns.iter().filter(|&&r| r > 0.0).count();
    let (dd, peak_day, trough_day) = max_drawdown(&prices);

    println!("{} trading days: {:.2} -> {:.2}", prices.len(), prices[0], prices[prices.len() - 1]);
    println!("mean daily return {:+.3}%, annualised volatility {:.1}%", mean * 100.0, vol_annual * 100.0);
    println!("up days {up_days}/{}; best day #{} {:+.2}%, worst day #{} {:+.2}%",
             returns.len(), best_day + 1, best * 100.0, worst_day + 1, worst * 100.0);
    println!("max drawdown {:.1}% (peak on day {peak_day}, trough on day {trough_day})", dd * 100.0);

    let fast = sma(&prices, 5);
    let slow = sma(&prices, 20);
    let in_market: Vec<bool> = fast.iter().zip(&slow).map(|(f, s)| matches!((f, s), (Some(f), Some(s)) if f > s)).collect();
    let strategy = in_market.iter().zip(&returns).fold(1.0, |equity, (&holding, &r)| if holding { equity * (1.0 + r) } else { equity });
    let trades = in_market.windows(2).filter(|w| w[0] != w[1]).count();
    let buy_hold = prices[prices.len() - 1] / prices[0];
    println!("SMA(5/20) crossover: {:+.1}% with {trades} switches; buy-and-hold: {:+.1}%",
             (strategy - 1.0) * 100.0, (buy_hold - 1.0) * 100.0);

    let (lo, hi) = prices.iter().fold((f64::MAX, f64::MIN), |(lo, hi), &x| (lo.min(x), hi.max(x)));
    let bars = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
    let spark: String = prices.iter().step_by(5)
        .map(|&p| bars[(((p - lo) / (hi - lo)) * 7.0).round() as usize])
        .collect();
    println!("{spark}");
}
```
- **L1–L8** A random-number generator as a **stateful closure**: `move` gives it ownership of `state`, and each call updates it (an `FnMut`). The xorshift steps scramble the bits; the top 53 bits become a uniform number in [0, 1).
- **L9–L15** `successors` builds the series lazily: each price is the previous one times (1 + drift + shock), where the sum of three uniforms gives a roughly bell-shaped shock. `take(days)` makes it finite, and only then does `collect` run the closures.
- **L17–L21** A simple moving average for every day: `bool::then` returns `Some(average)` once a full window is available, `None` before. Each average is a slice sum.
- **L23–L34** Maximum drawdown in one pass: `scan` carries the running peak (value and day) as its state, and emits the drawdown from that peak for every day; `fold` keeps the largest.
- **L38** Daily returns from consecutive pairs with `windows(2)`.
- **L40–L42** Mean, sample variance and annualised volatility (daily standard deviation × √252 trading days).
- **L43–L44** Best and worst days: floats aren't `Ord`, so `max_by` with `total_cmp`.
- **L45–L46** Counting up days, and the drawdown.
- **L54–L56** Strategy signal per day: in the market only when both averages exist and the fast one is above the slow one — a `matches!` with a guard. `zip` pairs each day's signal with the next day's return (the decision is made at the close, the return is earned the following day).
- **L57** Compound the equity only on days in the market.
- **L58** Count switches between in and out: adjacent pairs that differ.
- **L63–L68** A sparkline of every fifth price: one `fold` finds the lowest and highest prices, then each price is scaled into one of eight bar heights.

Output:

```text
250 trading days: 100.00 -> 94.63
mean daily return -0.012%, annualised volatility 23.2%
up days 116/249; best day #155 +3.78%, worst day #163 -3.30%
max drawdown 16.1% (peak on day 12, trough on day 192)
SMA(5/20) crossover: -14.4% with 15 switches; buy-and-hold: -5.4%
▆▆▇▆▆▅▄▃▄▅▆▅▆▆▆█▆▅▅▅▄▆▇▅▄▄▃▄▃▃▃▄▅▄▄▃▃▁▁▁▂▂▁▃▂▃▂▃▃▃
```

With this seed, the market drifts sideways and down, and the crossover strategy does **worse** than simply holding: in a choppy market, moving averages cross back and forth (15 switches) and the strategy keeps buying after rises and selling after falls. Change the seed or the window lengths and the ranking changes — which is exactly why one backtest proves nothing about a strategy.
:::

## Five books, one chapter

:::merge
all: Closures capture, iterators are lazy, and the abstraction costs nothing at run time.
trpl | presents both as functional features and then improves its command-line program with them.
progrust | has a chapter for each, with every adapter and consumer and how to write your own (section 14.6 here).
inaction | uses closures mainly to start threads.
rustaceans | explains what a closure really is: a struct with a call method, and what that means for `dyn Fn` and function pointers.
differ: *Rust in Action* introduces closures in the chapter on threads. If you met them there first, `move` seems to belong to every closure. It doesn't.
:::

**Further reading on this topic**

:::books
effective | Items 2 and 9 | Closures as parameters, and iterators instead of loops
perfbook | Iterators | When a chain helps the optimiser, and when it doesn't
:::
