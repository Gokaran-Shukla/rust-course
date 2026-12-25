---
title: ★ Fearless Concurrency
part: Part IV · Systems and Expert
focus: ★★★ Essential
time: 14 h
summary: Threads without data races. Spawning and joining threads, move closures and scoped threads that borrow local data; the Send and Sync traits that let the compiler reject unsafe sharing; Arc, Mutex, RwLock, poisoning and avoiding deadlock; message passing with channels, backpressure and worker pipelines; atomics, memory ordering, OnceLock and LazyLock. Project: a thread pool built from scratch, rendering the Mandelbrot set in parallel.
tag: Threads that the compiler checks: data races don't compile.
first: 1,3,4
---

Concurrent programming is notoriously hard: two threads touching the same data at the same time, with at least one writing, is a **data race** — undefined behaviour in C and C++, and the source of bugs that appear once a month in production. Rust's ownership and borrowing rules, extended with two traits, **Send** and **Sync**, make data races **compile errors**. You still have to think about deadlocks and logic races, but an entire class of memory corruption is gone. The Rust community calls this *fearless concurrency*.

:::start
plain: Several cooks in one kitchen get dinner ready sooner, unless two of them salt the same soup. Rust makes the cooks agree beforehand who touches which pot, and it checks the agreement before the kitchen opens.
can: start threads and collect their results
can: share data with `Arc` and `Mutex`, or send it through channels
can: avoid deadlocks
words: thread, data race, Send trait, Sync trait, mutex, channel, deadlock, condition variable, atomic
:::

## 20.1 Threads

```rust
use std::thread;
use std::time::Duration;

fn main() {
    let handle = thread::spawn(|| {                      // runs concurrently with main
        let mut total = 0u64;
        for i in 1..=1_000_000 { total += i; }
        total                                            // the thread's return value
    });

    let name = String::from("worker-2");
    let h2 = thread::spawn(move || {                     // `move`: the thread takes ownership
        thread::sleep(Duration::from_millis(10));
        format!("{name} finished")
    });

    println!("main keeps working meanwhile");
    let sum = handle.join().unwrap();                    // wait; Err if the thread panicked
    println!("{sum} / {}", h2.join().unwrap());

    // Scoped threads may BORROW local data: the scope waits for them before returning.
    let data = vec![3, 1, 4, 1, 5, 9, 2, 6];
    let (left, right) = data.split_at(data.len() / 2);
    let (a, b) = thread::scope(|s| {
        let ha = s.spawn(|| left.iter().sum::<i32>());
        let hb = s.spawn(|| right.iter().sum::<i32>());
        (ha.join().unwrap(), hb.join().unwrap())
    });
    println!("{a} + {b} = {}", a + b);
}
```

- `thread::spawn` needs a `'static` closure: the new thread might outlive the function that started it, so it can't borrow that function's locals. Hence `move` — ownership moves into the thread.
- **`thread::scope`** lifts that restriction: every thread spawned in the scope is joined before `scope` returns, so borrowing local data is safe. Use it for "split the work, wait for all of it".
- `join()` returns `Result<T, …>`: `Err` carries the payload of a panic in that thread. A panic ends only its own thread.
- Threads are OS threads (about 2 MiB of stack each by default); for thousands of concurrent tasks, use async (Module 21) or a pool.

:::quiz single
Why does `thread::spawn` require the closure to be `'static`?
- [ ] Threads must run forever
- [x] The thread may outlive the caller, so the closure can't hold references to the caller's stack
- [ ] Only static functions can be threads
- [ ] To make it faster
> `thread::scope` provides the guarantee the compiler needs (joining before the borrowed data dies), so scoped threads may borrow.
:::

:::quiz multi
Which statements about Rust threads are true?
- [x] `join()` returns the thread's result, or an error if it panicked
- [x] A `move` closure transfers ownership of captured variables into the thread
- [x] Scoped threads can borrow data from the enclosing function
- [ ] A panic in any thread aborts the whole process by default
> Only the panicking thread unwinds; the main thread learns about it through `join`.
:::

:::exercise A parallel sum with scoped threads
Write `fn parallel_sum(v: &[u64], threads: usize) -> u64` that splits `v` into `threads` nearly equal contiguous chunks (use `v.chunks(chunk)` with `chunk = v.len().div_ceil(threads).max(1)`), sums each in its own **scoped** thread, and adds the partial sums. It must work for any length, including fewer elements than threads.
```rust starter
use std::thread;

fn parallel_sum(v: &[u64], threads: usize) -> u64 {
    let chunk = v.len() / threads;
    thread::scope(|s| {
        let handles: Vec<_> = (0..threads)
            .map(|i| s.spawn(move || v[i * chunk..(i + 1) * chunk].iter().sum::<u64>()))
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).sum()
    })
}
```
```rust solution
use std::thread;

fn parallel_sum(v: &[u64], threads: usize) -> u64 {
    let chunk = v.len().div_ceil(threads.max(1)).max(1);
    thread::scope(|s| {
        let handles: Vec<_> = v
            .chunks(chunk)
            .map(|part| s.spawn(move || part.iter().sum::<u64>()))
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).sum()
    })
}
```
```rust tests
fn main() {
    let v: Vec<u64> = (1..=1000).collect();
    check_eq!(parallel_sum(&v, 4), 500_500);
    check_eq!(parallel_sum(&v, 7), 500_500);
    check_eq!(parallel_sum(&[5, 6], 8), 11);
    check_eq!(parallel_sum(&[], 3), 0);
    check_eq!(parallel_sum(&v, 1), 500_500);
    cm::done();
}
```
- **L4** Round **up**, so the chunks cover every element. The starter rounded down: with 1000 elements and 7 threads, the last 6 elements were never added. `.max(1)` avoids a zero chunk size (which makes `chunks` panic) for empty input.
- **L5–L9** Each scoped thread borrows its own sub-slice. `move` copies the `&[u64]` reference into the closure (a reference is `Copy`); the borrow is valid because the scope joins every thread before returning. With fewer elements than threads, `chunks` simply yields fewer pieces.
- **L10** Join all threads and combine their partial results.
:::

## 20.2 Send and Sync

Two marker traits, implemented automatically by the compiler, decide what may cross thread boundaries:

- **`Send`**: a value of this type can be **moved** to another thread. Almost everything is `Send`. `Rc<T>` isn't: two threads updating its non-atomic reference count would corrupt it.
- **`Sync`**: a value can be **shared** between threads by reference: `T` is `Sync` if `&T` is `Send`. `RefCell<T>` and `Cell<T>` aren't `Sync`: their unsynchronised interior mutability would race.

`thread::spawn` requires its closure (and result) to be `Send`, so the compiler rejects unsafe sharing:

```rust error E0277
use std::rc::Rc;
use std::thread;

fn main() {
    let shared = Rc::new(vec![1, 2, 3]);
    let s2 = Rc::clone(&shared);
    let h = thread::spawn(move || println!("{s2:?}"));   // Rc<Vec<i32>> cannot be sent between threads safely
    h.join().unwrap();
}
```

The thread-safe counterpart of `Rc` is **`Arc<T>`** (atomically reference counted): the same API, with counts updated by atomic instructions. `Arc<T>` gives shared, read-only access; combine it with a lock for mutation.

```rust
use std::sync::Arc;
use std::thread;

fn main() {
    let config = Arc::new(vec!["alpha", "beta", "gamma"]);
    let handles: Vec<_> = (0..3)
        .map(|i| {
            let config = Arc::clone(&config);           // one more owner, for this thread
            thread::spawn(move || format!("thread {i} sees {}", config[i]))
        })
        .collect();
    for h in handles {
        println!("{}", h.join().unwrap());
    }
    println!("owners left: {}", Arc::strong_count(&config));
}
```

| Type | `Send` | `Sync` | Thread-safe alternative |
|---|---|---|---|
| `Rc<T>` | no | no | `Arc<T>` |
| `Cell<T>`, `RefCell<T>` | yes (if `T: Send`) | no | `Mutex<T>`, `RwLock<T>`, atomics |
| `MutexGuard<T>` | no | yes | (must be unlocked on the thread that locked it) |
| raw pointers | no | no | wrap in a type with a justified `unsafe impl Send` |

:::quiz single
Why isn't `Rc<T>` `Send`?
- [ ] It's stored on the stack
- [x] Its reference count is updated without atomic instructions, so two threads cloning or dropping at once could corrupt it
- [ ] It can't be cloned
- [ ] `T` might be large
> `Arc` pays a few nanoseconds per count update for atomicity; `Rc` doesn't, which is why both exist.
:::

:::quiz multi
Which statements are true?
- [x] `Send` and `Sync` are implemented automatically when all fields have them
- [x] `T: Sync` means `&T` can be sent to another thread
- [x] Sending an `Rc` to another thread is a compile error
- [ ] `Arc<RefCell<T>>` is a safe way to share mutable data between threads
> `RefCell` isn't `Sync`, so `Arc<RefCell<T>>` isn't `Send`: the compiler stops you. Use `Arc<Mutex<T>>`.
:::

:::exercise Partial results through join handles
Write `fn histogram(data: Arc<Vec<u8>>, threads: usize) -> [usize; 4]` counting how many bytes fall into each quarter of the range (0–63, 64–127, 128–191, 192–255). Spawn `threads` ordinary (`'static`) threads; give each an `Arc::clone` of the data and a start/end range; each returns its own `[usize; 4]` through its `JoinHandle`; the main thread adds them up. Ranges must cover every element exactly once.
```rust starter
use std::sync::Arc;
use std::thread;

fn histogram(data: Arc<Vec<u8>>, threads: usize) -> [usize; 4] {
    let n = data.len();
    let handles: Vec<_> = (0..threads).map(|t| {
        let data = Arc::clone(&data);
        thread::spawn(move || {
            let mut h = [0usize; 4];
            for &b in &data[t * n / threads..(t + 1) * n / threads] {
                h[(b / 64) as usize] += 1;
            }
            h
        })
    }).collect();
    handles.into_iter().map(|h| h.join().unwrap()).next().unwrap_or([0; 4])
}
```
```rust solution
use std::sync::Arc;
use std::thread;

fn histogram(data: Arc<Vec<u8>>, threads: usize) -> [usize; 4] {
    let threads = threads.max(1);
    let n = data.len();
    let handles: Vec<_> = (0..threads)
        .map(|t| {
            let data = Arc::clone(&data);
            thread::spawn(move || {
                let mut h = [0usize; 4];
                for &b in &data[t * n / threads..(t + 1) * n / threads] {
                    h[(b / 64) as usize] += 1;
                }
                h
            })
        })
        .collect();
    let mut total = [0usize; 4];
    for handle in handles {
        let part = handle.join().unwrap();
        for k in 0..4 {
            total[k] += part[k];
        }
    }
    total
}
```
```rust tests
fn main() {
    let data: Vec<u8> = (0..=255).cycle().take(1000).collect();
    check_eq!(histogram(Arc::new(data.clone()), 3), [256, 256, 256, 232]);
    check_eq!(histogram(Arc::new(data), 1), [256, 256, 256, 232]);
    check_eq!(histogram(Arc::new(vec![200, 10, 70]), 8), [1, 1, 0, 1]);
    check_eq!(histogram(Arc::new(vec![]), 4), [0, 0, 0, 0]);
    cm::done();
}
```
- **L5** Guard against zero threads (division by zero below).
- **L7–L18** Each thread owns an `Arc` clone (an 8-byte pointer copy, not a copy of the data) and processes `[t·n/threads, (t+1)·n/threads)`. These boundaries tile `0..n` exactly, whatever the remainder: consecutive ranges share their endpoints.
- **L19–L25** Merge **all** partial histograms. The starter kept only the first thread's result (`.next()`), losing the rest.
:::

## 20.3 Shared state: Mutex and RwLock

A **`Mutex<T>`** owns its data and allows access only through a lock. `lock()` blocks until the lock is free and returns a **`MutexGuard`**, a smart pointer that derefs to `&mut T` and **unlocks when dropped** — RAII again, so you can't forget to unlock. The data is *inside* the mutex, so it's impossible to touch it without locking.

```rust
use std::collections::HashMap;
use std::sync::{Arc, Mutex, RwLock};
use std::thread;

fn main() {
    let counter = Arc::new(Mutex::new(0u64));
    let handles: Vec<_> = (0..8).map(|_| {
        let c = Arc::clone(&counter);
        thread::spawn(move || {
            for _ in 0..10_000 {
                *c.lock().unwrap() += 1;         // the guard is a temporary: unlocked right after
            }
        })
    }).collect();
    for h in handles { h.join().unwrap(); }
    println!("count = {}", counter.lock().unwrap());   // always exactly 80000

    // RwLock: many readers OR one writer
    let cache: Arc<RwLock<HashMap<&str, u32>>> = Arc::new(RwLock::new(HashMap::new()));
    cache.write().unwrap().insert("answer", 42);
    let readers: Vec<_> = (0..4).map(|i| {
        let c = Arc::clone(&cache);
        thread::spawn(move || format!("reader {i}: {:?}", c.read().unwrap().get("answer")))
    }).collect();
    for r in readers { println!("{}", r.join().unwrap()); }
}
```

**Poisoning.** If a thread panics while holding a lock, the data may be half-updated, so the mutex becomes *poisoned* and later `lock()` calls return `Err`. `.unwrap()` propagates the failure; `into_inner()` on the error recovers the data when you know it's still consistent.

**Deadlock.** Two threads each holding one lock and waiting for the other's block forever. The standard prevention is a **global lock order**: always acquire locks in the same order (e.g. by account id). Also: keep critical sections short, never call unknown code while holding a lock, and don't hold a guard across a blocking operation.

:::figure Deadlock: each thread holds one lock and waits for the other. Acquiring locks in a fixed global order (always A before B) makes the cycle impossible
<svg class="dg" viewBox="0 0 680 160" width="680" role="img">
<defs><marker id="ah201" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker>
<marker id="ah202" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<g class="mono sm">
<rect class="boxa" x="40" y="30" width="120" height="36" rx="6"/><text x="100" y="53" text-anchor="middle">thread 1</text>
<rect class="boxa" x="40" y="100" width="120" height="36" rx="6"/><text x="100" y="123" text-anchor="middle">thread 2</text>
<rect class="boxg" x="320" y="30" width="110" height="36" rx="6"/><text x="375" y="53" text-anchor="middle">lock A</text>
<rect class="boxg" x="320" y="100" width="110" height="36" rx="6"/><text x="375" y="123" text-anchor="middle">lock B</text>
</g>
<line class="lnA" x1="160" y1="44" x2="316" y2="44" marker-end="url(#ah201)"/><text x="190" y="38" class="sm">holds</text>
<line class="lnA" x1="160" y1="122" x2="316" y2="122" marker-end="url(#ah201)"/><text x="190" y="140" class="sm">holds</text>
<line class="lnM" x1="160" y1="56" x2="318" y2="108" marker-end="url(#ah202)"/><text x="215" y="76" class="sm t-bad">waits for</text>
<line class="lnM" x1="160" y1="110" x2="318" y2="58" marker-end="url(#ah202)"/><text x="215" y="100" class="sm t-bad">waits for</text>
<text x="470" y="70" class="sm t-bad">a cycle of waiting:</text>
<text x="470" y="88" class="sm t-bad">neither can ever proceed</text>
</svg>
:::

:::quiz single
When is a `Mutex` unlocked?
- [ ] When you call `unlock()`
- [x] When the `MutexGuard` returned by `lock()` is dropped
- [ ] At the end of the program
- [ ] After every statement
> `drop(guard)` releases it early; otherwise it's released at the end of the guard's scope.
:::

:::quiz multi
Which practices prevent deadlock?
- [x] Acquiring multiple locks in a consistent global order
- [x] Keeping critical sections short
- [x] Not holding a lock while waiting on a channel or another lock without an order
- [ ] Using more threads
> More threads only make deadlocks more likely to show up.
:::

:::exercise Deadlock-free transfers
Write `fn transfer(accounts: &[Mutex<i64>], from: usize, to: usize, amount: i64) -> bool`, which moves `amount` between two **different** accounts if `from` has enough money, returning whether it happened. Lock both accounts, always in **ascending index order** (whatever the transfer direction), so that concurrent transfers can't deadlock. The test runs thousands of transfers in both directions on several threads and checks that money is conserved and never goes negative.
```rust starter
use std::sync::Mutex;

fn transfer(accounts: &[Mutex<i64>], from: usize, to: usize, amount: i64) -> bool {
    if from == to { return false; }
    let (first, second) = if from < to { (from, to) } else { (to, from) };
    let mut a = accounts[first].lock().unwrap();
    let mut b = accounts[second].lock().unwrap();
    let (src, dst) = if from < to { (&mut *a, &mut *b) } else { (&mut *b, &mut *a) };
    *src -= amount;
    *dst += amount;
    true
}
```
```rust solution
use std::sync::Mutex;

fn transfer(accounts: &[Mutex<i64>], from: usize, to: usize, amount: i64) -> bool {
    if from == to || amount < 0 {
        return false;
    }
    let (first, second) = if from < to { (from, to) } else { (to, from) };
    let mut a = accounts[first].lock().unwrap();
    let mut b = accounts[second].lock().unwrap();
    let (src, dst) = if from < to { (&mut *a, &mut *b) } else { (&mut *b, &mut *a) };
    if *src < amount {
        return false;
    }
    *src -= amount;
    *dst += amount;
    true
}
```
```rust tests
use std::sync::Arc;
use std::thread;

fn main() {
    let acc: Arc<Vec<Mutex<i64>>> = Arc::new((0..4).map(|_| Mutex::new(100)).collect());
    check!(transfer(&acc, 0, 1, 30));
    check!(!transfer(&acc, 0, 1, 500));
    check!(!transfer(&acc, 2, 2, 1));
    check_eq!(*acc[0].lock().unwrap(), 70);
    let handles: Vec<_> = (0..4).map(|t| {
        let acc = Arc::clone(&acc);
        thread::spawn(move || {
            for i in 0..5000usize {
                let (a, b) = ((i + t) % 4, (i * 3 + t + 1) % 4);
                transfer(&acc, a, b, (i % 50) as i64);
            }
        })
    }).collect();
    for h in handles { h.join().unwrap(); }
    let balances: Vec<i64> = acc.iter().map(|m| *m.lock().unwrap()).collect();
    check_eq!(balances.iter().sum::<i64>(), 400);
    check!(balances.iter().all(|&b| b >= 0));
    cm::done();
}
```
- **L4–L6** Transfers to the same account would try to lock one mutex twice — deadlocking a thread against itself — so reject them, along with negative amounts.
- **L7–L9** Lock in ascending index order: a transfer 0→1 and a concurrent 1→0 both lock 0 first, so one waits instead of each holding half.
- **L10** Map the two guards back to "source" and "destination". `&mut *a` reborrows through the guard.
- **L11–L13** Check the funds **while holding both locks**, so no other thread can change the balance between the check and the update. The starter had no check at all, so balances went negative.
- **L14–L16** Both guards are dropped at the end of the function, unlocking in reverse order.
:::

Here is what happens in memory when two threads share a counter. Step through it: there is one heap allocation, two counted pointers to it, and a lock flag inside.

:::mem Arc<Mutex<T>>: one heap allocation shared by two threads, each holding a counted pointer to it
```rust
use std::sync::{Arc, Mutex};
use std::thread;

fn main() {
    let counter = Arc::new(Mutex::new(0));
    let c2 = Arc::clone(&counter);
    let h = thread::spawn(move || {
        *c2.lock().unwrap() += 1;
    });
    h.join().unwrap();
    println!("{}", *counter.lock().unwrap());
}
```
@ 5 | Arc::new allocates the reference counts and the Mutex (lock flag + value) together
stack main
  counter : Arc<Mutex<i32>> -> #arc *
heap
  #arc : ArcInner = strong 1 | weak 1 | unlocked | value 0 *
@ 6 | Arc::clone copies the pointer and atomically increments the strong count
stack main
  counter : Arc<Mutex<i32>> -> #arc
  c2 : Arc<Mutex<i32>> -> #arc *
heap
  #arc : ArcInner = strong 2 | weak 1 | unlocked | value 0 *
@ 7 | the move closure takes c2 to the new thread's stack; main can no longer use c2
stack main
  counter : Arc<Mutex<i32>> -> #arc
  c2 : Arc<Mutex<i32>> = moved *
  h : JoinHandle<()> = thread #2 *
stack worker
  c2 : Arc<Mutex<i32>> -> #arc *
heap
  #arc : ArcInner = strong 2 | weak 1 | unlocked | value 0
@ 8 | lock() sets the flag; while it is set, any other thread calling lock() waits. The guard adds 1, then unlocks when dropped at the end of the statement
stack main
  counter : Arc<Mutex<i32>> -> #arc
  c2 : Arc<Mutex<i32>> = moved
  h : JoinHandle<()> = thread #2
stack worker
  c2 : Arc<Mutex<i32>> -> #arc
heap
  #arc : ArcInner = strong 2 | weak 1 | unlocked | value 1 *
@ 10 | the worker has finished: its stack and its c2 are gone, so the strong count is back to 1
stack main
  counter : Arc<Mutex<i32>> -> #arc
  c2 : Arc<Mutex<i32>> = moved
  h : JoinHandle<()> = moved *
heap
  #arc : ArcInner = strong 1 | weak 1 | unlocked | value 1 *
@ 12 | main returns: the last Arc is dropped, the count reaches 0, and the allocation is freed
stack main
heap
  #arc (freed) : ArcInner = ? | ? | ? | ?
:::

## 20.4 Message passing

"Do not communicate by sharing memory; instead, share memory by communicating." A **channel** sends values from producers to a consumer; ownership of each message moves through the channel, so no locking is needed around the data. `std::sync::mpsc` (multi-producer, single-consumer):

```rust
use std::sync::mpsc;
use std::thread;

fn main() {
    let (tx, rx) = mpsc::channel::<(usize, u64)>();
    for id in 0..3 {
        let tx = tx.clone();                         // one sender per producer
        thread::spawn(move || {
            for k in 0..3 {
                tx.send((id, k * 10)).unwrap();      // moves the value into the channel
            }
        });                                          // this thread's sender is dropped here
    }
    drop(tx);                                        // drop the original, or the loop below never ends
    let mut got: Vec<_> = rx.iter().collect();       // ends when every sender is gone
    got.sort();
    println!("{got:?}");

    // A bounded channel applies backpressure: send blocks when 2 messages are waiting.
    let (btx, brx) = mpsc::sync_channel::<String>(2);
    let producer = thread::spawn(move || {
        for i in 0..5 { btx.send(format!("job {i}")).unwrap(); }
    });
    for job in brx { println!("handling {job}"); }
    producer.join().unwrap();
}
```

- The receiver's iterator ends only when **all** senders have been dropped: forgetting to drop one is the classic cause of a program that hangs at the end.
- `send` fails if the receiver is gone; `recv` fails when all senders are gone; `try_recv` and `recv_timeout` don't block forever.
- Bounded (`sync_channel`) channels stop fast producers from filling memory. (`crossbeam-channel` and `flume` offer multi-consumer channels and `select!`.)

:::quiz single
Why might `for msg in rx { … }` never finish?
- [ ] Channels are infinite
- [x] A `Sender` is still alive somewhere (often the original `tx` in the main thread), so the receiver keeps waiting
- [ ] The receiver must be closed manually
- [ ] It always finishes
> Drop every sender when production is finished.
:::

:::quiz multi
Which statements about channels are true?
- [x] Sending a value moves ownership to the receiver
- [x] `Sender` can be cloned for multiple producers
- [x] `sync_channel(n)` blocks senders when `n` messages are pending
- [ ] `mpsc` receivers can be cloned for multiple consumers
> Share a receiver behind a `Mutex`, or use crossbeam's multi-consumer channels.
:::

:::exercise A two-stage pipeline
Write `fn pipeline(input: Vec<u64>) -> Vec<u64>` with two worker threads connected by channels: stage 1 receives the numbers and sends on their **squares**; stage 2 keeps only the squares that are **even** and sends them to the main thread, which collects them. Order must be preserved (each stage handles messages in order). Make sure every sender is dropped when its stage is done, so the next stage's loop ends.
```rust starter
use std::sync::mpsc;
use std::thread;

fn pipeline(input: Vec<u64>) -> Vec<u64> {
    let (tx1, rx1) = mpsc::channel();
    let (tx2, rx2) = mpsc::channel();
    let (tx3, rx3) = mpsc::channel();
    thread::spawn(move || { for x in rx1 { tx2.send(x * x).unwrap(); } });
    thread::spawn(move || { for sq in rx2 { if sq % 2 == 1 { tx3.send(sq).unwrap(); } } });
    for x in input { tx1.send(x).unwrap(); }
    drop(tx1);
    rx3.iter().collect()
}
```
```rust solution
use std::sync::mpsc;
use std::thread;

fn pipeline(input: Vec<u64>) -> Vec<u64> {
    let (tx1, rx1) = mpsc::channel::<u64>();
    let (tx2, rx2) = mpsc::channel::<u64>();
    let (tx3, rx3) = mpsc::channel::<u64>();
    let square = thread::spawn(move || {
        for x in rx1 {
            tx2.send(x * x).unwrap();
        }
    });
    let filter = thread::spawn(move || {
        for sq in rx2 {
            if sq % 2 == 0 {
                tx3.send(sq).unwrap();
            }
        }
    });
    for x in input {
        tx1.send(x).unwrap();
    }
    drop(tx1);
    let out: Vec<u64> = rx3.iter().collect();
    square.join().unwrap();
    filter.join().unwrap();
    out
}
```
```rust tests
fn main() {
    check_eq!(pipeline(vec![1, 2, 3, 4, 5, 6]), vec![4, 16, 36]);
    check_eq!(pipeline(vec![]), Vec::<u64>::new());
    check_eq!(pipeline(vec![7, 9]), Vec::<u64>::new());
    let big: Vec<u64> = (0..1000).collect();
    check_eq!(pipeline(big).len(), 500);
    cm::done();
}
```
- **L5–L7** Three channels: main → square → filter → main.
- **L8–L12** Stage 1 owns `rx1` and `tx2`. When `rx1`'s senders are gone, its loop ends, the closure returns, and `tx2` is dropped — which in turn ends stage 2's loop.
- **L13–L19** Stage 2 keeps **even** squares; the starter kept the odd ones. When it finishes, `tx3` is dropped and the main thread's `collect` ends.
- **L20–L23** Feed the input, then drop `tx1` to start the shutdown cascade.
- **L24–L26** Collect, then join the workers (good hygiene: it propagates any panic from them).
:::

## 20.5 Atomics, memory ordering and one-time initialisation

**Atomic types** (`AtomicBool`, `AtomicUsize`, `AtomicU64`, `AtomicPtr`, …) support lock-free operations that are indivisible: `fetch_add`, `fetch_max`, `swap`, `compare_exchange`. They're the building blocks of locks, reference counts and lock-free data structures, and the fastest option for simple shared counters and flags.

Every atomic operation takes a **memory ordering**, which constrains how surrounding memory accesses may be reordered by the compiler and CPU:

| Ordering | Guarantees | Use for |
|---|---|---|
| `Relaxed` | atomicity only | counters, statistics |
| `Release` (on a store) / `Acquire` (on a load) | writes before the Release are visible to a thread whose Acquire sees the stored value | publishing data, flags, locks |
| `AcqRel` | both, for read-modify-write | lock implementations |
| `SeqCst` | a single global order of all SeqCst operations | when in doubt; simplest to reason about |

```rust
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, OnceLock};
use std::thread;

static REQUESTS: AtomicU64 = AtomicU64::new(0);              // a global counter, no lock needed
static CONFIG: OnceLock<String> = OnceLock::new();            // set once, read many times
static PRIMES: LazyLock<Vec<u32>> = LazyLock::new(|| {        // computed on first access
    (2..100).filter(|n| (2..*n).all(|d| n % d != 0)).collect()
});

fn main() {
    let ready = Arc::new(AtomicBool::new(false));
    let data = Arc::new(AtomicU64::new(0));
    let (r, d) = (Arc::clone(&ready), Arc::clone(&data));
    let producer = thread::spawn(move || {
        d.store(42, Ordering::Relaxed);
        r.store(true, Ordering::Release);                     // publish: everything before is visible…
    });
    while !ready.load(Ordering::Acquire) {                    // …to whoever acquires the flag
        std::hint::spin_loop();
    }
    println!("data = {}", data.load(Ordering::Relaxed));      // guaranteed to print 42
    producer.join().unwrap();

    let workers: Vec<_> = (0..4).map(|_| thread::spawn(|| {
        for _ in 0..1000 { REQUESTS.fetch_add(1, Ordering::Relaxed); }
    })).collect();
    for w in workers { w.join().unwrap(); }
    CONFIG.get_or_init(|| "production".to_string());
    println!("{} requests, config {:?}, {} primes below 100", REQUESTS.load(Ordering::Relaxed), CONFIG.get(), PRIMES.len());
}
```

**Data race vs race condition.** Safe Rust rules out *data races* (unsynchronised concurrent access to memory). It can't rule out *race conditions* — logic bugs where the outcome depends on timing, such as checking a balance and then updating it in two separate locked steps. Those are design problems: make each check-and-update a single critical section or a single atomic operation.

:::quiz single
Which ordering suffices for a statistics counter incremented by many threads and read at the end?
- [x] `Relaxed`
- [ ] `Acquire`
- [ ] `SeqCst` is required
- [ ] None: plain `u64` is enough
> The count itself is exact with `Relaxed`; joining the threads synchronises before the final read.
:::

:::quiz multi
Which statements are true?
- [x] `fetch_add` performs read-modify-write as one indivisible operation
- [x] A Release store paired with an Acquire load makes earlier writes visible to the reader
- [x] `OnceLock` initialises a value exactly once, even if many threads race to do it
- [ ] Safe Rust prevents all race conditions
> It prevents data races; logical races still need careful design.
:::

:::exercise Lock-free statistics
Implement `struct Stats { count: AtomicU64, total: AtomicU64, max: AtomicU64 }` with `fn new() -> Self`, `fn record(&self, v: u64)` and `fn snapshot(&self) -> (u64, u64, u64)`. `record` must be safe to call from many threads at once, without locks: use `fetch_add` for the count and total, and `fetch_max` for the maximum (a load followed by a store would lose updates when threads interleave).
```rust starter
use std::sync::atomic::{AtomicU64, Ordering};

struct Stats { count: AtomicU64, total: AtomicU64, max: AtomicU64 }

impl Stats {
    fn new() -> Self { Stats { count: AtomicU64::new(0), total: AtomicU64::new(0), max: AtomicU64::new(0) } }
    fn record(&self, v: u64) {
        self.count.fetch_add(1, Ordering::Relaxed);
        self.total.fetch_add(v, Ordering::Relaxed);
        self.max.store(v, Ordering::Relaxed);
    }
    fn snapshot(&self) -> (u64, u64, u64) {
        (self.count.load(Ordering::Relaxed), self.total.load(Ordering::Relaxed), self.max.load(Ordering::Relaxed))
    }
}
```
```rust solution
use std::sync::atomic::{AtomicU64, Ordering};

struct Stats { count: AtomicU64, total: AtomicU64, max: AtomicU64 }

impl Stats {
    fn new() -> Self {
        Stats { count: AtomicU64::new(0), total: AtomicU64::new(0), max: AtomicU64::new(0) }
    }
    fn record(&self, v: u64) {
        self.count.fetch_add(1, Ordering::Relaxed);
        self.total.fetch_add(v, Ordering::Relaxed);
        self.max.fetch_max(v, Ordering::Relaxed);
    }
    fn snapshot(&self) -> (u64, u64, u64) {
        (
            self.count.load(Ordering::Relaxed),
            self.total.load(Ordering::Relaxed),
            self.max.load(Ordering::Relaxed),
        )
    }
}
```
```rust tests
use std::sync::Arc;
use std::thread;

fn main() {
    let s = Stats::new();
    for v in [5, 90, 12] { s.record(v); }
    check_eq!(s.snapshot(), (3, 107, 90));
    let shared = Arc::new(Stats::new());
    let hs: Vec<_> = (0..4u64).map(|t| {
        let s = Arc::clone(&shared);
        thread::spawn(move || for i in 0..10_000u64 { s.record((i * 7 + t) % 1000); })
    }).collect();
    for h in hs { h.join().unwrap(); }
    let (count, _, max) = shared.snapshot();
    check_eq!(count, 40_000);
    check_eq!(max, 999);
    cm::done();
}
```
- **L9–L10** `fetch_add` makes each increment indivisible: no updates are lost, unlike `load` + `store`.
- **L11** `fetch_max` atomically replaces the value only if the new one is larger. The starter **stored** the latest value, so the "max" was just whatever arrived last: 12 instead of 90.
- **L13–L19** `Relaxed` is enough for independent statistics; the three loads aren't a consistent snapshot of one instant (a `record` may land between them), which is acceptable for monitoring.
:::

## 20.6 Waiting without wasting time: Condvar, park and Barrier

A thread that has nothing to do should sleep. Asking "is it ready yet?" in a loop burns a whole core. Rust offers three ways to sleep until something happens.

**`Condvar`** (condition variable) belongs to a `Mutex`. `wait` does two things as one step: it unlocks the mutex and goes to sleep. When woken, it locks again before returning. Here is a queue that holds at most a few items, so that a fast producer waits for a slow consumer:

```rust
use std::collections::VecDeque;
use std::sync::{Condvar, Mutex};
use std::thread;

struct Bounded<T> { items: Mutex<VecDeque<T>>, limit: usize, not_empty: Condvar, not_full: Condvar }

impl<T> Bounded<T> {
    fn new(limit: usize) -> Self {
        Bounded { items: Mutex::new(VecDeque::new()), limit, not_empty: Condvar::new(), not_full: Condvar::new() }
    }
    fn put(&self, x: T) {
        let guard = self.items.lock().unwrap();
        let mut q = self.not_full.wait_while(guard, |q| q.len() == self.limit).unwrap();
        q.push_back(x);
        self.not_empty.notify_one();
    }
    fn take(&self) -> T {
        let guard = self.items.lock().unwrap();
        let mut q = self.not_empty.wait_while(guard, |q| q.is_empty()).unwrap();
        let x = q.pop_front().unwrap();
        self.not_full.notify_one();
        x
    }
}

fn main() {
    let queue = Bounded::new(2);
    let total: u32 = thread::scope(|s| {
        s.spawn(|| for i in 1..=100 { queue.put(i) });
        s.spawn(|| (0..100).map(|_| queue.take()).sum()).join().unwrap()
    });
    println!("{total}");
}
```

:::warn Always wait for a condition
A thread may wake without being notified (a *spurious wake-up*), or another thread may be quicker. So `wait` belongs in a loop that tests the condition again. `wait_while` is that loop.
:::

**`thread::park`** puts the current thread to sleep until somebody calls `unpark` on its handle. It needs no mutex, and it remembers one early `unpark`, so the signal isn't lost. It may also wake for no reason: loop around it.

**`Barrier::new(n)`** lets n threads wait for each other, for example at the end of each step of a simulation.

| You want to wait for … | Use |
|---|---|
| a thread to finish | `join` |
| the next message | a channel |
| any condition on shared data | `Mutex` + `Condvar` |
| one particular thread's signal | `park` / `unpark` |
| everybody to reach the same point | `Barrier` |
| a value computed once | `OnceLock`, `LazyLock` |

Channels solve most of these cases with less thinking. The standard library's `sync_channel(n)` is a bounded queue already.

:::quiz single
Why does `Condvar::wait` take the `MutexGuard`?
- [ ] To check that you own a mutex at all
- [x] So it can unlock and fall asleep as one step. Otherwise a notification could slip in between and be lost
- [ ] To make the mutex fair
- [ ] It doesn't, it takes the `Mutex`
> If the thread unlocked first and slept afterwards, the producer could notify in the gap, and the consumer would sleep for ever.
:::

:::exercise A countdown latch
Write `Latch`: it starts with a count. `done()` lowers it by one. `wait()` sleeps until it reaches zero, and returns at once if it's already there. Extra calls of `done()` at zero do nothing.
```rust starter
use std::sync::{Condvar, Mutex};

struct Latch { left: Mutex<u32>, zero: Condvar }

impl Latch {
    fn new(n: u32) -> Self { Latch { left: Mutex::new(n), zero: Condvar::new() } }
    fn done(&self) {
        let mut left = self.left.lock().unwrap();
        *left = left.saturating_sub(1);
        self.zero.notify_all();
    }
    fn wait(&self) {
        let _left = self.left.lock().unwrap();
    }
}
```
```rust solution
use std::sync::{Condvar, Mutex};

struct Latch { left: Mutex<u32>, zero: Condvar }

impl Latch {
    fn new(n: u32) -> Self { Latch { left: Mutex::new(n), zero: Condvar::new() } }
    fn done(&self) {
        let mut left = self.left.lock().unwrap();
        *left = left.saturating_sub(1);
        if *left == 0 {
            self.zero.notify_all();
        }
    }
    fn wait(&self) {
        let left = self.left.lock().unwrap();
        let _done = self.zero.wait_while(left, |n| *n > 0).unwrap();
    }
}
```
```rust tests
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
fn main() {
    let latch = Latch::new(3);
    let finished = AtomicU32::new(0);
    let seen = std::thread::scope(|s| {
        for i in 0..3u64 {
            let (latch, finished) = (&latch, &finished);
            s.spawn(move || {
                std::thread::sleep(Duration::from_millis(20 * (i + 1)));
                finished.fetch_add(1, Ordering::SeqCst);
                latch.done();
            });
        }
        latch.wait();
        finished.load(Ordering::SeqCst)
    });
    check_eq!(seen, 3);
    latch.done();
    latch.wait();
    check_eq!(*latch.left.lock().unwrap(), 0);
    cm::done();
}
```
- **L10–L12** Only the last one needs to wake the waiting threads. All of them, because several may be waiting.
- **L16** Sleep while the count is positive. If it's zero already, `wait_while` returns immediately.
:::

## This module on one page

- `thread::scope` lets threads borrow local data.
- `Send`: may move to another thread. `Sync`: may be shared between threads.
- `Arc<Mutex<T>>` for shared state, channels for handing over ownership.
- Hold a lock as briefly as possible, and take several locks always in the same order.
- No data races doesn't mean no deadlocks, and no wrong order of events.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `Rc` in a thread | `Arc` |
| Keeping a lock while doing slow I/O | copy what you need, unlock, then work |
| A loop that waits by testing a flag | `Condvar`, channel or `park` |

## Module project: a thread pool and a parallel Mandelbrot renderer

**Goal.** Build a reusable **thread pool**: a fixed set of worker threads pulling jobs (boxed closures) from a shared channel. Workers share the receiver through `Arc<Mutex<Receiver<Job>>>`; `execute` sends a job; dropping the pool closes the channel and joins every worker, so shutdown is graceful and automatic (RAII). Use it to render the **Mandelbrot set** row by row in parallel, with results sent back over a second channel, and compare the time with a single-threaded render.

:::answer Full solution with line-by-line explanation
```rust
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Instant;

type Job = Box<dyn FnOnce() + Send + 'static>;

struct ThreadPool {
    workers: Vec<JoinHandle<usize>>,
    sender: Option<Sender<Job>>,
}

impl ThreadPool {
    fn new(size: usize) -> ThreadPool {
        assert!(size > 0);
        let (sender, receiver) = mpsc::channel::<Job>();
        let receiver: Arc<Mutex<Receiver<Job>>> = Arc::new(Mutex::new(receiver));
        let workers = (0..size)
            .map(|_| {
                let rx = Arc::clone(&receiver);
                thread::spawn(move || {
                    let mut done = 0;
                    loop {
                        let job = rx.lock().unwrap().recv();
                        match job {
                            Ok(job) => { job(); done += 1; }
                            Err(_) => return done,
                        }
                    }
                })
            })
            .collect();
        ThreadPool { workers, sender: Some(sender) }
    }

    fn execute<F: FnOnce() + Send + 'static>(&self, f: F) {
        self.sender.as_ref().unwrap().send(Box::new(f)).unwrap();
    }
}

impl Drop for ThreadPool {
    fn drop(&mut self) {
        drop(self.sender.take());
        let counts: Vec<usize> = self.workers.drain(..).map(|w| w.join().unwrap()).collect();
        println!("pool shut down; jobs per worker: {counts:?}");
    }
}

const W: usize = 72;
const H: usize = 28;
const MAX_ITER: u32 = 2000;

fn row(y: usize) -> Vec<u32> {
    (0..W).map(|x| {
        let cx = -2.2 + 3.0 * x as f64 / W as f64;
        let cy = -1.2 + 2.4 * y as f64 / H as f64;
        let (mut zx, mut zy, mut i) = (0.0f64, 0.0f64, 0);
        while zx * zx + zy * zy <= 4.0 && i < MAX_ITER {
            let t = zx * zx - zy * zy + cx;
            zy = 2.0 * zx * zy + cy;
            zx = t;
            i += 1;
        }
        i
    }).collect()
}

fn shade(i: u32) -> char {
    const RAMP: &[u8] = b" .:-=+*#%@";
    if i >= MAX_ITER { '@' } else { RAMP[(i as usize * 9 / 60).min(8)] as char }
}

fn main() {
    let t = Instant::now();
    let serial: Vec<Vec<u32>> = (0..H).map(row).collect();
    let serial_time = t.elapsed();

    let t = Instant::now();
    let (tx, rx) = mpsc::channel::<(usize, Vec<u32>)>();
    {
        let pool = ThreadPool::new(4);
        for y in 0..H {
            let tx = tx.clone();
            pool.execute(move || tx.send((y, row(y))).unwrap());
        }
    }
    drop(tx);
    let mut image: Vec<Vec<u32>> = vec![Vec::new(); H];
    for (y, r) in rx {
        image[y] = r;
    }
    let parallel_time = t.elapsed();

    assert_eq!(image, serial, "parallel and serial renders must match");
    for r in &image {
        println!("{}", r.iter().map(|&i| shade(i)).collect::<String>());
    }
    println!("serial {serial_time:.2?}, 4 threads {parallel_time:.2?}");
}
```
- **L6** A job is any closure that can be called once, sent to another thread, and owns everything it captures.
- **L8–L11** The pool owns its workers' handles and the sending end of the job channel. `Option` lets `drop` take the sender out.
- **L16–L17** One job channel; the receiver is shared by all workers through `Arc<Mutex<…>>`, since an `mpsc` receiver can't be cloned.
- **L18–L33** Each worker loops: lock the receiver, wait for a job, and run it. The `MutexGuard` is a temporary in the `let` statement, so the lock is released **before** the job runs: other workers can fetch jobs meanwhile. `recv` fails once all senders are gone, which ends the worker; it returns how many jobs it ran.
- **L36–L38** `execute` boxes the closure and sends it; the generic bounds are exactly those of `Job`.
- **L41–L47** Graceful shutdown: dropping the sender closes the channel, every worker's `recv` fails after the remaining jobs are done, and joining waits for them. Because it's in `Drop`, it happens automatically when the pool goes out of scope.
- **L53–L66** One row of the Mandelbrot set: each pixel iterates z ← z² + c and counts the steps until |z| > 2. Points inside the set hit the iteration limit, which is what makes some rows far more expensive than others.
- **L68–L71** Map iteration counts to characters.
- **L74–L76** The single-threaded reference render.
- **L78–L86** The parallel render: each job computes one row and sends `(row index, pixels)` back on a results channel. The pool is created in an inner block, so its `Drop` runs at the closing brace — after all jobs are queued and finished.
- **L87–L91** Drop the original results sender so the collection loop ends, then place each row by its index (rows arrive in completion order, not row order).
- **L94** The parallel result must equal the serial one exactly.

Output (timings vary between runs and machines):

```text
pool shut down; jobs per worker: [4, 12, 12, 0]
                                                                        
                                                ..                      
                                                .@...                   
                                               ...:...                  
                                              .:.:@=...                 
                                            ...-@@@@%...                
                                      :.:......:%@@@-...%.. ...         
                                     ..:@%:*@@@@@@@@@@@@@:.:::+.        
                                    ....-@@@@@@@@@@@@@@@@@@@@-.         
                      :.        .....-@@@@@@@@@@@@@@@@@@@@@@@%..        
                      ......:.......+%@@@@@@@@@@@@@@@@@@@@@@@@@%.       
                     ...:@%-%@*%:..:%@@@@@@@@@@@@@@@@@@@@@@@@@-..       
                   ....#=@@@@@@@@@:%@@@@@@@@@@@@@@@@@@@@@@@@@@-.        
                ....--:%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@.         
     @@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@=...         
                ....--:%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@.         
                   ....#=@@@@@@@@@:%@@@@@@@@@@@@@@@@@@@@@@@@@@-.        
                     ...:@%-%@*%:..:%@@@@@@@@@@@@@@@@@@@@@@@@@-..       
                      ......:.......+%@@@@@@@@@@@@@@@@@@@@@@@@@%.       
                      :.        .....-@@@@@@@@@@@@@@@@@@@@@@@%..        
                                    ....-@@@@@@@@@@@@@@@@@@@@-.         
                                     ..:@%:*@@@@@@@@@@@@@:.:::+.        
                                      :.:......:%@@@-...%.. ...         
                                            ...-@@@@%...                
                                              .:.:@=...                 
                                               ...:...                  
                                                .@...                   
                                                ..                      
serial 4.97ms, 4 threads 3.15ms
```

Rows near the middle of the set cost thousands of iterations per pixel while rows at the edges cost a few, so the workers receive uneven work; pulling jobs from a shared queue (rather than giving each thread a fixed block of rows) balances that automatically. The first output line comes from the pool's `Drop`, which runs at the end of the inner block, before the image is printed; the uneven job counts show that some workers were busy with expensive rows while others picked up several cheap ones. (With only 28 small rows, thread start-up and hand-off costs limit the speed-up; real workloads have far more work per job.)
:::

## Five books, one chapter

:::merge
all: Ownership and the traits `Send` and `Sync` turn data races into compile errors.
trpl | shows the errors first, and lets each one lead to the next tool.
progrust | organises the topic by style: fork and join, channels, shared state.
rustaceans | asks why concurrency is hard at all: correctness, performance and scalability.
atomics | is the best single chapter on the basics, with the clearest explanation of condition variables and parking (section 20.6 here).
inaction | draws many small pictures and measures how the number of threads changes the time.
differ: The books from 2021 use external crates for scoped threads. Today `std::thread::scope` is built in, and this course uses it from the start.
:::

**Further reading on this topic**

:::books
effective | Item 17 | Being wary of shared-state parallelism
nomicon | Concurrency | Data races, `Send` and `Sync` in detail
:::
