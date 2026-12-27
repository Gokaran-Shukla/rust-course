---
title: ★ Smart Pointers and Interior Mutability
part: Part III · Abstraction and Real Programs
focus: ★★★ Essential
time: 14 h
summary: Pointer types that own or share heap data. Box<T> for heap allocation, recursive types and trait objects; the Deref and Drop traits that make smart pointers work; Rc<T> for shared ownership with reference counting, and Weak<T> for non-owning back-pointers that break cycles; Cell, RefCell and OnceCell for interior mutability - borrowing rules checked at run time; and the Rc<RefCell<T>> pattern for shared mutable graphs. Project: a file-system tree with parent pointers, sizes and leak-free deletion.
tag: Pointers with a job: owning, counting, or checking borrows at run time.
first: 1,2,3,4
---

A **smart pointer** is a struct that acts like a pointer and owns extra capabilities: `Box` owns a heap allocation, `Rc` shares ownership by counting references, `RefCell` moves borrow checking to run time. You've already used two: `String` and `Vec` are smart pointers to heap buffers. This module covers the others and the two traits — `Deref` and `Drop` — that make any type behave like a pointer.

:::start
plain: A plain reference is a note with an address. A smart pointer is a note with an address and a duty: "I clean up when you're done", "I count how many of us there are", or "only one person may write at a time".
can: use `Box`, `Rc`, `Weak`, `Cell` and `RefCell` for the right reasons
can: avoid leaks caused by cycles
can: make cleanup happen even when a function returns early
words: smart pointer, boxed value, reference counting, weak reference, interior mutability, deref coercion, dropping, RAII
:::

## 15.1 Box: a value on the heap

`Box<T>` is the simplest smart pointer: a single pointer to a heap allocation holding one `T`. Dropping the box frees the allocation. Use it when:

- a type would otherwise have **infinite size** (recursive types);
- you want to **move a large value** cheaply (only the pointer moves);
- you need a **trait object** `Box<dyn Trait>` (Module 13).

```rust
#[derive(Debug)]
enum List {
    Cons(i32, Box<List>),      // without Box, List would contain a List: infinite size
    Nil,
}
use List::{Cons, Nil};

fn sum(l: &List) -> i32 {
    match l {
        Cons(v, rest) => v + sum(rest),   // `rest` is a &Box<List>; it derefs to &List
        Nil => 0,
    }
}

fn main() {
    let b = Box::new(5);                       // an i32 on the heap
    println!("b = {b}, *b + 1 = {}", *b + 1);  // Deref: *b is the i32

    let list = Cons(1, Box::new(Cons(2, Box::new(Cons(3, Box::new(Nil))))));
    println!("{list:?} sums to {}", sum(&list));
    println!("Box<List> is {} bytes; List is {} bytes", std::mem::size_of::<Box<List>>(), std::mem::size_of::<List>());

    let big = Box::new([0u8; 1_000_000]);      // 1 MB on the heap, not the stack
    let moved = big;                           // moving the Box copies 8 bytes
    println!("{} bytes", moved.len());
}
```

```rust error E0072
enum List {
    Cons(i32, List),           // recursive without indirection
    Nil,
}

fn main() {}
```

:::mem A recursive list: each Box points to the next heap node
```rust
enum List { Cons(i32, Box<List>), Nil }
use List::{Cons, Nil};

fn main() {
    let list = Cons(1, Box::new(Cons(2, Box::new(Nil))));
}
```
@ 5 | the first node lives on the stack; its Box points to the second node on the heap, whose Box points to Nil
stack main
  list : List = tag=Cons | 1 | next->#n2 *
heap
  #n2 : List = tag=Cons | 2 | next->#n3
  #n3 : List = tag=Nil
@ 6 | dropping list drops its Box, which drops the second node, which drops its Box: the whole chain is freed in order
stack main
heap
  #n2 (freed) : List = ? | ? | ?
  #n3 (freed) : List = ?
:::

:::quiz single
Why does `enum List { Cons(i32, List), Nil }` fail to compile?
- [ ] Enums can't contain integers
- [x] A `List` would contain a whole `List`, so its size would be infinite
- [ ] `Nil` is a reserved word
- [ ] Recursion isn't allowed in Rust
> `Box<List>` has a fixed size (one pointer), which breaks the infinite regress.
:::

:::quiz multi
Which statements about `Box<T>` are true?
- [x] It owns its heap allocation and frees it when dropped
- [x] Moving a `Box` copies only the pointer
- [x] `*b` gives access to the value inside
- [ ] `Box<T>` counts references
> That's `Rc` (§15.3). A `Box` has exactly one owner.
:::

:::exercise A boxed linked list
Implement methods on `enum List { Cons(i32, Box<List>), Nil }`: `fn sum(&self) -> i32`, `fn len(&self) -> usize`, `fn push_front(self, x: i32) -> List` (consumes the list and returns a new one with `x` in front), and `fn to_vec(&self) -> Vec<i32>`. Use loops or recursion — the tests build lists of only a few thousand nodes.
```rust starter
#[derive(Debug)]
enum List { Cons(i32, Box<List>), Nil }

impl List {
    fn sum(&self) -> i32 {
        match self { List::Cons(v, _) => *v, List::Nil => 0 }
    }
    fn len(&self) -> usize {
        match self { List::Cons(_, rest) => rest.len(), List::Nil => 0 }
    }
    fn push_front(self, x: i32) -> List {
        List::Cons(x, Box::new(List::Nil))
    }
    fn to_vec(&self) -> Vec<i32> {
        Vec::new()
    }
}
```
```rust solution
#[derive(Debug)]
enum List { Cons(i32, Box<List>), Nil }

impl List {
    fn sum(&self) -> i32 {
        self.to_vec().iter().sum()
    }
    fn len(&self) -> usize {
        let mut n = 0;
        let mut cur = self;
        while let List::Cons(_, rest) = cur {
            n += 1;
            cur = rest;
        }
        n
    }
    fn push_front(self, x: i32) -> List {
        List::Cons(x, Box::new(self))
    }
    fn to_vec(&self) -> Vec<i32> {
        let mut out = Vec::new();
        let mut cur = self;
        while let List::Cons(v, rest) = cur {
            out.push(*v);
            cur = rest;
        }
        out
    }
}
```
```rust tests
fn main() {
    let l = List::Nil.push_front(3).push_front(2).push_front(1);
    check_eq!(l.to_vec(), vec![1, 2, 3]);
    check_eq!(l.len(), 3);
    check_eq!(l.sum(), 6);
    check_eq!(List::Nil.len(), 0);
    let mut big = List::Nil;
    for i in 0..5000 { big = big.push_front(i % 10); }
    check_eq!(big.len(), 5000);
    check_eq!(big.sum(), 22500);
    cm::done();
}
```
- **L9–L15** Walk the list with a **loop**: `cur` is a `&List`, and matching on it binds `rest` as `&Box<List>`, which derefs to `&List`. A loop keeps stack usage constant, whatever the length. The starter's recursion never counted the current node (it always returned 0).
- **L17–L19** The old list **moves** into the new head's box: no copying of nodes. The starter threw the old list away.
- **L20–L28** The same loop, collecting values; `sum` then reuses it.
:::

## 15.2 Deref and Drop

Two traits turn a struct into a smart pointer:

- **`Deref`** (and `DerefMut`) let `*p` reach the inner value, and enable **deref coercion**: wherever a `&U` is expected, a `&P` is accepted if `P: Deref<Target = U>`, repeatedly. That's why `&String` passes as `&str` and `&Box<Vec<T>>` as `&[T]`.
- **`Drop`** runs custom code when the value goes out of scope.

```rust
use std::ops::{Deref, DerefMut};

struct Tracked<T> {
    value: T,
    name: &'static str,
}

impl<T> Tracked<T> {
    fn new(name: &'static str, value: T) -> Self {
        println!("[{name}] created");
        Tracked { value, name }
    }
}

impl<T> Deref for Tracked<T> {
    type Target = T;
    fn deref(&self) -> &T { &self.value }
}
impl<T> DerefMut for Tracked<T> {
    fn deref_mut(&mut self) -> &mut T { &mut self.value }
}
impl<T> Drop for Tracked<T> {
    fn drop(&mut self) { println!("[{}] dropped", self.name); }
}

fn shout(s: &str) -> String { s.to_uppercase() }

fn main() {
    let mut s = Tracked::new("greeting", String::from("hi"));
    s.push_str(" there");                       // auto-deref: String::push_str via DerefMut
    println!("{}", shout(&s));                  // &Tracked<String> -> &String -> &str
    let v = Tracked::new("numbers", vec![3, 1, 2]);
    println!("max {:?}, len {}", v.iter().max(), v.len());   // Vec and slice methods
    {
        let _tmp = Tracked::new("temporary", 0);
    }
    std::mem::drop(s);
    println!("end of main");
}
```

Notes on `Drop`:

- You can't call `x.drop()` directly; use `drop(x)` (or let the scope end).
- Fields are dropped **after** the struct's own `drop` runs, in declaration order; vector elements in index order; locals in reverse declaration order.
- `std::mem::forget(x)` deliberately skips the destructor (leaking any resources). It's safe — leaking memory is not undefined behaviour — but rarely right. `ManuallyDrop<T>` gives finer control in unsafe code (Module 22).

:::quiz single
Why does `fn f(s: &str)` accept `&Box<String>`?
- [ ] `Box<String>` implements `From<&str>`
- [x] Deref coercion: `&Box<String>` → `&String` → `&str`, applying `Deref` repeatedly
- [ ] All references are interchangeable
- [ ] It doesn't compile
> The compiler inserts as many `deref` calls as needed to make the types match, at compile time.
:::

:::quiz multi
Which statements about `Drop` are true?
- [x] A struct's fields are dropped after its `drop` method returns
- [x] `drop(x)` is an ordinary function that takes ownership and lets the value go
- [x] Leaking memory with `mem::forget` is safe (not undefined behaviour)
- [ ] A type can implement both `Copy` and `Drop`
> A type with a destructor can't be `Copy`: copying would run the destructor more than once.
:::

:::exercise An always-sorted vector with Deref
Make `struct Sorted(Vec<i32>)` usable as a read-only slice: implement `Deref<Target = [i32]>` (but **not** `DerefMut`, so nobody can break the order), a constructor `fn new(v: Vec<i32>) -> Self` that sorts, and `fn insert(&mut self, x: i32)` that keeps the order. Thanks to `Deref`, the tests can call slice methods like `len()`, `first()`, `binary_search()` and `iter()` directly on a `Sorted`.
```rust starter
use std::ops::Deref;

struct Sorted(Vec<i32>);

impl Sorted {
    fn new(v: Vec<i32>) -> Self { Sorted(v) }
    fn insert(&mut self, x: i32) { self.0.push(x); }
}

impl Deref for Sorted {
    type Target = [i32];
    fn deref(&self) -> &[i32] { &self.0 }
}
```
```rust solution
use std::ops::Deref;

struct Sorted(Vec<i32>);

impl Sorted {
    fn new(mut v: Vec<i32>) -> Self {
        v.sort_unstable();
        Sorted(v)
    }
    fn insert(&mut self, x: i32) {
        let i = self.0.partition_point(|&y| y < x);
        self.0.insert(i, x);
    }
}

impl Deref for Sorted {
    type Target = [i32];
    fn deref(&self) -> &[i32] {
        &self.0
    }
}
```
```rust tests
fn main() {
    let mut s = Sorted::new(vec![5, 1, 4]);
    check_eq!(&*s, &[1, 4, 5]);
    s.insert(3);
    s.insert(0);
    s.insert(9);
    check_eq!(s.to_vec(), vec![0, 1, 3, 4, 5, 9]);
    check_eq!(s.len(), 6);
    check_eq!(s.first(), Some(&0));
    check_eq!(s.binary_search(&4), Ok(3));
    check_eq!(s.iter().sum::<i32>(), 22);
    cm::done();
}
```
- **L6–L9** The constructor takes ownership of the vector and sorts it, establishing the invariant. The starter didn't sort.
- **L10–L13** `partition_point` finds the first index whose element is not less than `x` (a binary search), and inserting there keeps the order. The starter pushed at the end.
- **L16–L21** `Deref` exposes the vector as a read-only slice; every `&self` method of `[i32]` now works on `Sorted`. Not implementing `DerefMut` is a design decision: `s.sort()` would be harmless, but `s[0] = 99` would break the invariant, so mutable access stays private.
:::

## 15.3 Rc and Weak: shared ownership

Sometimes a value genuinely has several owners: a node in a graph pointed to by several edges, a configuration shared by many components. **`Rc<T>`** (reference-counted) allows that in single-threaded code. `Rc::new` puts the value on the heap together with two counters; `Rc::clone(&rc)` makes another owning pointer and increments the **strong count**; dropping an `Rc` decrements it; when it reaches zero, the value is dropped.

```rust
use std::rc::Rc;

#[derive(Debug)]
struct Config { name: String, retries: u32 }

struct Service { label: &'static str, config: Rc<Config> }

fn main() {
    let cfg = Rc::new(Config { name: "prod".into(), retries: 3 });
    println!("count after new: {}", Rc::strong_count(&cfg));
    let a = Service { label: "api", config: Rc::clone(&cfg) };     // a cheap pointer copy
    let b = Service { label: "worker", config: Rc::clone(&cfg) };
    println!("count with two services: {}", Rc::strong_count(&cfg));
    for s in [&a, &b] {
        println!("{} uses {} with {} retries", s.label, s.config.name, s.config.retries);
    }
    drop(a);
    println!("after dropping api: {}", Rc::strong_count(&cfg));
    println!("same allocation? {}", Rc::ptr_eq(&cfg, &b.config));
}
```

:::mem Rc: one heap allocation holding the counts and the value; every clone is a pointer to it
```rust
use std::rc::Rc;

fn main() {
    let a = Rc::new(String::from("shared"));
    let b = Rc::clone(&a);
    drop(a);
    drop(b);
}
```
@ 4 | Rc::new allocates the counts and the String together
stack main
  a : Rc<String> -> #rc *
heap
  #rc : RcBox = strong=1 | weak=1 | value=String
@ 5 | cloning copies the pointer and increments the strong count
stack main
  a : Rc<String> -> #rc
  b : Rc<String> -> #rc *
heap
  #rc : RcBox = strong=2 | weak=1 | value=String *
@ 6 | dropping one owner only decrements the count
stack main
  a : Rc<String> = moved
  b : Rc<String> -> #rc
heap
  #rc : RcBox = strong=1 | weak=1 | value=String *
@ 7 | the last owner is gone: the String is dropped and the allocation freed
stack main
  a : Rc<String> = moved
  b : Rc<String> = moved
heap
  #rc (freed) : RcBox = strong=0 | weak=0 | ?
:::

`Rc<T>` gives **shared** access only: you get `&T`, never `&mut T` (with several owners, a mutable reference would break the borrowing rule). For mutation, combine it with interior mutability (§15.4). `Rc` isn't thread-safe; its counterpart for threads is `Arc` (Module 20).

**Cycles leak.** If two `Rc`s point to each other, neither count ever reaches zero, and both values leak. The fix is **`Weak<T>`**: a non-owning pointer, created with `Rc::downgrade`, that doesn't keep the value alive. To use it, call `upgrade()`, which returns `Some(Rc<T>)` if the value still exists and `None` if it has been dropped. The usual rule: **owning pointers go down a tree (parent → children), weak pointers go up (child → parent)**.

:::quiz single
What happens when the last `Rc` pointing to a value is dropped while `Weak` pointers to it still exist?
- [ ] The value stays alive until the weak pointers are dropped
- [x] The value is dropped; later `upgrade()` calls return `None` (the small counts block stays until the last `Weak` goes)
- [ ] It's undefined behaviour
- [ ] The program panics
> `Weak` never keeps the value alive; that's what makes it safe for back-pointers and caches.
:::

:::quiz multi
Which statements about `Rc<T>` are true?
- [x] `Rc::clone` doesn't clone the `T`, only increments a count
- [x] It only hands out shared references to the value
- [x] Two `Rc`s pointing at each other create a memory leak
- [ ] It can be sent between threads
> For threads use `Arc<T>`, which uses atomic counters.
:::

:::exercise Intern repeated words
Write `fn intern(words: &[&str]) -> Vec<Rc<str>>` returning one `Rc<str>` per input word, where **equal words share a single allocation**: keep a `HashMap<&str, Rc<str>>` of words seen so far, and hand out `Rc::clone` of the stored one. (`Rc::from(word)` creates an `Rc<str>`.) The tests check sharing with `Rc::ptr_eq` and `Rc::strong_count`.
```rust starter
use std::collections::HashMap;
use std::rc::Rc;

fn intern(words: &[&str]) -> Vec<Rc<str>> {
    words.iter().map(|&w| Rc::from(w)).collect()
}
```
```rust solution
use std::collections::HashMap;
use std::rc::Rc;

fn intern(words: &[&str]) -> Vec<Rc<str>> {
    let mut seen: HashMap<&str, Rc<str>> = HashMap::new();
    words
        .iter()
        .map(|&w| Rc::clone(seen.entry(w).or_insert_with(|| Rc::from(w))))
        .collect()
}
```
```rust tests
fn main() {
    let v = intern(&["red", "green", "red", "blue", "red"]);
    check_eq!(v.iter().map(|s| &**s).collect::<Vec<_>>(), vec!["red", "green", "red", "blue", "red"]);
    check!(Rc::ptr_eq(&v[0], &v[2]));
    check!(Rc::ptr_eq(&v[0], &v[4]));
    check!(!Rc::ptr_eq(&v[0], &v[1]));
    check_eq!(Rc::strong_count(&v[0]), 3);
    check_eq!(Rc::strong_count(&v[1]), 1);
    cm::done();
}
```
- **L5** The map owns one `Rc` per distinct word while interning runs; it's dropped at the end of the function, so the counts afterwards reflect only the returned vector.
- **L8** `entry(w).or_insert_with(…)` creates the shared string the first time a word is seen; `Rc::clone` hands out another pointer to it. The starter allocated a separate `Rc<str>` for every occurrence, so nothing was shared. `Rc<str>` is a fat pointer (address + length) to a single allocation holding the counts and the bytes.
:::

## 15.4 Interior mutability: Cell, RefCell and OnceCell

The borrowing rule (many readers or one writer) is checked at compile time. Some designs are correct but can't be proven so by the compiler — a cache updated inside a `&self` method, a graph whose nodes are shared and mutated. **Interior mutability** types allow mutation through a shared reference, keeping the program safe by other means:

| Type | Mutation via `&self` by… | Cost | For |
|---|---|---|---|
| `Cell<T>` | replacing / copying the whole value (`get`, `set`, `replace`) — no references to the inside are ever handed out | none | small `Copy` values: counters, flags |
| `RefCell<T>` | **run-time borrow checking**: `borrow()` → `Ref<T>`, `borrow_mut()` → `RefMut<T>` | a counter check | anything, single-threaded |
| `OnceCell<T>` | setting it exactly once (`get_or_init`) | a check | lazy initialisation |
| `Mutex<T>`, `RwLock<T>`, atomics | locking / atomic instructions | more | multi-threaded (Module 20) |

```rust panic
use std::cell::{Cell, RefCell};

struct Counter {
    hits: Cell<u32>,
    log: RefCell<Vec<String>>,
}

impl Counter {
    fn record(&self, what: &str) {                  // note: &self, not &mut self
        self.hits.set(self.hits.get() + 1);
        self.log.borrow_mut().push(what.to_string());
    }
}

fn main() {
    let c = Counter { hits: Cell::new(0), log: RefCell::new(Vec::new()) };
    c.record("open");
    c.record("read");
    println!("{} hits: {:?}", c.hits.get(), c.log.borrow());

    let r1 = c.log.borrow();                         // a shared borrow, tracked at run time
    let r2 = c.log.borrow();                         // many readers: fine
    println!("{} {}", r1.len(), r2.len());
    let w = c.log.borrow_mut();                      // a writer while readers exist: PANIC
    println!("{}", w.len());                         // (BorrowMutError) instead of a compile error
}
```

`RefCell` enforces the **same** rule as the compiler, just at run time: breaking it panics with `already borrowed: BorrowMutError`. Keep `borrow()`/`borrow_mut()` guards short-lived, and use `try_borrow_mut()` when you'd rather get an error than a panic. Neither `Cell` nor `RefCell` can be shared between threads (they aren't `Sync`).

:::quiz single
What does `RefCell::borrow_mut` do if a `Ref` from `borrow()` is still alive?
- [ ] Waits until it's released
- [ ] Returns `None`
- [x] Panics
- [ ] Allows it, risking a data race
> `try_borrow_mut` returns a `Result` instead.
:::

:::quiz multi
Which statements are true?
- [x] `Cell<T>` never gives out references to its contents
- [x] `RefCell` checks the borrowing rules at run time
- [x] Interior mutability lets a `&self` method update a cache
- [ ] `RefCell` makes data safe to share between threads
> For threads, use `Mutex` or `RwLock`.
:::

:::exercise A memoising calculator behind &self
Implement `struct Memo { cache: RefCell<HashMap<u64, u64>>, misses: Cell<u32> }` with `fn new() -> Self` and `fn collatz_len(&self, n: u64) -> u64` returning the number of terms of the Collatz sequence starting at `n` (`n = 1` has length 1; otherwise 1 + the length from the next term). Results are cached: each **computed** (not cached) value increments `misses`. The method takes `&self`, so it needs interior mutability. Don't hold a `borrow()` while recursing (that would make a later `borrow_mut()` panic).
```rust starter
use std::cell::{Cell, RefCell};
use std::collections::HashMap;

struct Memo { cache: RefCell<HashMap<u64, u64>>, misses: Cell<u32> }

impl Memo {
    fn new() -> Self { Memo { cache: RefCell::new(HashMap::new()), misses: Cell::new(0) } }
    fn collatz_len(&self, n: u64) -> u64 {
        self.misses.set(self.misses.get() + 1);
        if n == 1 { return 1; }
        let next = if n % 2 == 0 { n / 2 } else { 3 * n + 1 };
        1 + self.collatz_len(next)
    }
}
```
```rust solution
use std::cell::{Cell, RefCell};
use std::collections::HashMap;

struct Memo { cache: RefCell<HashMap<u64, u64>>, misses: Cell<u32> }

impl Memo {
    fn new() -> Self {
        Memo { cache: RefCell::new(HashMap::new()), misses: Cell::new(0) }
    }
    fn collatz_len(&self, n: u64) -> u64 {
        if n == 1 {
            return 1;
        }
        if let Some(&len) = self.cache.borrow().get(&n) {
            return len;
        }
        self.misses.set(self.misses.get() + 1);
        let next = if n % 2 == 0 { n / 2 } else { 3 * n + 1 };
        let len = 1 + self.collatz_len(next);
        self.cache.borrow_mut().insert(n, len);
        len
    }
}
```
```rust tests
fn main() {
    let m = Memo::new();
    check_eq!(m.collatz_len(1), 1);
    check_eq!(m.collatz_len(6), 9);
    let after_six = m.misses.get();
    check_eq!(after_six, 8);
    check_eq!(m.collatz_len(12), 10);
    check_eq!(m.misses.get(), 9);
    check_eq!(m.collatz_len(6), 9);
    check_eq!(m.misses.get(), 9);
    check_eq!(m.collatz_len(27), 112);
    cm::done();
}
```
- **L11–L13** The base case needs no cache.
- **L14–L16** Look up the cache. The `Ref` guard returned by `borrow()` is a temporary that ends with the `if let` statement, so it's released **before** the recursion below. (Writing `let c = self.cache.borrow();` at the top of the function and keeping it alive would make the `borrow_mut()` on L20 panic.)
- **L17–L19** A miss: count it, then compute recursively through `&self`.
- **L20** Store the result. A short-lived mutable borrow is fine now that no shared borrow is alive. The starter never cached, so computing `collatz_len(6)` twice cost twice as much.
:::

## 15.5 Shared mutable structures: Rc<RefCell<T>>

Combining shared ownership with interior mutability gives a pointer that many owners can use to **mutate** a value: `Rc<RefCell<T>>`. Paired with `Weak` for back-pointers, it models trees with parent links and general graphs:

```rust
use std::cell::RefCell;
use std::rc::{Rc, Weak};

#[derive(Debug)]
struct Node {
    name: String,
    parent: RefCell<Weak<Node>>,              // up: non-owning
    children: RefCell<Vec<Rc<Node>>>,         // down: owning
}

fn node(name: &str) -> Rc<Node> {
    Rc::new(Node { name: name.into(), parent: RefCell::new(Weak::new()), children: RefCell::new(vec![]) })
}

fn add_child(parent: &Rc<Node>, child: Rc<Node>) {
    *child.parent.borrow_mut() = Rc::downgrade(parent);
    parent.children.borrow_mut().push(child);
}

fn main() {
    let root = node("root");
    let leaf = node("leaf");
    add_child(&root, Rc::clone(&leaf));
    let parent_name = leaf.parent.borrow().upgrade().map(|p| p.name.clone());
    println!("leaf's parent = {parent_name:?}");
    println!("root strong={} weak={}", Rc::strong_count(&root), Rc::weak_count(&root));
    println!("leaf strong={} weak={}", Rc::strong_count(&leaf), Rc::weak_count(&leaf));
    drop(root);
    println!("after dropping root, leaf's parent = {:?}", leaf.parent.borrow().upgrade().map(|p| p.name.clone()));
}
```

Choosing a pointer:

| You need | Use |
|---|---|
| one owner, data on the heap | `Box<T>` |
| several owners, read-only, one thread | `Rc<T>` |
| several owners, mutable, one thread | `Rc<RefCell<T>>` (or `Rc<Cell<T>>` for `Copy` data) |
| several owners across threads | `Arc<T>`, `Arc<Mutex<T>>`, `Arc<RwLock<T>>` (Module 20) |
| a back-pointer or cache entry that mustn't keep things alive | `Weak<T>` |
| maybe borrowed, maybe owned | `Cow<'a, T>` |

Before reaching for `Rc<RefCell<T>>`, consider simpler designs: an **arena** — a `Vec<Node>` where nodes refer to each other by index — often gives the same flexibility with no reference counting, no run-time borrow checks and better cache behaviour (Module 17).

:::quiz single
In a tree with parent pointers, which pointer should be `Weak`?
- [ ] Parent → child
- [x] Child → parent
- [ ] Both
- [ ] Neither
> Owning pointers downward keep the tree alive from the root; weak pointers upward avoid cycles.
:::

:::quiz multi
Which statements about `Rc<RefCell<T>>` are true?
- [x] Any owner can mutate the value through `borrow_mut()`
- [x] Conflicting borrows are detected at run time
- [ ] It works across threads
- [x] A `Vec` of indices (an arena) is often a simpler alternative for graphs
> Use `Arc<Mutex<T>>` to share mutable data between threads.
:::

:::exercise Paths through parent pointers
The tests build a tree from `Rc<Dir>` values: `struct Dir { name: String, parent: RefCell<Weak<Dir>>, children: RefCell<Vec<Rc<Dir>>> }`. Write `fn path(d: &Dir) -> String` returning the full path from the root, like `"/usr/local/bin"`: the root's name is `""` and contributes nothing, so its own path is `"/"`. Walk upward with `parent.borrow().upgrade()`, collecting names, then reverse them.
```rust starter
fn path(d: &Dir) -> String {
    format!("/{}", d.name)
}
```
```rust solution
fn path(d: &Dir) -> String {
    let mut names = vec![d.name.clone()];
    let mut current = d.parent.borrow().upgrade();
    while let Some(p) = current {
        names.push(p.name.clone());
        current = p.parent.borrow().upgrade();
    }
    let parts: Vec<String> = names.into_iter().rev().filter(|n| !n.is_empty()).collect();
    format!("/{}", parts.join("/"))
}
```
```rust tests
use std::cell::RefCell;
use std::rc::{Rc, Weak};
struct Dir { name: String, parent: RefCell<Weak<Dir>>, children: RefCell<Vec<Rc<Dir>>> }
fn mk(name: &str) -> Rc<Dir> { Rc::new(Dir { name: name.into(), parent: RefCell::new(Weak::new()), children: RefCell::new(vec![]) }) }
fn add(p: &Rc<Dir>, c: &Rc<Dir>) { *c.parent.borrow_mut() = Rc::downgrade(p); p.children.borrow_mut().push(Rc::clone(c)); }

fn main() {
    let root = mk("");
    let usr = mk("usr");
    let local = mk("local");
    let bin = mk("bin");
    add(&root, &usr);
    add(&usr, &local);
    add(&local, &bin);
    check_eq!(path(&bin), "/usr/local/bin");
    check_eq!(path(&usr), "/usr");
    check_eq!(path(&root), "/");
    check_eq!(root.children.borrow().len(), 1);
    check_eq!(Rc::strong_count(&usr), 2);
    cm::done();
}
```
- **L2** Start with this directory's own name.
- **L3–L7** `upgrade()` turns the weak back-pointer into a temporary `Rc` while the parent exists; the loop climbs until a node has no parent. Each `borrow()` guard ends within its statement. The starter ignored the parents entirely.
- **L8–L9** Names were collected from the leaf upward, so reverse them; the root's empty name is filtered out so that it doesn't produce a double slash.
:::

## 15.6 Guards: cleanup that can't be forgotten

`Drop` runs whenever a value leaves its scope: at the end of the block, at an early `return`, at a `?`, and during a panic. A type that exists only for its `drop` is called a **guard**. You've used some already: the results of `RefCell::borrow_mut` and `Mutex::lock` give the access back when they go.

Here is a guard that restores a setting, whatever happens in between:

```rust
use std::cell::Cell;

struct Restore<'a> { slot: &'a Cell<u32>, old: u32 }

impl Drop for Restore<'_> {
    fn drop(&mut self) { self.slot.set(self.old); }
}

fn with_temporarily<'a>(slot: &'a Cell<u32>, value: u32) -> Restore<'a> {
    Restore { slot, old: slot.replace(value) }
}

fn work(precision: &Cell<u32>, fail: bool) -> Result<u32, String> {
    let _guard = with_temporarily(precision, 50);
    if fail { return Err(format!("failed at precision {}", precision.get())); }
    Ok(precision.get() * 2)
}                                                   // the guard restores the value on both paths

fn main() {
    let precision = Cell::new(10);
    println!("{:?} then {}", work(&precision, false), precision.get());
    println!("{:?} then {}", work(&precision, true), precision.get());
}
```

:::warn One underscore is not a name
`let _guard = …;` keeps the guard until the end of the scope. `let _ = …;` binds nothing, so the guard is dropped **at once**, and your protected section isn't protected.
:::

**Order matters.** Local variables are dropped in reverse order of declaration, and the fields of a struct in the order in which they're written. If field `b` uses something that `a` cleans up, put `b` first.

**When `drop` doesn't run:** `std::process::exit`, a build with `panic = "abort"`, a value leaked in an `Rc` cycle, and `mem::forget`. So a guard is excellent for tidying up, but memory safety must never *depend* on it.

:::quiz single
What does this print? `let _ = Noisy("a"); let _b = Noisy("b"); println!("end");` (`Noisy` prints its name when dropped.)
- [x] a, end, b
- [ ] end, a, b
- [ ] end, b, a
- [ ] a, b, end
> `_` doesn't bind, so the first value dies in its own statement. `_b` is a real variable and lives until the end of the scope.
:::

:::exercise A transaction that rolls back
`Txn` changes a list of numbers. If `commit` isn't called, dropping it must restore the original contents. Finish `Drop`, and make `commit` keep the changes.
```rust starter
struct Txn<'a> { data: &'a mut Vec<i32>, backup: Option<Vec<i32>> }

impl<'a> Txn<'a> {
    fn begin(data: &'a mut Vec<i32>) -> Self {
        let backup = Some(data.clone());
        Txn { data, backup }
    }
    fn push(&mut self, x: i32) { self.data.push(x); }
    fn commit(self) {}
}

impl Drop for Txn<'_> {
    fn drop(&mut self) {
        self.backup = None;
    }
}
```
```rust solution
struct Txn<'a> { data: &'a mut Vec<i32>, backup: Option<Vec<i32>> }

impl<'a> Txn<'a> {
    fn begin(data: &'a mut Vec<i32>) -> Self {
        let backup = Some(data.clone());
        Txn { data, backup }
    }
    fn push(&mut self, x: i32) { self.data.push(x); }
    fn commit(mut self) {
        self.backup = None;
    }
}

impl Drop for Txn<'_> {
    fn drop(&mut self) {
        if let Some(old) = self.backup.take() {
            *self.data = old;
        }
    }
}
```
```rust tests
fn try_add(v: &mut Vec<i32>, xs: &[i32]) -> Result<(), String> {
    let mut t = Txn::begin(v);
    for &x in xs {
        if x < 0 { return Err("negative".into()); }
        t.push(x);
    }
    t.commit();
    Ok(())
}
fn main() {
    let mut v = vec![1];
    check!(try_add(&mut v, &[2, 3]).is_ok());
    check_eq!(v, vec![1, 2, 3]);
    check!(try_add(&mut v, &[4, -1, 5]).is_err());
    check_eq!(v, vec![1, 2, 3]);
    cm::done();
}
```
- **L9–L11** `commit` takes `self` by value, so the transaction ends here. It throws the backup away first, and then `drop` finds nothing to restore.
- **L16–L18** Any other way out (`return`, `?`, a panic) reaches `drop` with the backup still there.
- **L16** `take` moves the backup out of the `Option`, because `drop` only gets `&mut self`.
:::

## This module on one page

- `Box<T>`: one owner, on the heap. For recursive types and trait objects.
- `Rc<T>`: several owners, one thread. `Weak<T>` for the way back, to avoid cycles.
- `Cell` and `RefCell`: change through a shared reference. `RefCell` panics if you break the rule.
- `Deref` lets a smart pointer act like the thing it points to.
- `Drop` cleans up on every way out of a scope.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `Rc<RefCell<T>>` everywhere | first try one owner and indices |
| Parent and child both hold an `Rc` | the child holds a `Weak` |
| `let _ = guard;` | `let _guard = …;` |

## Module project: a file-system tree

**Goal.** Model a directory tree with `Rc<RefCell<…>>` nodes and `Weak` parent pointers, and implement the commands of a tiny shell: `mkdir -p`, file creation with sizes, `du` (recursive sizes, largest first), `find` by suffix, path resolution from parent pointers, and `rm -r`. A `Drop` implementation logs every node that's freed, proving that removing a subtree frees exactly its nodes — and that the parent pointers don't create a leak.

:::answer Full solution with line-by-line explanation
```rust
use std::cell::RefCell;
use std::rc::{Rc, Weak};

#[derive(Debug)]
enum Kind {
    File(u64),
    Dir(RefCell<Vec<Rc<Node>>>),
}

#[derive(Debug)]
struct Node {
    name: String,
    kind: Kind,
    parent: RefCell<Weak<Node>>,
}

impl Drop for Node {
    fn drop(&mut self) {
        println!("    (freed {})", if self.name.is_empty() { "/" } else { &self.name });
    }
}

fn new_node(name: &str, kind: Kind, parent: &Rc<Node>) -> Rc<Node> {
    let node = Rc::new(Node { name: name.to_string(), kind, parent: RefCell::new(Rc::downgrade(parent)) });
    if let Kind::Dir(children) = &parent.kind {
        children.borrow_mut().push(Rc::clone(&node));
    }
    node
}

fn child(dir: &Rc<Node>, name: &str) -> Option<Rc<Node>> {
    match &dir.kind {
        Kind::Dir(children) => children.borrow().iter().find(|c| c.name == name).cloned(),
        Kind::File(_) => None,
    }
}

fn mkdir_p(root: &Rc<Node>, path: &str) -> Rc<Node> {
    let mut cur = Rc::clone(root);
    for part in path.split('/').filter(|p| !p.is_empty()) {
        cur = match child(&cur, part) {
            Some(existing) => existing,
            None => new_node(part, Kind::Dir(RefCell::new(Vec::new())), &cur),
        };
    }
    cur
}

fn touch(root: &Rc<Node>, path: &str, size: u64) {
    let (dir, file) = path.rsplit_once('/').unwrap_or(("", path));
    let d = mkdir_p(root, dir);
    new_node(file, Kind::File(size), &d);
}

fn size(n: &Node) -> u64 {
    match &n.kind {
        Kind::File(s) => *s,
        Kind::Dir(children) => children.borrow().iter().map(|c| size(c)).sum(),
    }
}

fn path(n: &Node) -> String {
    let mut parts = vec![n.name.clone()];
    let mut cur = n.parent.borrow().upgrade();
    while let Some(p) = cur {
        parts.push(p.name.clone());
        cur = p.parent.borrow().upgrade();
    }
    let joined: Vec<String> = parts.into_iter().rev().filter(|s| !s.is_empty()).collect();
    format!("/{}", joined.join("/"))
}

fn du(n: &Rc<Node>, depth: usize) {
    println!("{:>8}  {}{}", size(n), "  ".repeat(depth), if n.name.is_empty() { "/" } else { &n.name });
    if let Kind::Dir(children) = &n.kind {
        let mut kids: Vec<Rc<Node>> = children.borrow().clone();
        kids.sort_by_key(|c| std::cmp::Reverse(size(c)));
        for c in &kids {
            du(c, depth + 1);
        }
    }
}

fn find(n: &Rc<Node>, suffix: &str, out: &mut Vec<String>) {
    match &n.kind {
        Kind::File(_) if n.name.ends_with(suffix) => out.push(path(n)),
        Kind::File(_) => {}
        Kind::Dir(children) => {
            for c in children.borrow().iter() {
                find(c, suffix, out);
            }
        }
    }
}

fn rm_r(target: &Rc<Node>) {
    if let Some(parent) = target.parent.borrow().upgrade() {
        if let Kind::Dir(children) = &parent.kind {
            children.borrow_mut().retain(|c| !Rc::ptr_eq(c, target));
        }
    }
}

fn main() {
    let root = Rc::new(Node { name: String::new(), kind: Kind::Dir(RefCell::new(Vec::new())), parent: RefCell::new(Weak::new()) });
    touch(&root, "home/ana/notes.txt", 1_200);
    touch(&root, "home/ana/photos/cat.jpg", 340_000);
    touch(&root, "home/ana/photos/dog.jpg", 410_000);
    touch(&root, "home/bo/thesis.tex", 52_000);
    touch(&root, "usr/bin/rustc", 9_800_000);
    touch(&root, "usr/share/doc/README.txt", 4_000);

    println!("du:");
    du(&root, 0);

    let mut txt = Vec::new();
    find(&root, ".txt", &mut txt);
    println!("\nfind *.txt: {txt:?}");

    let photos = mkdir_p(&root, "home/ana/photos");
    println!("\n{} has strong={} weak={}", path(&photos), Rc::strong_count(&photos), Rc::weak_count(&photos));
    println!("rm -r {}:", path(&photos));
    rm_r(&photos);
    println!("  still referenced by our local variable: strong={}", Rc::strong_count(&photos));
    drop(photos);
    println!("\ndu after removal: {} bytes in total", size(&root));
    println!("dropping the whole tree:");
}
```
- **L4–L8** A node is a file with a size, or a directory owning its children (`Rc`s inside a `RefCell` so children can be added through shared references).
- **L10–L15** Each node knows its name, its kind and a **weak** pointer to its parent.
- **L17–L21** The destructor logs every freed node.
- **L23–L29** Creating a node sets its parent pointer (`Rc::downgrade`) and registers it in the parent's children: the parent now owns it.
- **L31–L36** Look up a child by name. `cloned()` turns the `Option<&Rc<Node>>` into an `Option<Rc<Node>>` (a new owner), so the `borrow()` guard can end.
- **L38–L47** `mkdir -p`: walk the path, creating missing directories. `cur` is reassigned to deeper and deeper nodes; each assignment drops the previous temporary `Rc`, which only decrements a count.
- **L49–L53** Files are created inside their (possibly new) directory.
- **L55–L60** Recursive size: a directory is the sum of its children.
- **L62–L71** A path, rebuilt by climbing the weak parent pointers, as in the exercise.
- **L73–L82** `du`, largest children first. `children.borrow().clone()` copies the **vector of `Rc`s** (pointer copies), so the borrow can end before recursing.
- **L84–L94** `find` by suffix, collecting full paths.
- **L96–L102** `rm -r` removes the node from its parent's children. That drops the parent's owning pointer; if nobody else holds the subtree, it's freed recursively, children first.
- **L120–L127** The photos directory has two owners (the parent's list and our local variable) and two weak references (its children's parent pointers). Removing it from the tree frees nothing yet, because our variable still owns it; `drop(photos)` releases the last owner and the log shows the three nodes being freed. At the end of `main`, dropping `root` frees everything else — every node is freed exactly once, despite the parent pointers. Each directory's own `drop` message appears before its children's, because a struct's fields are dropped after its `drop` method runs.

Output:

```text
du:
10607200  /
 9804000    usr
 9800000      bin
 9800000        rustc
    4000      share
    4000        doc
    4000          README.txt
  803200    home
  751200      ana
  750000        photos
  410000          dog.jpg
  340000          cat.jpg
    1200        notes.txt
   52000      bo
   52000        thesis.tex

find *.txt: ["/home/ana/notes.txt", "/usr/share/doc/README.txt"]

/home/ana/photos has strong=2 weak=2
rm -r /home/ana/photos:
  still referenced by our local variable: strong=1
    (freed photos)
    (freed cat.jpg)
    (freed dog.jpg)

du after removal: 9857200 bytes in total
dropping the whole tree:
    (freed /)
    (freed home)
    (freed ana)
    (freed notes.txt)
    (freed bo)
    (freed thesis.tex)
    (freed usr)
    (freed bin)
    (freed rustc)
    (freed share)
    (freed doc)
    (freed README.txt)
```
:::

## Twenty books, one chapter

:::merge
all: Ownership rules can be bent in controlled ways, and each smart pointer bends exactly one of them.
trpl | builds a `Box` of its own to explain `Deref` and `Drop`, then shows a leak made of two lists that point at each other.
progrust | spreads the topic: `Rc` with ownership, `Cell` with structs, `Drop` and `Deref` with the utility traits.
inaction | presents the whole family in one table and shows raw pointers beside it.
rustaceans | treats interior mutability as part of the type foundations, and shows drop order in detail.
lists | uses `Rc` and `RefCell` for a deque, and shows honestly how awkward that becomes.
effective | Pointer types, and `Drop` for RAII patterns *(Items 8 and 11)*
nomicon | What really happens in `drop` *(Destructors)*
differ: Some texts present `Rc<RefCell<T>>` as the normal way to write a graph. Module 17 here shows the alternative that most production code prefers: one `Vec` and indices.
:::
