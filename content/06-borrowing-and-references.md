---
title: ★ Borrowing and References
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 14 h
summary: Using a value without owning it. Shared references (&T) and mutable references (&mut T); the borrowing rule - many readers or one writer, never both - and the memory bugs it prevents; how long a borrow lasts (non-lexical lifetimes) and why references can never dangle; borrowing in function signatures, &str and &[T] parameters, and reborrowing; and a catalogue of borrow-checker errors with their standard fixes. Project: a linear-equation solver working in place on borrowed rows.
tag: Look without taking: references, and the rule that makes them safe.
first: 1,2,3,4
---

Module 5 ended with a clumsy pattern: to let a function look at a `String`, we moved it in and moved it back out. **Borrowing** fixes that. A **reference** lets code use a value without taking ownership, and the **borrow checker** proves, at compile time, that every reference is valid for as long as it's used. This module is where Rust's safety guarantees are actually enforced.

:::start
plain: Borrowing is lending a document. Many people may read it at the same time. But if someone is editing, nobody else may read or write until the editor is finished.
can: choose between `&T`, `&mut T` and `T` for a parameter
can: explain the "many readers or one writer" rule
can: repair the most common borrow-checker errors
words: reference, borrow, mutable reference, dereference, borrow checker, dangling pointer, aliasing, iterator invalidation
:::

## 6.1 References

`&x` creates a **shared reference** to `x`: a pointer that lets you read `x` but not change it, and doesn't own it. When the reference goes away, nothing is freed, because it never owned anything.

```rust
fn calculate_length(s: &String) -> usize {   // s borrows a String
    s.len()
}                                            // s goes out of scope; the String is NOT dropped

fn main() {
    let s1 = String::from("hello");
    let len = calculate_length(&s1);         // lend s1, keep ownership
    println!("'{s1}' has {len} bytes");      // s1 is still ours

    let r = &s1;
    let rr = &r;                             // a reference to a reference
    println!("{} {} {}", *r, r.len(), rr.len());   // `.` follows references automatically
}
```

:::mem A reference is a pointer to someone else's value; dropping it frees nothing
```rust
fn calculate_length(s: &String) -> usize {
    s.len()
}

fn main() {
    let s1 = String::from("hello");
    let len = calculate_length(&s1);
    println!("{s1} {len}");
}
```
@ 6 | main owns s1 and its heap block
stack main
  s1 : String = ptr->#b1 | len=5 | cap=5 *
  len : usize = ?
heap
  #b1 : [u8; 5] = h | e | l | l | o
@ 2 | the parameter s is a reference: one pointer, to main's s1
stack main
  s1 : String = ptr->#b1 | len=5 | cap=5
  len : usize = ?
stack calculate_length
  s : &String -> main.s1 *
heap
  #b1 : [u8; 5] = h | e | l | l | o
@ 7 | the borrow ended; s1 still owns the block and is still usable
stack main
  s1 : String = ptr->#b1 | len=5 | cap=5
  len : usize = 5 *
heap
  #b1 : [u8; 5] = h | e | l | l | o
:::

Facts about references:

- A reference is just an address (8 bytes on 64-bit), so passing `&big_value` is cheap whatever the value's size.
- `*r` **dereferences**: it's the value `r` points to. For method calls and field access you rarely write `*`, because `.` dereferences automatically: `r.len()` means `(*r).len()`.
- References are **never null** and **never dangling** in safe Rust. "Maybe a reference" is written `Option<&T>`.
- Comparison operators compare the values, not the addresses: `&a == &b` is true if `a == b`. To compare addresses, use `std::ptr::eq(r1, r2)`.

:::quiz single
What happens to the `String` when a function taking `s: &String` returns?
- [ ] It is dropped
- [x] Nothing: the function only borrowed it, so its owner still has it
- [ ] It is moved back to the caller
- [ ] It is copied
> Only owners drop values. A reference going out of scope just stops pointing.
:::

:::quiz multi
Which statements about shared references are true?
- [x] A reference is a pointer that does not own its target
- [x] `r.len()` works without writing `(*r).len()`
- [ ] A reference can be null
- [x] Passing `&v` to a function is cheap even if `v` is very large
> For "maybe no value", Rust uses `Option<&T>`, which compiles to a single pointer where `None` is represented by null.
:::

:::exercise Statistics without taking ownership
Write `fn stats(v: &Vec<i32>) -> Option<(i32, i32, f64)>` returning the minimum, the maximum and the mean of the values, or `None` for an empty vector. The tests check that the vector is still usable afterwards — which it always will be, since the function only borrows it.
```rust starter
fn stats(v: &Vec<i32>) -> Option<(i32, i32, f64)> {
    let mut min = 0;
    let mut max = 0;
    let mut sum = 0;
    for x in v {
        if *x < min { min = *x; }
        if *x > max { max = *x; }
        sum += *x;
    }
    Some((min, max, sum as f64 / v.len() as f64))
}
```
```rust solution
fn stats(v: &Vec<i32>) -> Option<(i32, i32, f64)> {
    let first = *v.first()?;
    let mut min = first;
    let mut max = first;
    let mut sum: i64 = 0;
    for &x in v {
        min = min.min(x);
        max = max.max(x);
        sum += x as i64;
    }
    Some((min, max, sum as f64 / v.len() as f64))
}
```
```rust tests
fn main() {
    let v = vec![4, -2, 9, 1];
    check_eq!(stats(&v), Some((-2, 9, 3.0)));
    check_eq!(v.len(), 4);
    check_eq!(stats(&vec![5, 7, 6]), Some((5, 7, 6.0)));
    check_eq!(stats(&vec![]), None);
    check_eq!(stats(&vec![i32::MAX, i32::MAX]), Some((i32::MAX, i32::MAX, i32::MAX as f64)));
    cm::done();
}
```
- **L2** `v.first()` returns an `Option<&i32>`; the `?` operator returns `None` from the whole function if the vector is empty (Module 10 explains `?`). Otherwise `*` copies the first number out of the reference. Starting `min` and `max` at a real element is essential: the starter started both at 0, so `[5, 7, 6]` reported a minimum of 0.
- **L5** Sum in `i64`: two `i32::MAX` values overflow an `i32` (the starter panicked on the last test).
- **L6** `for &x in v` iterates over `&i32` items and the `&x` pattern copies each number out, so the body can use `x` directly instead of `*x`.
:::

## 6.2 Mutable references and the borrowing rule

`&mut x` creates a **mutable reference**, which allows changing `x` (the variable must be declared `mut`). Mutable references come with the one rule that defines Rust:

> At any given time, a value can have **either** any number of shared references (`&T`) **or** exactly one mutable reference (`&mut T`) — never both.

In short: **aliasing XOR mutation**. Many readers, or one writer.

```rust
fn main() {
    let mut s = String::from("hello");
    {
        let r1 = &s;
        let r2 = &s;                      // many readers: fine
        println!("{r1} {r2}");
    }
    let w = &mut s;                       // one writer: fine, no readers exist now
    w.push_str(", world");
    println!("{s}");
}
```

```rust error E0499
fn main() {
    let mut s = String::from("hello");
    let a = &mut s;
    let b = &mut s;                       // a second writer while `a` is still in use
    a.push('!');
    b.push('?');
}
```

```rust error E0502
fn main() {
    let mut v = vec![1, 2, 3];
    let first = &v[0];                    // a reader…
    v.push(4);                            // …and a writer at the same time
    println!("{first}");
}
```

That last error isn't pedantry; it prevents a real memory bug. `push` may need more capacity, and then `Vec` allocates a new block, copies the elements and **frees the old block** — leaving `first` pointing into freed memory. In C++ this is the infamous *iterator invalidation* bug; in Rust it doesn't compile.

:::figure Why a reader and a writer can't coexist: the writer may move the data the reader is pointing at
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<defs><marker id="ah61" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker>
<marker id="ah62" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<g class="mono sm">
<text x="20" y="22" class="b">before v.push(4)</text>
<rect class="boxa" x="20" y="34" width="110" height="30"/><text x="75" y="54" text-anchor="middle">v (cap 3)</text>
<rect class="boxg" x="220" y="34" width="40" height="30"/><text x="240" y="54" text-anchor="middle">1</text>
<rect class="boxg" x="260" y="34" width="40" height="30"/><text x="280" y="54" text-anchor="middle">2</text>
<rect class="boxg" x="300" y="34" width="40" height="30"/><text x="320" y="54" text-anchor="middle">3</text>
<rect class="box" x="20" y="74" width="110" height="30"/><text x="75" y="94" text-anchor="middle">first</text>
<text x="20" y="132" class="b">after v.push(4) reallocates</text>
<rect class="boxa" x="20" y="144" width="110" height="30"/><text x="75" y="164" text-anchor="middle">v (cap 6)</text>
<rect class="boxr" x="220" y="144" width="120" height="30"/><text x="280" y="164" text-anchor="middle">freed</text>
<rect class="boxg" x="430" y="144" width="40" height="30"/><text x="450" y="164" text-anchor="middle">1</text>
<rect class="boxg" x="470" y="144" width="40" height="30"/><text x="490" y="164" text-anchor="middle">2</text>
<rect class="boxg" x="510" y="144" width="40" height="30"/><text x="530" y="164" text-anchor="middle">3</text>
<rect class="boxg" x="550" y="144" width="40" height="30"/><text x="570" y="164" text-anchor="middle">4</text>
</g>
<line class="lnA" x1="130" y1="49" x2="216" y2="49" marker-end="url(#ah61)"/>
<line class="lnA" x1="130" y1="89" x2="236" y2="66" marker-end="url(#ah61)"/>
<path class="lnA" d="M130,159 C250,195 380,195 428,162" fill="none" marker-end="url(#ah61)"/>
<path d="M75,104 C75,125 230,120 236,142" class="lnM" fill="none" marker-end="url(#ah62)"/>
<text x="400" y="100" class="sm t-bad">first would now dangle into freed memory,</text>
<text x="400" y="116" class="sm t-bad">so Rust rejects the push while first is alive</text>
</svg>
:::

The same rule gives Rust **thread safety** for free (Module 20): two threads can't both hold a `&mut` to the same data, and nobody can read while someone writes, so data races are compile errors.

:::quiz single
Which combination of borrows of one variable may be alive at the same time?
- [ ] One `&mut` and one `&`
- [ ] Two `&mut`
- [x] Any number of `&`
- [ ] Any number of `&mut`, as long as they're in different functions
> Many shared references, or exactly one mutable reference.
:::

:::quiz multi
Which bugs does the "aliasing XOR mutation" rule prevent?
- [x] Reading an element through a reference after the vector reallocated
- [x] Two parts of the program modifying the same value at the same time
- [x] Data races between threads
- [ ] Integer overflow
> Overflow is handled separately (debug-mode checks, Module 2).
:::

:::exercise Add a bonus to every score
Write `fn add_bonus(scores: &mut Vec<u32>, bonus: u32)` that adds `bonus` to every score **in place**, capping each at 100 (`saturating_add` then `min(100)`). Iterate with `for s in scores.iter_mut()`: each `s` is a `&mut u32` into the vector, and `*s = …` writes through it.
```rust starter
fn add_bonus(scores: &mut Vec<u32>, bonus: u32) {
    for i in 0..scores.len() {
        let mut s = scores[i];
        s = s.saturating_add(bonus).min(100);
    }
}
```
```rust solution
fn add_bonus(scores: &mut Vec<u32>, bonus: u32) {
    for s in scores.iter_mut() {
        *s = s.saturating_add(bonus).min(100);
    }
}
```
```rust tests
fn main() {
    let mut v = vec![50, 95, 0];
    add_bonus(&mut v, 10);
    check_eq!(v, vec![60, 100, 10]);
    let mut big = vec![u32::MAX - 1];
    add_bonus(&mut big, 5);
    check_eq!(big, vec![100]);
    let mut empty: Vec<u32> = vec![];
    add_bonus(&mut empty, 3);
    check_eq!(empty.len(), 0);
    cm::done();
}
```
- **L2** `iter_mut()` mutably borrows the vector and yields one `&mut u32` per element; the borrow ends when the loop does.
- **L3** Write through the reference with `*s = …`. On the right-hand side, `s.saturating_add(…)` auto-dereferences. The starter copied each element into a local variable (`u32` is `Copy`) and changed the **copy**, so the vector never changed. The compiler even warned that the new value of `s` was never read.
:::

## 6.3 How long a borrow lasts, and why references can't dangle

A borrow lasts from where the reference is created to its **last use** — not to the end of the block. This is called **non-lexical lifetimes** (NLL), and it makes many reasonable programs compile:

```rust
fn main() {
    let mut v = vec![1, 2, 3];
    let first = &v[0];
    println!("first = {first}");     // last use of `first`: the shared borrow ends here
    v.push(4);                       // so a mutable borrow is fine now
    println!("{v:?}");
}
```

The other half of the borrow checker's job is to make sure **no reference outlives the value it points to**. In C, returning a pointer to a local variable compiles and crashes later; in Rust:

```rust error E0106
fn dangle() -> &String {             // a reference to... what?
    let s = String::from("temporary");
    &s                               // s is dropped at the end of the function
}

fn main() {
    let r = dangle();
    println!("{r}");
}
```

```rust error E0597
fn main() {
    let r;
    {
        let x = 5;
        r = &x;                      // x lives only inside this block
    }
    println!("{r}");                 // ...but r is used after it
}
```

:::figure The borrow checker compares two regions: how long each reference is used, and how long the value it points to lives. The first must fit inside the second
<svg class="dg" viewBox="0 0 680 150" width="680" role="img">
<g class="mono sm">
<text x="20" y="24">let r;</text>
<text x="20" y="44">{</text>
<text x="40" y="64">let x = 5;</text>
<text x="40" y="84">r = &amp;x;</text>
<text x="20" y="104">}</text>
<text x="20" y="124">println!("{r}");</text>
</g>
<rect x="250" y="52" width="16" height="44" class="boxg"/><text x="276" y="78" class="sm">'x: x is alive</text>
<rect x="420" y="72" width="16" height="58" class="boxr"/><text x="446" y="102" class="sm t-bad">'r: r is used</text>
<text x="446" y="120" class="sm t-bad">'r is not inside 'x → error E0597</text>
</svg>
:::

The fix is always to make the owner live long enough, or to return an **owned** value instead of a reference: `fn make() -> String` is perfectly fine.

:::quiz single
Under non-lexical lifetimes, when does `let r = &v;` stop borrowing `v`?
- [ ] At the end of the enclosing block
- [x] After the last place `r` is used
- [ ] When `v` is dropped
- [ ] Never
> That's why `let first = &v[0]; println!("{first}"); v.push(4);` compiles: the borrow is over before the push.
:::

:::quiz multi
Which functions compile?
- [x] `fn f() -> String { String::from("x") }`
- [ ] `fn f() -> &String { let s = String::from("x"); &s }`
- [x] `fn f(s: &String) -> &String { s }`
- [x] `fn f() -> &'static str { "literal" }`
> Returning a reference is fine if it points to data the caller already had (or to data that lives forever, like a string literal).
:::

:::exercise Move the maximum to the front
Write `fn max_to_front(v: &mut Vec<i32>)` that swaps the largest element (the first one, if several tie) with the element at index 0. Structure it in two phases: first find the **index** of the maximum using only reads, then mutate with `v.swap(0, i)`. Keeping an index instead of a reference is the standard way to avoid holding a borrow across a mutation.
```rust starter
fn max_to_front(v: &mut Vec<i32>) {
    let mut best = 0;
    for i in 0..v.len() {
        if v[i] < v[best] {
            best = i;
        }
    }
    v.swap(0, best);
}
```
```rust solution
fn max_to_front(v: &mut Vec<i32>) {
    let mut best = 0;
    for i in 1..v.len() {
        if v[i] > v[best] {
            best = i;
        }
    }
    if !v.is_empty() {
        v.swap(0, best);
    }
}
```
```rust tests
fn main() {
    let mut a = vec![3, 9, 4, 9];
    max_to_front(&mut a);
    check_eq!(a, vec![9, 3, 4, 9]);
    let mut b = vec![7];
    max_to_front(&mut b);
    check_eq!(b, vec![7]);
    let mut c: Vec<i32> = vec![];
    max_to_front(&mut c);
    check_eq!(c, Vec::<i32>::new());
    let mut d = vec![-5, -1, -3];
    max_to_front(&mut d);
    check_eq!(d, vec![-1, -5, -3]);
    cm::done();
}
```
- **L2–L7** Phase 1, reads only. `best` is a plain `usize`, which holds no borrow, so the vector is free to be mutated afterwards. The starter compared with `<`, so it moved the **minimum** to the front.
- **L8–L10** Phase 2, the mutation. `swap(0, 0)` on an empty vector would panic (index out of bounds), so guard it. Had we stored `let best = &v[i]` (a reference) instead of an index, the `swap` would be rejected with E0502 while `best` was still in use.
:::

## 6.4 Borrowing in function signatures

Choosing parameter types is choosing ownership:

| Parameter | Meaning | Caller writes |
|---|---|---|
| `s: String` | takes ownership (consumes) | `f(s)` (moves) or `f(s.clone())` |
| `s: &String` | reads a `String` | `f(&s)` |
| `s: &str` | reads **any** text: a `String`, a literal, a slice | `f(&s)`, `f("lit")`, `f(&s[1..])` |
| `s: &mut String` | modifies the caller's `String` | `f(&mut s)` |

**Prefer `&str` over `&String` and `&[T]` over `&Vec<T>`** for read-only parameters. Thanks to **deref coercion**, `&String` converts to `&str` and `&Vec<T>` to `&[T]` automatically at the call site, so the more general signature accepts strictly more callers. (`str` and slices are Module 7.)

A function may also **return** a reference, as long as it points into one of its inputs. The output's lifetime is then tied to that input:

```rust
fn first_word(s: &str) -> &str {         // the result borrows from s
    match s.find(' ') {
        Some(i) => &s[..i],
        None => s,
    }
}

fn main() {
    let sentence = String::from("hello wonderful world");
    let w = first_word(&sentence);       // a view into sentence: no copy
    println!("{w}");
    // drop(sentence);                   // error: sentence is still borrowed by w
    println!("{}", first_word("literal text works too"));
}
```

**Reborrowing.** When you pass a `&mut T` you hold into another function, Rust implicitly reborrows it (`&mut *r`) for the duration of the call, so you can keep using `r` afterwards:

```rust
fn add_one(x: &mut i32) { *x += 1; }

fn main() {
    let mut n = 0;
    let r = &mut n;
    add_one(r);      // reborrows *r for this call only
    add_one(r);      // r is still usable
    println!("{n}");
}
```

:::quiz single
Why is `fn count(s: &str)` usually better than `fn count(s: &String)`?
- [ ] `&str` is faster to dereference
- [x] It accepts string literals and slices as well as `&String` (which coerces to `&str`)
- [ ] `&String` can't be read
- [ ] `&str` owns the text
> Accept the most general borrowed type that does the job.
:::

:::quiz multi
Given `fn f(v: &[i32]) -> &i32`, which statements are true?
- [x] The returned reference points into the slice passed in
- [x] The caller can't modify the vector while it still uses the returned reference
- [x] It can be called with `&my_vec`, where `my_vec: Vec<i32>`
- [ ] It could return a reference to a local `i32` created inside `f`
> The output borrows from the input: Module 11 spells this out with lifetime annotations.
:::

:::exercise Split a key=value pair without copying
Write `fn split_pair(s: &str) -> Option<(&str, &str)>` that splits `"key = value"` at the **first** `=` and returns both sides with surrounding whitespace trimmed, as slices of the input (no allocation). Return `None` if there's no `=` or if the key is empty. Use `s.find('=')`, slicing `&s[..i]` and `&s[i + 1..]`, and `.trim()`.
```rust starter
fn split_pair(s: &str) -> Option<(&str, &str)> {
    let i = s.rfind('=')?;
    Some((&s[..i], &s[i + 1..]))
}
```
```rust solution
fn split_pair(s: &str) -> Option<(&str, &str)> {
    let i = s.find('=')?;
    let key = s[..i].trim();
    let value = s[i + 1..].trim();
    if key.is_empty() {
        return None;
    }
    Some((key, value))
}
```
```rust tests
fn main() {
    check_eq!(split_pair("name = Ferris"), Some(("name", "Ferris")));
    check_eq!(split_pair("url=http://x.y/?a=b"), Some(("url", "http://x.y/?a=b")));
    check_eq!(split_pair("empty ="), Some(("empty", "")));
    check_eq!(split_pair("no equals"), None);
    check_eq!(split_pair("  = value"), None);
    let line = String::from("k=v");
    let (k, _) = split_pair(&line).unwrap();
    check!(std::ptr::eq(k.as_ptr(), line.as_ptr()));
    cm::done();
}
```
- **L1** No lifetime annotations are needed: with exactly one reference input, the compiler assumes the outputs borrow from it (lifetime *elision*, Module 11).
- **L2** The **first** `=`: values may contain `=` themselves, as in URLs. The starter's `rfind` split at the last one, and didn't trim.
- **L3–L4** Slicing and `trim` both produce `&str` views into the original bytes; nothing is copied, as the last test checks with `std::ptr::eq`.
- **L5–L7** Reject a missing key.
:::

## 6.5 Living with the borrow checker

Most borrow errors fall into a handful of patterns, each with a standard fix:

| Symptom | Fix |
|---|---|
| Reading something, then mutating, while the read reference is still alive | Copy out what you need first (`let n = v.len();`), or finish using the reference before mutating |
| Holding a reference into a collection across a mutation of it | Store an **index** or a key instead of a reference |
| Needing `&mut` to two elements of one slice | `split_at_mut`, `swap`, or `get_disjoint_mut([i, j])` |
| A method needs `&mut self` while you hold `&self.field` | Restructure: borrow the fields separately (`let a = &mut self.a; let b = &self.b;`), since the checker tracks fields independently |
| Inserting into a map after looking up | The **entry API**: `map.entry(k).or_insert(0)` (Module 12) |
| Genuinely shared ownership | `Rc`/`Arc` and interior mutability (Modules 15, 20) — not as a first resort |
| You just need a copy | `.clone()`, consciously: it costs an allocation |

`split_at_mut` is worth seeing: the compiler can't tell that `&mut v[0]` and `&mut v[1]` don't overlap, but `split_at_mut` returns two **non-overlapping** mutable slices, which it can:

```rust
fn main() {
    let mut v = vec![1, 2, 3, 4, 5, 6];
    let (left, right) = v.split_at_mut(3);   // left = [1,2,3], right = [4,5,6]
    left[0] += right[0];                      // two &mut borrows, provably disjoint
    right[2] *= left[1];
    println!("{v:?}");

    let n = v.len();                          // copy out the length first…
    v.push(n as i32);                         // …so no borrow is alive during the push
    v.push(v.len() as i32);                   // also fine: two-phase borrows evaluate the argument first
    println!("{v:?}");
}
```

```rust error E0499
fn main() {
    let mut v = vec![1, 2, 3];
    let a = &mut v[0];
    let b = &mut v[2];      // the checker can't prove these don't overlap
    *a += *b;
}
```

:::quiz single
Why does `let a = &mut v[0]; let b = &mut v[2];` fail while `v.split_at_mut(1)` succeeds?
- [ ] `split_at_mut` disables the borrow checker
- [x] Indexing borrows the whole vector mutably each time; `split_at_mut` returns two slices whose non-overlap is guaranteed by its implementation
- [ ] Index 2 is out of bounds
- [ ] Mutable references to vector elements are never allowed
> `split_at_mut` uses a little `unsafe` code inside, proven correct once, behind a safe interface: a pattern you'll meet again in Module 22.
:::

:::quiz multi
Which are good ways to fix "cannot borrow `v` as mutable because it is also borrowed as immutable"?
- [x] Use the immutable reference for the last time before the mutation
- [x] Store an index instead of a reference
- [x] Copy the needed value out of the reference before mutating
- [ ] Wrap everything in `unsafe`
> `unsafe` doesn't turn off the borrow checker for references at all; it only unlocks raw pointers and a few other operations.
:::

:::exercise Fold the second half into the first
Write `fn fold_half(v: &mut [i32])` that adds each element of the second half into the matching element of the first half — `v[i] += v[mid + i]`, where `mid = v.len() / 2` — and then sets those second-half elements to 0. With an odd length, the second half is one element longer, and its extra last element is left as it is. Use `let (a, b) = v.split_at_mut(mid);` and walk both halves together with `a.iter_mut().zip(b.iter_mut())`, which stops at the shorter one.
```rust starter
fn fold_half(v: &mut [i32]) {
    let mid = v.len() / 2;
    for i in 0..mid {
        v[mid + i] += v[i];
        v[i] = 0;
    }
}
```
```rust solution
fn fold_half(v: &mut [i32]) {
    let mid = v.len() / 2;
    let (a, b) = v.split_at_mut(mid);
    for (x, y) in a.iter_mut().zip(b.iter_mut()) {
        *x += *y;
        *y = 0;
    }
}
```
```rust tests
fn main() {
    let mut v = [1, 2, 3, 10, 20, 30];
    fold_half(&mut v);
    check_eq!(v, [11, 22, 33, 0, 0, 0]);
    let mut w = [1, 2, 100, 200, 7];
    fold_half(&mut w);
    check_eq!(w, [101, 202, 0, 0, 7]);
    let mut e: [i32; 0] = [];
    fold_half(&mut e);
    check_eq!(e.len(), 0);
    cm::done();
}
```
- **L3** Two disjoint mutable views: `a` is `v[..mid]`, `b` is `v[mid..]`. For odd lengths, `b` is one longer.
- **L4** `zip` pairs `a[0]` with `b[0]`, `a[1]` with `b[1]`, … and stops when `a` runs out, so the extra last element of an odd-length `b` is untouched.
- **L5–L6** Add into the first half and clear the second. The starter did the opposite — added the first half into the second and cleared the first — which is why the direction of data flow is worth naming in variable names.
:::

## 6.6 A field guide to borrow-checker errors

Four errors make up most of the arguments with the borrow checker. Learn the pattern once and you'll recognise it immediately.

**1. "Cannot borrow as mutable because it is also borrowed as immutable" (E0502).** A reader is still active when the writer arrives.

```rust error E0502
fn main() {
    let mut v = vec![1, 2, 3];
    let first = &v[0];
    v.push(4);                    // may move all elements to a new place
    println!("{first}");
}
```

*Repair:* finish reading first, or copy the small value out: `let first = v[0];`.

**2. "Cannot borrow as mutable more than once" (E0499).** Two writers. *Repair:* use them one after the other, or split the data (`split_at_mut`, or two different fields).

**3. "Borrowed value does not live long enough" (E0597).** The reference outlives its owner. *Repair:* move the owner to the outer scope, or return an owned value.

**4. "Cannot move out of borrowed content" (E0507).** You tried to take something that was only lent to you. *Repair:* `clone` it, `mem::take` it, or borrow it.

**The same field through a method.** The checker sees fields separately, but it doesn't look *inside* a method. A method call with `&mut self` borrows the whole struct:

```rust
struct Log { lines: Vec<String>, count: usize }

impl Log {
    fn bump(&mut self) { self.count += 1; }

    fn scan(&mut self) {
        // for line in &self.lines { if line.contains("error") { self.bump(); } }  // E0502
        for line in &self.lines {
            if line.contains("error") { self.count += 1; }     // a different field: accepted
        }
    }
}

fn main() {
    let mut log = Log { lines: vec!["ok".into(), "error 7".into()], count: 0 };
    log.scan();
    log.bump();
    println!("{}", log.count);
}
```

*Repair:* touch the field directly, as here, or compute the answer first and call the method afterwards.

:::quiz single
Why does `v.push(4)` conflict with a reference to `v[0]`, which it doesn't change?
- [ ] `push` always changes element 0
- [x] `push` may move the elements to a larger block, which would leave the reference dangling
- [ ] References to integers aren't allowed
- [ ] It's a limitation that a newer compiler will lift
> This bug, called iterator invalidation, is common in C++. Rust turns it into a compile error.
:::

:::exercise Count and mark
`flag_errors` should replace every line that contains `"error"` by its upper-case form and return how many it changed. The starter works on a copy, so the caller never sees the change. Change the lines in place.
```rust starter
fn flag_errors(lines: &mut Vec<String>) -> usize {
    let mut changed = 0;
    for mut line in lines.clone() {
        if line.contains("error") {
            line = line.to_uppercase();
            changed += line.len().min(1);
        }
    }
    changed
}
```
```rust solution
fn flag_errors(lines: &mut [String]) -> usize {
    let mut changed = 0;
    for line in lines.iter_mut() {
        if line.contains("error") {
            *line = line.to_uppercase();
            changed += 1;
        }
    }
    changed
}
```
```rust tests
fn main() {
    let mut l = vec!["ok".to_string(), "error 7".to_string(), "an error".to_string()];
    check_eq!(flag_errors(&mut l), 2);
    check_eq!(l, vec!["ok", "ERROR 7", "AN ERROR"]);
    check_eq!(flag_errors(&mut l), 0);
    cm::done();
}
```
- **L1** The function changes elements but never adds or removes any, so a mutable slice is enough.
- **L3** `iter_mut` lends one element at a time for writing.
- **L5** `line.to_uppercase()` reads the old text and builds a new `String`. The `*` stores it in the caller's vector, and the old one is dropped.
:::

## This module on one page

- `&T` reads, `&mut T` writes, `T` takes over.
- At any moment: any number of `&T`, **or** exactly one `&mut T`.
- A borrow ends at its last use, not at the closing brace.
- A reference can never outlive what it points to.
- Method calls add `&` or `&mut` for you.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Holding a reference while the collection grows | keep an index, or copy the value |
| `&String`, `&Vec<T>` as parameters | `&str`, `&[T]` |
| `&mut` where nothing changes | `&` |

## Module project: a linear-equation solver, in place

**Goal.** Solve systems of linear equations **A x = b** with Gaussian elimination and partial pivoting, entirely **in place** on borrowed data: the solver receives `&mut` access to the matrix rows and the right-hand side, swaps rows, and eliminates using two rows at once — one read, one written — obtained with `split_at_mut`. It returns the solution vector, or `None` for a singular system. Every function signature states exactly what it borrows and what it changes.

:::answer Full solution with line-by-line explanation
```rust
/// Subtracts `factor` times `src` from `dst`, element by element.
fn sub_scaled(dst: &mut [f64], src: &[f64], factor: f64) {
    for (d, s) in dst.iter_mut().zip(src) {
        *d -= factor * s;
    }
}

/// Index of the row (from `start` on) with the largest absolute value in column `col`.
fn pivot_row(a: &[Vec<f64>], col: usize, start: usize) -> usize {
    let mut best = start;
    for r in start + 1..a.len() {
        if a[r][col].abs() > a[best][col].abs() {
            best = r;
        }
    }
    best
}

/// Solves a x = b in place. On return, `a` is upper-triangular and `b` is transformed.
fn solve(a: &mut Vec<Vec<f64>>, b: &mut Vec<f64>) -> Option<Vec<f64>> {
    let n = a.len();
    for col in 0..n {
        let p = pivot_row(a, col, col);
        if a[p][col].abs() < 1e-12 {
            return None;
        }
        a.swap(col, p);
        b.swap(col, p);
        let (top, bottom) = a.split_at_mut(col + 1);
        let pivot = &top[col];
        for (k, row) in bottom.iter_mut().enumerate() {
            let factor = row[col] / pivot[col];
            sub_scaled(row, pivot, factor);
            b[col + 1 + k] -= factor * b[col];
        }
    }
    let mut x = vec![0.0; n];
    for i in (0..n).rev() {
        let mut sum = b[i];
        for j in i + 1..n {
            sum -= a[i][j] * x[j];
        }
        x[i] = sum / a[i][i];
    }
    Some(x)
}

fn show(name: &str, a: &[Vec<f64>], b: &[f64]) {
    println!("{name}:");
    for (row, rhs) in a.iter().zip(b) {
        let cells: Vec<String> = row.iter().map(|v| format!("{v:8.3}")).collect();
        println!("  [{}] | {rhs:8.3}", cells.join(""));
    }
}

fn main() {
    let mut a = vec![
        vec![2.0, 1.0, -1.0],
        vec![-3.0, -1.0, 2.0],
        vec![-2.0, 1.0, 2.0],
    ];
    let mut b = vec![8.0, -11.0, -3.0];
    let original = (a.clone(), b.clone());
    show("system", &a, &b);
    match solve(&mut a, &mut b) {
        Some(x) => {
            show("after elimination", &a, &b);
            println!("solution x = {x:?}");
            let (a0, b0) = &original;
            for (row, rhs) in a0.iter().zip(b0) {
                let lhs: f64 = row.iter().zip(&x).map(|(c, v)| c * v).sum();
                println!("  check: {lhs:.6} = {rhs}");
            }
        }
        None => println!("singular system"),
    }
    let mut s = vec![vec![1.0, 2.0], vec![2.0, 4.0]];
    let mut t = vec![3.0, 6.0];
    println!("second system: {:?}", solve(&mut s, &mut t));
}
```
- **L2–L6** `dst: &mut [f64]` (changed) and `src: &[f64]` (only read): the signature documents the data flow. Because they are two separate parameters, the compiler knows they're distinct borrows.
- **L9–L17** Partial pivoting picks the row with the largest entry in the column, which keeps rounding errors small. It only needs `&[Vec<f64>]`: read access to the rows.
- **L20** `&mut Vec<Vec<f64>>` because rows are swapped (that needs the `Vec`, not just a slice); `&mut Vec<f64>` because `b` is transformed in place.
- **L22–L26** For each column, choose the pivot; a (near-)zero pivot means the system has no unique solution. `pivot_row(a, …)` reborrows `a` immutably just for the call.
- **L27–L28** `swap` exchanges two rows by swapping the vectors' headers: no numbers are copied.
- **L29–L30** The key borrow: `split_at_mut(col + 1)` splits the rows into `top` (up to and including the pivot row) and `bottom` (the rows below). Now we can read `top[col]` while writing to the rows in `bottom` — two borrows the checker can prove disjoint. Writing `let pivot = &a[col];` and then modifying `a[r]` would be rejected with E0502.
- **L31–L35** Eliminate the column below the pivot: subtract the right multiple of the pivot row from each lower row, and apply the same operation to `b`. `b` is a different variable, so borrowing it mutably here doesn't conflict with the borrows of `a`.
- **L37–L44** Back substitution on the upper-triangular system, from the last row up.
- **L48–L54** Printing borrows the data as `&[Vec<f64>]` and `&[f64]`: `&a` and `&b` coerce from `&Vec`.
- **L63** Keep a copy of the original system for verification, since `solve` overwrites it. This `clone` is a deliberate, visible cost.
- **L65–L76** On success, print the transformed system and the solution, then multiply the original rows by `x` to check each equation.
- **L77–L79** A singular system (the second row is twice the first).

Output:

```text
system:
  [   2.000   1.000  -1.000] |    8.000
  [  -3.000  -1.000   2.000] |  -11.000
  [  -2.000   1.000   2.000] |   -3.000
after elimination:
  [  -3.000  -1.000   2.000] |  -11.000
  [   0.000   1.667   0.667] |    4.333
  [   0.000   0.000   0.200] |   -0.200
solution x = [2.0, 3.0000000000000004, -0.9999999999999999]
  check: 8.000000 = 8
  check: -11.000000 = -11
  check: -3.000000 = -3
second system: None
```

The tiny errors in the last digits of `x` are ordinary floating-point rounding (Module 2); the check confirms all three equations to six decimals.
:::

## Five books, one chapter

:::merge
all: Shared or mutable, never both. That single rule prevents dangling pointers, iterator invalidation and data races.
trpl | states the two rules and lets you break them one at a time.
progrust | draws a value's "tree of ownership" and shows what a borrow freezes in it.
inaction | meets references as the first repair for an ownership error.
rustaceans | shows what the rule buys: the optimiser may assume that nobody else changes the data.
differ: The first three present the borrow checker as protection. The fourth presents it as information for the compiler. Both are true, and the second explains why unsafe code must obey the rule as well.
:::

**Further reading on this topic**

:::books
rbe | Borrowing | Mutability, aliasing and the `ref` pattern
effective | Item 15 | Understanding the borrow checker, with strategies
:::
