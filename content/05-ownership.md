---
title: ★ Ownership: Stack, Heap, Moves, Copies and Drop
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 14 h
summary: The idea at the centre of Rust. Why programs need a heap, and what a String looks like in memory (pointer, length, capacity); the three ownership rules; scope and drop, and drop order; move semantics and the use-after-move error; Copy types versus Clone; how ownership flows into and out of functions; and moving values out of places with std::mem::take and replace. Project: an inventory simulator that logs every move and every drop.
tag: One owner per value. The rule that replaces both garbage collection and manual freeing.
first: 1,2,3,5,6
---

Every language must answer one question: **who frees memory, and when?** C trusts the programmer, and decades of crashes and security holes are the result. Java, Python and Go use a garbage collector, which costs speed, memory and predictability. Rust's answer is **ownership**: every value has exactly one owner, and the value is freed — **dropped** — the moment its owner goes out of scope. The compiler tracks owners, so the freeing code is inserted automatically, at exactly the right places, with no run-time cost.

This module is the most important in the course. Take it slowly, and step through every memory diagram.

:::start
plain: Think of a library book with one name on the card. You can hand the book to someone else, and then it's their name on the card and you no longer have it. Whoever has it last must return it. Nobody returns it twice and nobody forgets.
can: say who owns each value on every line
can: predict when a value moves, is copied, or is dropped
can: choose between moving, borrowing and cloning
words: owner, move, Copy type, clone, dropping, heap, scope, use after free
:::

## 5.1 The stack and the heap

Module 4 showed the **stack**: fast, automatically managed, but fixed-size per frame and short-lived. Some data doesn't fit that model:

- data whose **size isn't known at compile time** (text the user types, a list that grows);
- data that must **outlive the function** that created it;
- data that is **large** (the stack is only a few MiB).

Such data goes on the **heap**: a large pool of memory where blocks of any size are requested at run time (*allocated*) and must later be given back (*freed*, or *deallocated*). A `String` is the classic example. The `String` value itself is a small, fixed-size struct of three machine words — a pointer, a length and a capacity — which lives on the stack; the characters live in a heap block it points to:

:::figure A String is 24 bytes on the stack (on 64-bit machines) pointing to its text on the heap. len is how many bytes are in use; cap is how many the block can hold before it must be reallocated
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<defs><marker id="ah51" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="30" y="24" class="b">stack: let s = String::from("hello");</text>
<text x="420" y="24" class="b">heap block (8 bytes)</text>
<g class="mono sm">
<rect class="boxa" x="30" y="40" width="80" height="34"/><text x="70" y="62" text-anchor="middle">ptr</text>
<rect class="boxa" x="110" y="40" width="80" height="34"/><text x="150" y="62" text-anchor="middle">len = 5</text>
<rect class="boxa" x="190" y="40" width="80" height="34"/><text x="230" y="62" text-anchor="middle">cap = 8</text>
<rect class="boxg" x="420" y="40" width="30" height="34"/><text x="435" y="62" text-anchor="middle">h</text>
<rect class="boxg" x="450" y="40" width="30" height="34"/><text x="465" y="62" text-anchor="middle">e</text>
<rect class="boxg" x="480" y="40" width="30" height="34"/><text x="495" y="62" text-anchor="middle">l</text>
<rect class="boxg" x="510" y="40" width="30" height="34"/><text x="525" y="62" text-anchor="middle">l</text>
<rect class="boxg" x="540" y="40" width="30" height="34"/><text x="555" y="62" text-anchor="middle">o</text>
<rect class="boxw" x="570" y="40" width="30" height="34"/>
<rect class="boxw" x="600" y="40" width="30" height="34"/>
<rect class="boxw" x="630" y="40" width="30" height="34"/>
</g>
<path class="lnA" d="M70,74 C70,120 435,120 435,78" fill="none" marker-end="url(#ah51)"/>
<text x="30" y="100" class="sm t-mut">8 bytes each</text>
<text x="420" y="96" class="sm t-mut">in use (len)</text><text x="572" y="96" class="sm t-mut">spare (cap − len)</text>
<text x="30" y="150" class="sm">The String owns the heap block: when s goes out of scope, Rust frees the block automatically.</text>
<text x="30" y="172" class="sm t-mut">A string literal "hello" is different: its bytes are baked into the program file and are never freed.</text>
</svg>
:::

Heap allocation costs more than stack allocation (the allocator must find a free block, and later the block must be freed), and following the pointer costs a memory access. That's why Rust keeps fixed-size data on the stack and makes heap allocation explicit: types like `String`, `Vec<T>` and `Box<T>` allocate; integers, arrays and tuples don't.

```rust
fn main() {
    let mut s = String::with_capacity(4);       // ask for a 4-byte heap block up front
    println!("len {} cap {} at {:p}", s.len(), s.capacity(), s.as_ptr());
    s.push_str("hi");
    println!("len {} cap {} at {:p}", s.len(), s.capacity(), s.as_ptr());   // same block
    s.push_str(", world");                       // too big: a new, larger block is allocated
    println!("len {} cap {} at {:p}", s.len(), s.capacity(), s.as_ptr());
    println!("the String value itself is {} bytes", std::mem::size_of::<String>());
}
```

When a `String` (or `Vec`) outgrows its block, it allocates a bigger one (usually double), copies the bytes over and frees the old block. That's why `capacity()` jumps in steps, and why pre-sizing with `with_capacity` helps when you know the final size.

:::quiz single
Where is the text of `let s = String::from("hello");` stored?
- [ ] Entirely on the stack
- [x] On the heap; the stack holds a pointer, a length and a capacity
- [ ] In the program file, like a string literal
- [ ] In a garbage-collected area
> `String::from` copies the literal's bytes into a newly allocated heap block, which `s` owns.
:::

:::quiz multi
Which statements about the heap are true?
- [x] It holds data whose size is only known at run time
- [x] Data on the heap can outlive the function that created it
- [ ] Allocating on the heap is as cheap as pushing a stack frame
- [x] Every heap block must be freed exactly once
> Freeing a block twice, or using it after freeing, corrupts memory. Ownership makes both impossible in safe Rust.
:::

:::exercise Reuse the allocation
Write `fn strip_trailing_spaces(s: String) -> String` that removes trailing spaces and returns the result **in the same heap block** — no new allocation. `s.truncate(n)` shortens a `String` to `n` bytes in place, and `s.trim_end_matches(' ').len()` tells you how long the text is without its trailing spaces. The tests check the returned string's address with `as_ptr()`.
```rust starter
fn strip_trailing_spaces(s: String) -> String {
    s.trim_end_matches(' ').to_string()
}
```
```rust solution
fn strip_trailing_spaces(mut s: String) -> String {
    let keep = s.trim_end_matches(' ').len();
    s.truncate(keep);
    s
}
```
```rust tests
fn main() {
    let s = String::from("hello   ");
    let p = s.as_ptr();
    let r = strip_trailing_spaces(s);
    check_eq!(r, "hello");
    check!(r.as_ptr() == p);
    check_eq!(strip_trailing_spaces("   ".to_string()), "");
    check_eq!(strip_trailing_spaces("a b".to_string()), "a b");
    let s = String::from("tab\t  ");
    let p = s.as_ptr();
    let r = strip_trailing_spaces(s);
    check_eq!(r, "tab\t");
    check!(r.as_ptr() == p);
    cm::done();
}
```
- **L1** The function takes ownership of the `String`; `mut s` lets it modify what it now owns.
- **L2** `trim_end_matches` returns a *view* (a `&str`) into the same bytes, without copying; only its length is needed.
- **L3** `truncate` lowers `len`; the block and its capacity stay the same.
- **L4** Hand the same `String` — same pointer, same block — back to the caller. The starter's `to_string()` allocated a fresh block and copied the text into it, then dropped the original: correct text, wasted work.
:::

## 5.2 The ownership rules, scope and drop

The rules are short:

1. Each value in Rust has an **owner** (a variable, a field, an element of a collection…).
2. There can only be **one owner at a time**.
3. When the owner goes **out of scope**, the value is **dropped**: its destructor runs and its memory is freed.

```rust
fn main() {
    let a = String::from("outer");          // a owns a heap block
    {
        let b = String::from("inner");      // b owns another
        println!("{a} {b}");
    }                                       // b goes out of scope: "inner" is freed here
    println!("{a}");
}                                           // a goes out of scope: "outer" is freed here
```

:::mem Each String is freed at the closing brace of the scope that owns it
```rust
fn main() {
    let a = String::from("outer");
    {
        let b = String::from("inner");
        println!("{a} {b}");
    }
    println!("{a}");
}
```
@ 2 | a is created: 24 bytes on the stack, 5 bytes on the heap
stack main
  a : String = ptr->#b1 | len=5 | cap=5 *
heap
  #b1 : [u8; 5] = o | u | t | e | r
@ 4 | b is created in the inner block
stack main
  a : String = ptr->#b1 | len=5 | cap=5
  b : String = ptr->#b2 | len=5 | cap=5 *
heap
  #b1 : [u8; 5] = o | u | t | e | r
  #b2 : [u8; 5] = i | n | n | e | r *
@ 6 | end of the inner scope: b is dropped and its heap block freed
stack main
  a : String = ptr->#b1 | len=5 | cap=5
heap
  #b1 : [u8; 5] = o | u | t | e | r
  #b2 (freed) : [u8; 5] = ? | ? | ? | ? | ?
@ 8 | end of main: a is dropped too. Nothing leaks, nothing is freed twice
stack main
heap
  #b1 (freed) : [u8; 5] = ? | ? | ? | ? | ?
  #b2 (freed) : [u8; 5] = ? | ? | ? | ? | ?
:::

This pattern — a resource is acquired when a value is created and released when the value is dropped — is called **RAII** ("resource acquisition is initialisation"). It isn't only for memory: files close, locks unlock and network connections shut when their owning values are dropped. You'll implement the `Drop` trait yourself in Module 15; here, a small preview shows **drop order**:

```rust
struct Noisy(&'static str);

impl Drop for Noisy {
    fn drop(&mut self) {
        println!("drop {}", self.0);
    }
}

fn main() {
    let _first = Noisy("first");
    let _second = Noisy("second");
    {
        let _inner = Noisy("inner");
    }
    let temp = Noisy("temp");
    drop(temp);                      // drop early, explicitly
    println!("end of main");
}                                    // locals dropped in REVERSE order: second, then first
```

Locals are dropped in the **reverse** of their declaration order, so a value that was created later (and might refer to an earlier one) is always destroyed first. `drop(x)` — a function that simply takes ownership and lets the value go — ends a value's life early.

:::quiz single
When is the heap memory of `let s = String::from("x");` freed?
- [ ] When the program exits
- [ ] When the garbage collector runs
- [x] When `s` goes out of scope (or when ownership moves elsewhere and *that* owner goes out of scope)
- [ ] Never: you must call `free`
> The compiler inserts the call to the destructor at the end of the owner's scope.
:::

:::quiz multi
Which statements about dropping are true?
- [x] Local variables are dropped in the reverse order of declaration
- [x] `drop(x)` ends `x`'s life early
- [x] RAII also closes files and releases locks
- [ ] You can call `x.drop()` directly to free a value early
> Calling the `Drop::drop` method directly is a compile error (E0040), because the value would then be dropped twice. Use `drop(x)`.
:::

:::exercise Release the lock before notifying
The tests define a `Lock` type: creating one logs `"lock NAME"` and dropping it logs `"unlock NAME"`; `record(msg)` logs a message. Write `fn update()` so that the log is exactly `lock db`, `write`, `unlock db`, `notify`: the notification must be sent **after** the lock is released, so other code isn't kept waiting.
```rust starter
fn update() {
    let guard = Lock::new("db");
    record("write");
    record("notify");
}
```
```rust solution
fn update() {
    let guard = Lock::new("db");
    record("write");
    drop(guard);
    record("notify");
}
```
```rust tests
use std::cell::RefCell;
thread_local! { static LOG: RefCell<Vec<String>> = RefCell::new(Vec::new()); }
fn record(msg: &str) { LOG.with(|l| l.borrow_mut().push(msg.to_string())); }
struct Lock(&'static str);
impl Lock {
    fn new(name: &'static str) -> Lock { record(&format!("lock {name}")); Lock(name) }
}
impl Drop for Lock {
    fn drop(&mut self) { record(&format!("unlock {}", self.0)); }
}

fn main() {
    update();
    let log = LOG.with(|l| l.borrow().clone());
    check_eq!(log, vec!["lock db", "write", "unlock db", "notify"]);
    cm::done();
}
```
- **L2** The lock is held from here until `guard` is dropped.
- **L3** The work that needs the lock.
- **L4** Release it explicitly. In the starter, `guard` lived until the closing brace, so `notify` ran while the lock was still held — and the log order was `write`, `notify`, `unlock db`. (An inner `{ … }` block around the first two lines works too.)
- **L5** Now the notification runs without the lock.
:::

## 5.3 Moves

What should this do?

```rust norun
let s1 = String::from("hello");
let s2 = s1;
```

Copying only the stack part (pointer, length, capacity) would leave **two** owners of one heap block, and both would free it at the end of the scope: a **double free**. Copying the heap block too (a "deep copy") would be expensive and hidden. Rust does neither: assignment **moves** ownership. The 24 bytes are copied, and `s1` is marked as **moved-from** — the compiler refuses any further use of it.

:::mem let s2 = s1 moves the String: one owner, one heap block, no copy of the text
```rust
fn main() {
    let s1 = String::from("hello");
    let s2 = s1;
    println!("{s2}");
}
```
@ 2 | s1 owns the heap block
stack main
  s1 : String = ptr->#b1 | len=5 | cap=5 *
heap
  #b1 : [u8; 5] = h | e | l | l | o
@ 3 | the move copies the 24-byte header into s2; s1 is now unusable
stack main
  s1 : String = moved *
  s2 : String = ptr->#b1 | len=5 | cap=5 *
heap
  #b1 : [u8; 5] = h | e | l | l | o
@ 5 | only s2 is dropped, so the block is freed exactly once
stack main
  s1 : String = moved
heap
  #b1 (freed) : [u8; 5] = ? | ? | ? | ? | ?
:::

Using a moved-from variable is one of the most common compile errors you'll see, and one of the most valuable: in C, this is exactly how use-after-free bugs happen.

```rust error E0382
fn main() {
    let s1 = String::from("hello");
    let s2 = s1;
    println!("{s1}, world");        // error[E0382]: borrow of moved value: `s1`
}
```

Moves happen whenever a value is **assigned**, **passed to a function**, **returned**, put into a **collection**, or captured by a `move` closure. A moved-from variable can be given a new value (if it's `mut`) and used again. Moving out of a place that is still owned by something else — an element of a vector by indexing, a field behind a reference — isn't allowed, because the owner would then drop a value that's no longer there:

```rust error E0507
fn main() {
    let names = vec![String::from("Ada"), String::from("Grace")];
    let first = names[0];           // can't move out of a Vec by indexing
    println!("{first}");
}
```

The fixes: borrow it (`&names[0]`, Module 6), clone it (`names[0].clone()`), or remove it from the vector (`names.remove(0)`, `names.swap_remove(0)`, `names.into_iter()`).

:::quiz single
After `let a = vec![1, 2, 3]; let b = a;`, how many heap blocks hold the numbers?
- [x] One, now owned by `b`
- [ ] Two: one each for `a` and `b`
- [ ] None: vectors live on the stack
- [ ] It depends on the optimiser
> A move copies only the vector's 24-byte header (pointer, length, capacity); the elements aren't touched.
:::

:::quiz multi
Which of these move a `String` named `s`?
- [x] `let t = s;`
- [x] `takes_string(s);` where `fn takes_string(x: String)`
- [x] `v.push(s);`
- [ ] `let n = s.len();`
> `s.len()` only borrows `s` temporarily; `s` is still usable afterwards.
:::

:::exercise Measure and give back
Write `fn len_and_back(s: String) -> (String, usize)` that returns the string's length in characters (`s.chars().count()`) **and** gives the same string back to the caller, without copying it: the tests check its address.
```rust starter
fn len_and_back(s: String) -> (String, usize) {
    let copy = s.clone();
    (copy, s.chars().count())
}
```
```rust solution
fn len_and_back(s: String) -> (String, usize) {
    let n = s.chars().count();
    (s, n)
}
```
```rust tests
fn main() {
    let s = String::from("héllo 🦀");
    let p = s.as_ptr();
    let (s, n) = len_and_back(s);
    check_eq!(n, 7);
    check!(s.as_ptr() == p);
    check_eq!(s, "héllo 🦀");
    let (e, n) = len_and_back(String::new());
    check_eq!((e.as_str(), n), ("", 0));
    cm::done();
}
```
- **L2** Compute the length **first**, while `s` is still owned here.
- **L3** Then move `s` into the returned tuple. The order matters: `(s, s.chars().count())` would not compile, because the tuple's first field moves `s` before the second field uses it. The starter avoided that error by cloning, which allocated and copied the whole text just to measure it. Module 6 shows the real fix: don't take ownership at all, borrow with `&String` or `&str`.
:::

## 5.4 Copy and Clone

Not every assignment moves. Simple values that live entirely on the stack and own no resources are **`Copy`**: assigning or passing them makes a bitwise copy, and the original stays usable.

| `Copy` (assignment copies) | Not `Copy` (assignment moves) |
|---|---|
| integers, floats, `bool`, `char` | `String`, `Vec<T>`, `Box<T>` |
| shared references `&T` | mutable references `&mut T` |
| tuples and arrays of `Copy` types | tuples and arrays containing a non-`Copy` type |
| function pointers, raw pointers | any type that implements `Drop` |

```rust
fn main() {
    let x = 5;
    let y = x;                        // i32 is Copy: x is still usable
    println!("{x} {y}");

    let pair = (1.5, 'z');
    let pair2 = pair;                 // (f64, char) is Copy too
    println!("{pair:?} {pair2:?}");

    let s = String::from("deep");
    let t = s.clone();                // an explicit deep copy: a new heap block
    println!("{s} {t} {:p} {:p}", s.as_ptr(), t.as_ptr());
}
```

**`Clone`** is the explicit, possibly expensive duplicate: `.clone()` on a `String` allocates a new block and copies the bytes. Rust never clones implicitly, so every `clone()` in the source is a visible cost. A type can be `Copy` only if copying its bytes is a complete, correct copy — which is never true for a type that owns heap memory or implements `Drop`.

:::mem clone() makes an independent copy with its own heap block
```rust
fn main() {
    let s = String::from("hi");
    let t = s.clone();
    let n = 7;
    let m = n;
}
```
@ 2 | s owns a 2-byte block
stack main
  s : String = ptr->#b1 | len=2 | cap=2 *
heap
  #b1 : [u8; 2] = h | i
@ 3 | clone allocates a second block and copies the bytes; both variables stay usable
stack main
  s : String = ptr->#b1 | len=2 | cap=2
  t : String = ptr->#b2 | len=2 | cap=2 *
heap
  #b1 : [u8; 2] = h | i
  #b2 : [u8; 2] = h | i *
@ 5 | integers are Copy: m gets a copy of n and n is still valid
stack main
  s : String = ptr->#b1 | len=2 | cap=2
  t : String = ptr->#b2 | len=2 | cap=2
  n : i32 = 7
  m : i32 = 7 *
heap
  #b1 : [u8; 2] = h | i
  #b2 : [u8; 2] = h | i
:::

:::quiz single
Why isn't `String` a `Copy` type?
- [ ] Strings are immutable
- [x] A bitwise copy would create two owners of the same heap block, which would then be freed twice
- [ ] Strings are too large to copy
- [ ] It's an arbitrary design decision
> `Copy` means "copying the bytes is a complete copy". For anything that owns a resource, it isn't.
:::

:::quiz multi
Which types are `Copy`?
- [x] `(i32, bool)`
- [x] `[u8; 64]`
- [ ] `Vec<u8>`
- [x] `&String`
> A shared reference is `Copy`: copying it just creates another read-only pointer to the same `String`.
:::

:::exercise Take the longest word without cloning
Write `fn take_longest(words: Vec<String>) -> Option<String>` that returns the longest word (the first one, if several tie), or `None` for an empty vector. The function owns the vector, so it can **move** a word out of it instead of cloning: find the index of the longest word first, then use `words.swap_remove(i)`, which removes element `i` and returns it. The tests check that the returned string is the original allocation.
```rust starter
fn take_longest(words: Vec<String>) -> Option<String> {
    let mut best: Option<String> = None;
    for w in &words {
        if best.is_none() || w.len() > best.as_ref().unwrap().len() {
            best = Some(w.clone());
        }
    }
    best
}
```
```rust solution
fn take_longest(mut words: Vec<String>) -> Option<String> {
    if words.is_empty() {
        return None;
    }
    let mut best = 0;
    for i in 1..words.len() {
        if words[i].len() > words[best].len() {
            best = i;
        }
    }
    Some(words.swap_remove(best))
}
```
```rust tests
fn main() {
    let words: Vec<String> = ["fig", "banana", "kiwi", "cherry"].iter().map(|s| s.to_string()).collect();
    let p = words[1].as_ptr();
    let got = take_longest(words);
    check_eq!(got.as_deref(), Some("banana"));
    check!(got.map(|s| s.as_ptr() == p).unwrap_or(false));
    check_eq!(take_longest(vec![]), None);
    check_eq!(take_longest(vec!["solo".to_string()]).as_deref(), Some("solo"));
    cm::done();
}
```
- **L1** `mut words`: we own the vector and will modify it.
- **L2–L4** Nothing to return from an empty vector.
- **L5–L10** Find the **index** of the longest word. Indexing like `words[i].len()` only borrows the element temporarily, so nothing moves yet. The strict `>` keeps the first of several equally long words.
- **L11** Move the winner out. `swap_remove` replaces it with the last element (O(1)); `remove` would shift everything after it (O(n)). The rest of the vector is dropped when the function returns. The starter cloned the winner, allocating a copy and then freeing the original along with the vector.
:::

## 5.5 Ownership across functions, take and replace

Passing a value to a function moves it in; returning a value moves it out. So a function that takes a `String` and returns nothing **consumes** it: the string is dropped when the function ends.

```rust
fn consume(s: String) -> usize {
    s.len()                     // s is dropped at the end of this function
}

fn produce() -> String {
    String::from("made here")   // ownership moves out to the caller: nothing is freed
}

fn main() {
    let a = produce();          // a now owns the heap block created inside produce
    let n = consume(a);         // a moves in and is dropped inside consume
    println!("{n}");
    // println!("{a}");         // error: a was moved
}
```

Passing ownership in and handing it back out, as in the `len_and_back` exercise, works but is clumsy. That clumsiness is what **borrowing** (Module 6) solves: a function can take `&String` to use a value without owning it.

Sometimes you need to move a value out of a place you only have mutable access to — a slot in a vector, a field of a struct — while leaving something valid behind. Two functions do this:

- **`std::mem::take(&mut x)`** returns the value and leaves `T::default()` behind (an empty `String`, an empty `Vec`, 0…);
- **`std::mem::replace(&mut x, new)`** returns the value and leaves `new` behind.

```rust
fn main() {
    let mut slots = vec![String::from("alpha"), String::from("beta")];
    let taken = std::mem::take(&mut slots[0]);            // slots[0] is now ""
    let old = std::mem::replace(&mut slots[1], String::from("gamma"));
    println!("{taken} {old} {slots:?}");
}
```

:::quiz single
What does `std::mem::take(&mut s)` leave in `s` when `s` is a `String`?
- [ ] Nothing: `s` becomes moved-from
- [x] An empty `String` (its `Default` value)
- [ ] A copy of the original text
- [ ] It doesn't compile for `String`
> Leaving a valid value behind is what makes taking from a `&mut` place safe: the owner will still drop *something* valid.
:::

:::quiz multi
Which statements are true?
- [x] A function that takes `String` by value and doesn't return it drops it
- [x] Returning a `String` from a function moves it to the caller without copying the text
- [ ] Passing a `String` to a function always copies the heap data
- [x] `mem::replace` swaps in a new value and returns the old one
> Moves never copy heap data; they copy the small header and transfer ownership.
:::

:::exercise Take the first non-empty slot
Write `fn take_first(slots: &mut Vec<String>) -> Option<String>` that finds the first non-empty string in `slots`, takes it out with `std::mem::take`, leaving an empty string in its place, and returns it. Return `None` if every slot is empty. The vector's length must not change.
```rust starter
fn take_first(slots: &mut Vec<String>) -> Option<String> {
    for s in slots.iter() {
        if !s.is_empty() {
            return Some(s.clone());
        }
    }
    None
}
```
```rust solution
fn take_first(slots: &mut Vec<String>) -> Option<String> {
    for s in slots.iter_mut() {
        if !s.is_empty() {
            return Some(std::mem::take(s));
        }
    }
    None
}
```
```rust tests
fn main() {
    let mut v = vec![String::new(), "b".to_string(), "c".to_string()];
    check_eq!(take_first(&mut v), Some("b".to_string()));
    check_eq!(v, vec!["", "", "c"]);
    check_eq!(take_first(&mut v), Some("c".to_string()));
    check_eq!(take_first(&mut v), None);
    check_eq!(v.len(), 3);
    cm::done();
}
```
- **L2** `iter_mut()` yields a `&mut String` for each slot, so we can modify the slots in place. (The starter's `iter()` yields read-only `&String`s, which is why it could only clone.)
- **L3–L5** `mem::take(s)` moves the string out and leaves `String::new()` behind, which doesn't allocate. The starter cloned the text and left the original in place, so the same string was "taken" again and again.
- **L7** No non-empty slot was found.
:::

## 5.6 Four ways out of an ownership error

Sooner or later you'll see `borrow of moved value`. There are four standard repairs, and it's worth trying them in this order.

```rust error E0382
fn print_all(names: Vec<String>) {
    println!("{names:?}");
}

fn main() {
    let names = vec![String::from("Ada"), String::from("Grace")];
    print_all(names);
    println!("{} names", names.len());      // error: names has moved
}
```

| Repair | Change | Cost | Choose it when |
|---|---|---|---|
| **1. Lend it** | `fn print_all(names: &[String])` | none | the function only looks |
| **2. Reorder** | read `names.len()` before the call | none | the value isn't really needed afterwards |
| **3. Copy it** | `print_all(names.clone())` | a full copy | both sides need their own, and it's small or rare |
| **4. Share it** | wrap it in `Rc` (Module 15) | a counter | there really are several owners |

```rust
fn print_all(names: &[String]) {
    println!("{names:?}");
}

fn main() {
    let names = vec![String::from("Ada"), String::from("Grace")];
    print_all(&names);
    println!("{} names", names.len());
}
```

**Is `clone` bad style?** No. A `clone` while you're learning, or in code that runs once, is fine. It becomes a smell when it appears in a hot loop, or when you added it only to quiet the compiler and don't know who should own the value.

:::quiz single
A function counts the lines of a `String` that the caller still needs. What should its parameter be?
- [ ] `String`, and the caller clones
- [x] `&str`
- [ ] `Rc<String>`
- [ ] `&mut String`
> It only reads, so lend it. `&str` also accepts literals and parts of strings.
:::

:::exercise Remove the needless clones
This program is correct but copies every word three times. Rewrite the two functions so that they borrow. `longest` should return the **first** longest word, or `""` for an empty list. The tests call them with references.
```rust starter
fn total_len(words: &Vec<String>) -> usize {
    let copy = words.clone();
    let mut n = 0;
    for w in copy { n += w.len(); }
    n
}

fn longest(words: &Vec<String>) -> &str {
    let mut best = "";
    for w in words { if w.len() >= best.len() { best = w; } }
    best
}
```
```rust solution
fn total_len(words: &[String]) -> usize {
    words.iter().map(|w| w.len()).sum()
}

fn longest(words: &[String]) -> &str {
    let mut best = "";
    for w in words {
        if w.len() > best.len() {
            best = w;
        }
    }
    best
}
```
```rust tests
fn main() {
    let words: Vec<String> = ["tea", "coffee", "cocoa", "matcha"].iter().map(|s| s.to_string()).collect();
    check_eq!(total_len(&words), 20);
    check_eq!(longest(&words), "coffee");
    check_eq!(total_len(&Vec::new()), 0);
    check_eq!(longest(&Vec::new()), "");
    check!(std::ptr::eq(longest(&words).as_ptr(), words[1].as_ptr()));
    cm::done();
}
```
- **L1** `&[String]` accepts a borrowed `Vec`, an array or a part of either.
- **L2** Reading lengths needs no copies at all.
- **L8** Strictly greater keeps the first of several equally long words. The starter used `>=` and returned the last.
- **L12** The result points into the caller's data. The final check compares the addresses.
:::

## This module on one page

- Every value has one owner. When the owner goes out of scope, the value is dropped.
- Assigning, passing and returning **move** a value, unless its type is `Copy`.
- After a move, the old name can't be used.
- `clone` makes an independent copy and is always visible in the code.
- `Drop` runs automatically, in reverse order of declaration.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Passing a `String` to a function that only reads it | take `&str` |
| `for x in v` and then using `v` | `for x in &v` |
| Moving a field out of a borrowed struct | `mem::take`, `clone`, or borrow it |

## Module project: an ownership-tracing inventory

**Goal.** Watch ownership happen. Model a game inventory where items move between a player's bag, a chest and the world, and make every item **log its own drop**, so the output shows exactly when each heap allocation is freed. The program must demonstrate: moving items between `Vec`s, cloning, `mem::take` and `mem::replace`, consuming an item in a function, and drop order at the end of scopes. (It uses a small `struct` with a `Drop` implementation; Modules 8 and 15 cover both in depth.)

:::answer Full solution with line-by-line explanation
```rust
struct Item {
    name: String,
}

impl Item {
    fn new(name: &str) -> Item {
        println!("  + create {name}");
        Item { name: name.to_string() }
    }
}

impl Clone for Item {
    fn clone(&self) -> Item {
        println!("  + clone {}", self.name);
        Item { name: format!("{} (copy)", self.name) }
    }
}

impl Drop for Item {
    fn drop(&mut self) {
        println!("  - drop {}", self.name);
    }
}

fn names(bag: &Vec<Item>) -> Vec<&str> {
    let mut out = Vec::new();
    for item in bag {
        out.push(item.name.as_str());
    }
    out
}

fn eat(food: Item) {
    println!("  eating {}", food.name);
}

fn main() {
    println!("1. filling the bag");
    let mut bag = vec![Item::new("sword"), Item::new("apple"), Item::new("map")];

    println!("2. moving the map into the chest");
    let mut chest = Vec::new();
    let map = bag.remove(2);
    chest.push(map);
    println!("  bag {:?}, chest {:?}", names(&bag), names(&chest));

    println!("3. cloning the sword");
    let spare = bag[0].clone();
    chest.push(spare);

    println!("4. eating the apple (moved into a function and dropped there)");
    let apple = bag.remove(1);
    eat(apple);

    println!("5. swapping the sword for a shield with mem::replace");
    let old = std::mem::replace(&mut bag[0], Item::new("shield"));
    println!("  replaced {}", old.name);
    drop(old);

    println!("6. taking the chest's contents with mem::take");
    let loot = std::mem::take(&mut chest);
    println!("  loot {:?}, chest is now empty: {}", names(&loot), chest.is_empty());

    println!("7. a temporary scope");
    {
        let _torch = Item::new("torch");
        println!("  the torch lights the room");
    }

    println!("8. end of main: remaining locals are dropped in reverse order");
    println!("  bag {:?}, loot {:?}", names(&bag), names(&loot));
}
```
- **L1–L3** Each `Item` owns a heap-allocated `String` name.
- **L5–L10** A constructor that logs creation. `name.to_string()` copies the borrowed text into a new `String` the item owns.
- **L12–L17** A hand-written `Clone` (normally you'd write `#[derive(Clone)]`) that logs, so you can see that cloning creates a brand-new item with its own allocation.
- **L19–L23** The `Drop` implementation runs just before the item's memory is freed. Every `- drop` line in the output is a heap block being released.
- **L25–L31** Builds a list of the names for printing. `&Vec<Item>` borrows the bag, so printing doesn't move anything (Module 6).
- **L33–L35** `eat` takes an `Item` **by value**: the item moves in, and since the function doesn't give it back, it's dropped when `eat` returns.
- **L39** `vec![…]` creates the bag; the three items move into it.
- **L41–L45** `remove(2)` moves the map out of the bag; `push` moves it into the chest. No clone, no drop: the same allocation changes owner twice.
- **L47–L49** `bag[0].clone()` borrows the sword and builds a new item, which moves into the chest.
- **L51–L53** The apple moves out of the bag and into `eat`, which drops it: watch for `- drop apple` *before* step 5 starts.
- **L55–L58** `mem::replace` puts a new shield into the bag's slot and hands back the sword, which is dropped explicitly.
- **L60–L62** `mem::take` moves the whole chest vector out, leaving an empty vector behind. Taking a `Vec` moves only its header; the items inside don't move at all.
- **L64–L68** The torch is dropped at the end of its block.
- **L70–L72** When `main` ends, its locals are dropped in reverse declaration order: `loot` (map, then the sword's copy), then `chest` (empty), then `bag` (the shield). A `Vec` drops its elements in order.

Output:

```text
1. filling the bag
  + create sword
  + create apple
  + create map
2. moving the map into the chest
  bag ["sword", "apple"], chest ["map"]
3. cloning the sword
  + clone sword
4. eating the apple (moved into a function and dropped there)
  eating apple
  - drop apple
5. swapping the sword for a shield with mem::replace
  + create shield
  replaced sword
  - drop sword
6. taking the chest's contents with mem::take
  loot ["map", "sword (copy)"], chest is now empty: true
7. a temporary scope
  + create torch
  the torch lights the room
  - drop torch
8. end of main: remaining locals are dropped in reverse order
  bag ["shield"], loot ["map", "sword (copy)"]
  - drop map
  - drop sword (copy)
  - drop shield
```

Count the lines: six items were created or cloned (sword, apple, map, sword copy, shield, torch) and exactly six were dropped. No leaks, no double frees, and not a single explicit `free` in the code.
:::

## Five books, one chapter

:::merge
all: One owner, moved explicitly, dropped automatically. All five books agree that this is the idea to master, and that the rest of the language follows from it.
trpl | tells the story of one `String` and what happens to its three words when it moves.
progrust | compares the same assignment in Python, C++ and Rust, with memory drawings.
inaction | builds a satellite ground station, runs into the errors, and lists the ways out (section 5.6 here).
rustaceans | re-explains ownership for people who already use it: values, variables and places are different things.
differ: *Rust for Rustaceans* offers two mental models: a variable as a *named value* that flows through the program, or as a *box in memory*. The first explains the borrow checker, the second explains unsafe code. Keep both.
:::

**Further reading on this topic**

:::books
rbe | Scoping rules | Ownership, moves and RAII in runnable form
nomicon | Ownership | The precise version, for later
:::
