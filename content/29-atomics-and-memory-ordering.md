---
title: "Atomics, Memory Ordering and the Processor"
part: Part VI · The Complete Picture
focus: ★ In depth
time: 14 h
summary: What happens below a Mutex. Atomic operations and compare-exchange loops; why processors and compilers reorder memory accesses; happens-before, Relaxed, Release, Acquire and SeqCst; fences; how x86-64 and ARM64 implement all this; caches, false sharing and contention. The project explores every possible interleaving of small programs under three memory models.
tag: What really happens when two cores touch the same memory, and how to stay in control.
first: 1,2,3
---

Module 20 showed how to share data safely with locks and channels. This module goes one level down, to the operations from which locks are built. You need it to write your own synchronisation, to read other people's, and to understand why one shared counter can slow a whole program down.

:::start
plain: Two people keep notes on a shared whiteboard, but each first scribbles on a private notepad and copies it over later. So the other person may see the notes late, or in a different order. Memory ordering is the set of agreements about when notes must be copied.
can: use `fetch_add` and compare-exchange loops correctly
can: pair a Release store with an Acquire load, and say what that guarantees
can: explain false sharing and fix it
words: atomic, compare-and-exchange, memory ordering, happens-before, Acquire ordering, Release ordering, store buffer, false sharing, cache line, fence
:::

## 29.1 Atomic operations

`counter += 1` looks like one step, but it's three: load, add, store. If two threads interleave them, one addition disappears. An **atomic** operation can't be interleaved: other threads see it entirely or not at all.

```rust
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;

fn main() {
    let careless = AtomicU32::new(0);
    let correct = AtomicU32::new(0);
    thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| for _ in 0..100_000 {
                let old = careless.load(Ordering::Relaxed);      // two atomic operations…
                careless.store(old + 1, Ordering::Relaxed);      // …are not one
                correct.fetch_add(1, Ordering::Relaxed);
            });
        }
    });
    println!("fetch_add gives {}", correct.into_inner());
    println!("load + store lost updates: {}", careless.into_inner() < 400_000);
}
```

The second line normally says `true`. There's no data race and no undefined behaviour here, only a wrong result: safe Rust prevents the first two, not the third.

| Operation | Effect | Returns |
|---|---|---|
| `load`, `store` | read, write | the value, nothing |
| `swap(x)` | write x | the old value |
| `fetch_add`, `fetch_sub`, `fetch_and`, `fetch_or`, `fetch_max` … | change in one step | the **old** value |
| `compare_exchange(old, new, …)` | write `new` only if the value is `old` | `Ok(old)` or `Err(actual)` |

Atomics work through a shared reference (`&AtomicU32`), so they're another kind of interior mutability, like `Cell`, but usable from several threads.

:::quiz single
`x` is 5. What does `let y = x.fetch_add(2, Relaxed);` leave behind?
- [ ] y = 7, x = 7
- [x] y = 5, x = 7
- [ ] y = 5, x = 5
- [ ] y = 2, x = 7
> All `fetch_` operations return the value from before the change. That's what makes them useful for handing out unique numbers.
:::

## 29.2 The compare-exchange loop

There's no `fetch_multiply` and no `fetch_add_but_stop_at_100`. With **compare-exchange** you can build any such operation:

1. Load the current value.
2. Calculate the new one, in private.
3. Store it, *provided nobody has changed the value in the meantime*.
4. If somebody has, start again with the value they left.

```rust
use std::sync::atomic::{AtomicU32, Ordering};

fn add_capped(a: &AtomicU32, by: u32, cap: u32) -> u32 {
    let mut seen = a.load(Ordering::Relaxed);
    loop {
        let new = seen.saturating_add(by).min(cap);
        match a.compare_exchange_weak(seen, new, Ordering::Relaxed, Ordering::Relaxed) {
            Ok(_) => return new,
            Err(actual) => seen = actual,        // somebody was faster: use their value
        }
    }
}

fn main() {
    let level = AtomicU32::new(95);
    println!("{} {}", add_capped(&level, 3, 100), add_capped(&level, 3, 100));
}
```

**Weak or strong?** `compare_exchange_weak` may fail although the value matches, because on ARM the hardware instruction pair can be interrupted. In a loop that costs nothing, and the code is faster there. Use the strong version when a failure means a real decision and there's no loop.

`fetch_update` packs the loop into one call: `a.fetch_update(Relaxed, Relaxed, |x| (x < 100).then_some(x + 1))`.

:::warn The value came back: the ABA problem
Compare-exchange checks whether the value is *the same*, not whether it was *untouched*. It could have changed from A to B and back to A. For counters that's harmless. For pointers it isn't: the old address may now belong to a different object. That's why lock-free linked structures are hard, and why you should take them from a library such as `crossbeam`.
:::

:::exercise Tickets, but only so many
A concert has a limited number of seats. Write `fn reserve(left: &AtomicU32, n: u32) -> bool`: if at least `n` seats are left, take them all at once and return true. Otherwise change nothing and return false. The number must never go below zero, whatever the threads do.
:::hint Hint
Use the loop above, or `fetch_update` with `checked_sub`.
:::
```rust starter
use std::sync::atomic::{AtomicU32, Ordering};

fn reserve(left: &AtomicU32, n: u32) -> bool {
    left.fetch_sub(n, Ordering::Relaxed) >= n
}
```
```rust solution
use std::sync::atomic::{AtomicU32, Ordering};

fn reserve(left: &AtomicU32, n: u32) -> bool {
    let mut seen = left.load(Ordering::Relaxed);
    loop {
        let Some(rest) = seen.checked_sub(n) else {
            return false;
        };
        match left.compare_exchange_weak(seen, rest, Ordering::Relaxed, Ordering::Relaxed) {
            Ok(_) => return true,
            Err(actual) => seen = actual,
        }
    }
}
```
```rust tests
fn main() {
    let left = AtomicU32::new(10);
    check!(reserve(&left, 4));
    check!(!reserve(&left, 7));
    check_eq!(left.load(Ordering::Relaxed), 6);
    check!(reserve(&left, 6));
    check!(!reserve(&left, 1));
    let left = AtomicU32::new(1000);
    let sold: u32 = std::thread::scope(|s| {
        let hs: Vec<_> = (0..4).map(|_| s.spawn(|| (0..400).filter(|_| reserve(&left, 3)).count() as u32)).collect();
        hs.into_iter().map(|h| h.join().unwrap()).sum()
    });
    check_eq!((sold, left.into_inner()), (333, 1));
    cm::done();
}
```
- **L6–L8** Too few seats: leave without having written anything. The starter subtracted first and asked later, so the number wrapped around to four billion.
- **L9** Commit only if the number is still the one we decided on.
- **L11** Another buyer came first. Decide again with the new number.
:::

## 29.3 Ordering: why other threads see things late

Two mechanisms change the order of memory accesses. The **compiler** moves loads and stores when a single thread can't tell the difference. The **processor** does too: a store first goes into a private *store buffer* and reaches the shared cache a little later, while the core is already loading something else.

Within one thread you never notice. Across threads you do. So Rust lets you say which order matters, with a rule called **happens-before**:

> If a load with **Acquire** reads a value that was written by a store with **Release**, then everything the writing thread did *before* the store is visible to the reading thread *after* the load.

```rust
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::thread;

static DATA: AtomicU64 = AtomicU64::new(0);
static READY: AtomicBool = AtomicBool::new(false);

fn main() {
    thread::scope(|s| {
        s.spawn(|| {
            DATA.store(42, Ordering::Relaxed);         // 1. prepare
            READY.store(true, Ordering::Release);      // 2. publish everything above
        });
        s.spawn(|| {
            while !READY.load(Ordering::Acquire) {     // 3. see the flag, and all that came before it
                thread::yield_now();
            }
            println!("{}", DATA.load(Ordering::Relaxed));   // 4. guaranteed to be 42
        });
    });
}
```

Think of Release as *sealing an envelope* and Acquire as *opening it*. They work only as a pair, and only on the same variable. With `Relaxed` in steps 2 and 3, the program would be allowed to print 0, and on a phone with an ARM processor it sometimes would.

| Ordering | Use it for | Promise |
|---|---|---|
| `Relaxed` | counters, statistics, unique numbers | this one variable is consistent; nothing about others |
| `Release` (store) | publishing data, unlocking | what came before is included |
| `Acquire` (load) | receiving data, locking | what was published is visible |
| `AcqRel` | `fetch_…` and swaps that do both | both |
| `SeqCst` | several variables whose *global* order matters | all SeqCst operations have one order that everybody agrees on |

`spawn` and `join`, locking and unlocking, and sending and receiving on a channel all create the same happens-before relation. That's why you never had to think about it in Module 20.

:::quiz single
A thread writes a big table and then sets `READY` with `Relaxed`. A reader loads `READY` with `Acquire`, sees `true`, and reads the table. Is that enough?
- [ ] Yes, Acquire makes everything visible
- [x] No. Without a Release store there's nothing for the Acquire load to pair with
- [ ] Yes, on every 64-bit processor
- [ ] No, both must be SeqCst
> An envelope nobody has sealed can't be opened safely. The pair does the work, not either half.
:::

:::quiz multi
For which uses is `Relaxed` sufficient?
- [x] Counting how many requests were served, read after all threads have been joined
- [x] Handing out unique IDs with `fetch_add`
- [ ] A flag that says "the buffer is filled, you may read it"
- [ ] The state of a lock
> A counter is about one variable. A flag or a lock is about *other* data, and that's what Release and Acquire are for.
:::

:::exercise Publish through a pointer-sized index
`Board` holds messages in a fixed array and a counter `ready` of how many are valid. One thread appends, others read. The starter has the right steps in the wrong order. Fix `post` and `read`, with the weakest sufficient orderings. (The test can't detect a wrong *ordering* on every processor, but it does detect the wrong *sequence*.)
```rust starter
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};

struct Board { slots: [AtomicU64; 64], ready: AtomicUsize }

impl Board {
    fn new() -> Self { Board { slots: [const { AtomicU64::new(0) }; 64], ready: AtomicUsize::new(0) } }
    fn post(&self, msg: u64) {
        let n = self.ready.fetch_add(1, Ordering::Relaxed);
        std::thread::yield_now();
        self.slots[n].store(msg, Ordering::Relaxed);
    }
    fn read(&self) -> Vec<u64> {
        let n = self.slots.len();
        self.slots[..n].iter().map(|s| s.load(Ordering::Relaxed)).collect()
    }
}
```
```rust solution
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};

struct Board { slots: [AtomicU64; 64], ready: AtomicUsize }

impl Board {
    fn new() -> Self { Board { slots: [const { AtomicU64::new(0) }; 64], ready: AtomicUsize::new(0) } }
    fn post(&self, msg: u64) {
        let n = self.ready.load(Ordering::Relaxed);
        self.slots[n].store(msg, Ordering::Relaxed);
        self.ready.store(n + 1, Ordering::Release);
    }
    fn read(&self) -> Vec<u64> {
        let n = self.ready.load(Ordering::Acquire);
        self.slots[..n].iter().map(|s| s.load(Ordering::Relaxed)).collect()
    }
}
```
```rust tests
fn main() {
    let b = Board::new();
    check_eq!(b.read(), Vec::<u64>::new());
    b.post(7);
    check_eq!(b.read(), vec![7]);
    let b = Board::new();
    let bad = std::thread::scope(|s| {
        s.spawn(|| for i in 1..=64 { b.post(i); std::thread::yield_now(); });
        s.spawn(|| (0..2000).filter(|_| b.read().contains(&0)).count()).join().unwrap()
    });
    check_eq!(bad, 0);
    check_eq!(b.read(), (1..=64).collect::<Vec<u64>>());
    cm::done();
}
```
- **L8** There's only one writer, so nobody else changes `ready`, and `Relaxed` is enough to read our own number.
- **L9** Write the message *before* announcing it.
- **L10** Release: the message travels with the announcement.
- **L13** Acquire: every slot below `n` is now certain to be filled.
:::

## 29.4 What the processor does

You don't need assembly to use atomics, but it explains their cost. This is what the usual operations become:

| Rust | x86-64 | ARM64 |
|---|---|---|
| `load(Relaxed)` | `mov` | `ldr` |
| `load(Acquire)` | `mov` | `ldar` or `ldapr` |
| `store(Relaxed)` | `mov` | `str` |
| `store(Release)` | `mov` | `stlr` |
| `store(SeqCst)` | `xchg` | `stlr` |
| `fetch_add(…)` | `lock xadd` (or `lock add`) | `ldadd`, or an `ldxr`/`stxr` loop |
| `compare_exchange` | `lock cmpxchg` | `cas`, or an `ldxr`/`stxr` loop |

Two lessons follow:

- **x86-64 forgives.** Ordinary loads and stores already have Acquire and Release behaviour there. Code with a wrong `Relaxed` can pass every test on a PC and fail on a phone or an ARM server. (The compiler may still reorder it on the PC.)
- **The expensive part is moving the cache line,** not the instruction. An uncontended `fetch_add` takes a few nanoseconds. When several cores fight over it, it can take a hundred.

**Fences.** `fence(Release)` before a relaxed store has the effect of a Release store, for *all* later stores. It's useful when one barrier serves many variables. `fence(SeqCst)` is the only tool that also stops a store from being delayed past a later load: the "store buffering" case, which you'll meet in the project.

:::quiz single
Your lock-free queue passes a week of tests on an x86-64 laptop. What have you shown about ARM64?
- [ ] It's correct there, because Rust hides the differences
- [x] Nothing: x86-64 hides exactly the mistakes that ARM64 reveals
- [ ] It works, but more slowly
- [ ] It can't be compiled there
> Use a tool that explores the reorderings: Miri simulates some, and the `loom` crate tries all interleavings of a small test.
:::

## 29.5 Caches: when sharing nothing is still sharing

Cores exchange memory in **cache lines**, usually 64 bytes. Only one core at a time may write a line. If two threads update two *different* variables that happen to be in the same line, the line bounces between the cores as if they were sharing. That's **false sharing**: correct, but slow.

```rust
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;
use std::thread;

#[repr(align(64))]
struct Padded(AtomicU64);                  // alone in its cache line

fn time(a: &AtomicU64, b: &AtomicU64) -> u128 {
    let start = Instant::now();
    thread::scope(|s| {
        for x in [a, b] {
            s.spawn(move || for _ in 0..3_000_000 { x.fetch_add(1, Ordering::Relaxed); });
        }
    });
    start.elapsed().as_micros()
}

fn main() {
    let near = [AtomicU64::new(0), AtomicU64::new(0)];
    let far = [Padded(AtomicU64::new(0)), Padded(AtomicU64::new(0))];
    println!("same line:  {} µs", time(&near[0], &near[1]));
    println!("own lines:  {} µs", time(&far[0].0, &far[1].0));
    println!("sizes: {} and {} bytes", size_of_val(&near), size_of_val(&far));
}
```

The times depend on the machine. With two real cores, the first is usually several times larger. (With a single core, there's no difference.)

**Rules for fast shared state:**

1. Share less. Let each thread count for itself, and add up at the end.
2. Reading is cheap: many cores can hold a copy of a line that nobody writes.
3. Keep data that's *written by different threads* apart (`#[repr(align(64))]`, or 128 on some processors), and data that's *used together* close.

:::exercise A counter split into shards
Build `Sharded`: 8 padded counters. `add(thread_no, n)` adds to counter `thread_no % 8`, and `sum()` returns the total. `Shard` must take up exactly 64 bytes.
```rust starter
use std::sync::atomic::{AtomicU64, Ordering};

struct Shard(AtomicU64);
struct Sharded([Shard; 8]);

impl Sharded {
    fn new() -> Self { Sharded([const { Shard(AtomicU64::new(0)) }; 8]) }
    fn add(&self, thread_no: usize, n: u64) { self.0[thread_no].0.fetch_add(n, Ordering::Relaxed); }
    fn sum(&self) -> u64 { self.0[0].0.load(Ordering::Relaxed) }
}
```
```rust solution
use std::sync::atomic::{AtomicU64, Ordering};

#[repr(align(64))]
struct Shard(AtomicU64);
struct Sharded([Shard; 8]);

impl Sharded {
    fn new() -> Self { Sharded([const { Shard(AtomicU64::new(0)) }; 8]) }
    fn add(&self, thread_no: usize, n: u64) { self.0[thread_no % 8].0.fetch_add(n, Ordering::Relaxed); }
    fn sum(&self) -> u64 { self.0.iter().map(|s| s.0.load(Ordering::Relaxed)).sum() }
}
```
```rust tests
fn main() {
    check_eq!(size_of::<Shard>(), 64);
    check_eq!(align_of::<Shard>(), 64);
    let c = Sharded::new();
    std::thread::scope(|s| for t in 0..12usize { let c = &c; s.spawn(move || for _ in 0..1000 { c.add(t, 2); }); });
    check_eq!(c.sum(), 24_000);
    cm::done();
}
```
- **L3** The alignment also rounds up the size, so neighbours in the array never share a line.
- **L9** More threads than shards is fine: they share, but rarely the same one.
- **L10** The sum isn't a snapshot of one instant while others are still adding. For statistics, that's acceptable.
:::

## This module on one page

- A load followed by a store isn't atomic, even if each of them is.
- `fetch_…` returns the old value. Everything else can be built from a compare-exchange loop.
- Release publishes, Acquire receives. They work as a pair on one variable.
- `Relaxed` is for a value that stands alone.
- x86-64 hides ordering mistakes, ARM64 shows them.
- Contention is expensive because the cache line has to travel.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `if a.load() == 0 { a.store(1) }` | `compare_exchange(0, 1, …)` |
| `SeqCst` everywhere "to be safe" | find the pairs; if you can't, use a `Mutex` |
| Counters of different threads in one array | pad them to a cache line |

## Module project: every possible outcome

**Goal.** Tests run a program *once*. This project runs it in **every possible way**. Write an explorer for tiny two-thread programs of stores, loads and fences. It searches all interleavings under three memory models: **sequential** (stores take effect at once), **store buffer** (each thread's stores wait in a queue and arrive in order, as on x86-64), and **unordered stores** (stores to different addresses may arrive in any order, one of the freedoms that ARM64 has). Which results are possible in which model, and what does a fence change?

:::answer Full solution with line-by-line explanation
```rust
use std::collections::{BTreeSet, HashSet};

#[derive(Clone, Copy)]
enum Op { Store(usize, u8), Load(usize, usize), Fence }

#[derive(Clone, Copy, PartialEq)]
enum Model { Sequential, StoreBuffer, UnorderedStores }

#[derive(Clone, PartialEq, Eq, Hash)]
struct State {
    pc: [usize; 2],
    memory: [u8; 2],
    regs: [u8; 2],
    buffers: [Vec<(usize, u8)>; 2],
}

fn explore(threads: [&[Op]; 2], model: Model) -> BTreeSet<[u8; 2]> {
    let start = State { pc: [0, 0], memory: [0, 0], regs: [0, 0], buffers: [vec![], vec![]] };
    let mut seen = HashSet::from([start.clone()]);
    let mut todo = vec![start];
    let mut results = BTreeSet::new();

    while let Some(state) = todo.pop() {
        let mut next = Vec::new();
        for t in 0..2 {
            next.extend(run_one(&state, t, threads[t], model));
            next.extend(flush_one(&state, t, model));
        }
        if next.is_empty() {
            results.insert(state.regs);
        }
        for s in next {
            if seen.insert(s.clone()) {
                todo.push(s);
            }
        }
    }
    results
}

fn run_one(state: &State, t: usize, program: &[Op], model: Model) -> Option<State> {
    let op = *program.get(state.pc[t])?;
    let mut s = state.clone();
    s.pc[t] += 1;
    match op {
        Op::Store(addr, value) if model == Model::Sequential => s.memory[addr] = value,
        Op::Store(addr, value) => s.buffers[t].push((addr, value)),
        Op::Load(addr, reg) => {
            let own = s.buffers[t].iter().rev().find(|(a, _)| *a == addr);
            s.regs[reg] = own.map_or(s.memory[addr], |(_, v)| *v);
        }
        Op::Fence if !s.buffers[t].is_empty() => return None,
        Op::Fence => {}
    }
    Some(s)
}

fn flush_one(state: &State, t: usize, model: Model) -> Vec<State> {
    let buffer = &state.buffers[t];
    let candidates = if model == Model::UnorderedStores { buffer.len() } else { buffer.len().min(1) };
    (0..candidates)
        .filter(|&i| buffer[..i].iter().all(|(a, _)| *a != buffer[i].0))
        .map(|i| {
            let mut s = state.clone();
            let (addr, value) = s.buffers[t].remove(i);
            s.memory[addr] = value;
            s
        })
        .collect()
}

fn main() {
    use Op::*;
    const X: usize = 0;
    const Y: usize = 1;
    let tests: [(&str, [&[Op]; 2]); 4] = [
        ("store buffering", [&[Store(X, 1), Load(Y, 0)], &[Store(Y, 1), Load(X, 1)]]),
        ("  with fences", [&[Store(X, 1), Fence, Load(Y, 0)], &[Store(Y, 1), Fence, Load(X, 1)]]),
        ("message passing", [&[Store(X, 1), Store(Y, 1)], &[Load(Y, 0), Load(X, 1)]]),
        ("  with a fence", [&[Store(X, 1), Fence, Store(Y, 1)], &[Load(Y, 0), Load(X, 1)]]),
    ];
    println!("{:<17}{:<24}{:<24}unordered stores", "(r0, r1)", "sequential", "store buffer");
    for (name, threads) in tests {
        print!("{name:<17}");
        for model in [Model::Sequential, Model::StoreBuffer, Model::UnorderedStores] {
            let text: Vec<String> = explore(threads, model).iter().map(|[a, b]| format!("{a}{b}")).collect();
            print!("{:<24}", text.join(" "));
        }
        println!();
    }
}
```

Output (each pair is r0 and r1 at the end):

```text
(r0, r1)         sequential              store buffer            unordered stores
store buffering  01 10 11                00 01 10 11             00 01 10 11
  with fences    01 10 11                01 10 11                01 10 11
message passing  00 01 11                00 01 11                00 01 10 11
  with a fence   00 01 11                00 01 11                00 01 11
```

**Reading the table.**

- **Store buffering.** Each thread writes its own flag and then looks at the other's. In a sequential world at least one of them sees a 1. With a store buffer, `00` appears: both looked before either store had arrived. Real x86-64 processors do that. A fence between the store and the load removes it.
- **Message passing.** Thread 0 writes the data (X) and then the flag (Y). `10` means "flag seen, data missing". It can't happen with an ordered buffer, so x86-64 is safe, but it does with unordered stores. A fence between the two stores (the job of Release) repairs it.

**Line by line.**

- **L10–L15** The complete state of the little machine: both program counters, memory, registers, and a buffer per thread.
- **L19–L20** A search over all states, like the graph search of Module 18. `seen` keeps each state from being explored twice.
- **L25–L28** In every state, each thread may execute its next instruction, or one of its buffered stores may reach memory. All choices are followed.
- **L29–L31** Nothing left to do: this is one possible final result.
- **L46** In the sequential model, a store goes straight to memory.
- **L48–L51** A load first looks into the thread's *own* buffer, newest entry first. A thread always sees its own writes.
- **L52** A fence can't run until the buffer is empty.
- **L60–L62** With an ordered buffer only the oldest entry may leave. With unordered stores any may, except that two stores to the same address keep their order.

**Not modelled:** ARM64 can also carry out *loads* early, so on real hardware the reader needs Acquire as well. Add that as an exercise: let a thread execute a load before an earlier load of a different address.
:::

## Five books, one chapter

:::merge
all: Atomics are the ground floor of all sharing. Know the pair Release and Acquire, and use the higher floors whenever you can.
atomics | is the authority. Its chapters on atomics, ordering and the processor follow this very path, with measurements on both x86-64 and ARM64.
rustaceans | gives a compact account of the memory model and of how to test concurrent code, including `loom`.
progrust | shows atomics as a small tool: a flag for cancelling work, and a global counter.
trpl | only mentions that they exist, and recommends locks and channels. For most programs that's the right advice.
differ: *Atomics and Locks* argues that `SeqCst` is hardly ever the right answer. Other texts suggest it as a safe default. The first view is the more useful one: an ordering you can't explain is a bug you haven't found.
:::

**Further reading on this topic**

:::books
nomicon | Atomics | The C++ memory model as Rust uses it
perfbook | Parallelism | When sharing is worth it at all
:::
