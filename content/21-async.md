---
title: Async Rust: Futures, Executors and await
part: Part IV · Systems and Expert
focus: ★★★ Advanced
time: 14 h
summary: Concurrency without a thread per task. Why async exists and when it helps; the Future trait, poll, Poll::Pending and the waker contract, written by hand; async fn and await as compiler-generated state machines; building executors from scratch - block_on with thread parking, and a multi-task round-robin scheduler; Pin, Unpin and self-referential futures; and the ecosystem - tokio, spawn, select, Send bounds and cancellation. Project: a deterministic async runtime with virtual time, timers and concurrent tasks.
tag: One thread, many waiting tasks: what `async` really does.
first: 1,2,3
---

A thread costs a few kilobytes to megabytes of memory and a context switch on every block. A server handling 100 000 mostly-idle connections can't afford 100 000 threads. **Async** lets one thread juggle many tasks: when a task would wait (for the network, a timer, another task), it *yields*, and the thread runs something else. Rust's async is distinctive: it's built on a simple trait, compiles to state machines with **no heap allocation per await**, and the runtime (the *executor*) is a library you choose. This module builds every piece from scratch with only the standard library, so you understand what tokio does for you.

:::start
plain: A waiter doesn't stand beside one table until the guests have chosen. He takes an order here, brings a plate there, and returns when somebody waves. An async program works like that waiter.
can: explain what a future is and who drives it
can: say when async is better than threads, and when it isn't
can: run several futures at the same time
words: async, await point, future, executor, waker, async task, pinning, cancellation, async stream
:::

## 21.1 Why async, and when

| | Threads | Async tasks |
|---|---|---|
| Memory per unit | stack, 2 MiB by default | the future's state, often a few hundred bytes |
| Switching | kernel context switch (~1–5 µs) | a function return + call (~ns) |
| Waiting | blocks the thread | returns `Pending`, the executor runs another task |
| Good for | CPU-bound work, simple blocking code | many concurrent I/O-bound tasks: servers, clients, crawlers |
| Pitfall | memory and switching at high counts | a blocking call stalls every task on that thread |

Async doesn't make computation faster: a task that does heavy computation without awaiting hogs its thread. It shines when tasks spend most of their time **waiting**.

```rust
use std::thread;
use std::time::{Duration, Instant};

fn main() {
    // 50 "requests" that each wait 20 ms: sequentially ~1 s, with one thread each ~20 ms.
    let t = Instant::now();
    let handles: Vec<_> = (0..50).map(|_| thread::spawn(|| thread::sleep(Duration::from_millis(20)))).collect();
    for h in handles { h.join().unwrap(); }
    println!("50 threads waiting in parallel: {:?}", t.elapsed());
    // Async achieves the same overlap with ONE thread, and scales to many thousands of waits.
}
```

:::quiz single
Which workload benefits most from async?
- [ ] Multiplying large matrices
- [x] Handling 50 000 network connections that are mostly idle
- [ ] Compressing one large file
- [ ] Sorting a vector
> CPU-bound work wants threads (or rayon); async helps when tasks wait.
:::

:::quiz multi
Which statements are true?
- [x] An async task that never awaits blocks its executor thread
- [x] Async tasks use far less memory than OS threads
- [ ] Async code always runs faster than threaded code
- [x] Rust's async runtime is a library, not part of the language
> The language provides `Future`, `async` and `.await`; executors such as tokio, async-std or smol are crates.
:::

:::exercise Overlapping waits
A server must perform requests with the given durations (ms), running at most `concurrency` at a time; each starts as soon as a slot is free, in the given order. Write `fn total_time(durations: &[u64], concurrency: usize) -> u64` returning when the last request finishes. Model it with a min-heap of slot finish times (`BinaryHeap<Reverse<u64>>`): each request takes the earliest-free slot.
```rust starter
fn total_time(durations: &[u64], concurrency: usize) -> u64 {
    durations.iter().sum::<u64>() / concurrency as u64
}
```
```rust solution
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn total_time(durations: &[u64], concurrency: usize) -> u64 {
    let mut slots: BinaryHeap<Reverse<u64>> = (0..concurrency.max(1)).map(|_| Reverse(0)).collect();
    let mut end = 0;
    for &d in durations {
        let Reverse(free_at) = slots.pop().unwrap();
        let finish = free_at + d;
        end = end.max(finish);
        slots.push(Reverse(finish));
    }
    end
}
```
```rust tests
fn main() {
    check_eq!(total_time(&[100, 100, 100, 100], 4), 100);
    check_eq!(total_time(&[100, 100, 100, 100], 1), 400);
    check_eq!(total_time(&[50, 10, 10], 2), 50);
    check_eq!(total_time(&[10, 10, 10], 2), 20);
    check_eq!(total_time(&[30, 20, 10], 2), 30);
    check_eq!(total_time(&[], 3), 0);
    cm::done();
}
```
- **L5** One entry per concurrent slot, all free at time 0; `Reverse` makes the heap give the **earliest** free slot.
- **L7–L11** Each request starts when the earliest slot frees up; the overall end time is the latest finish. The starter divided the total work evenly, which is right only for identical requests: one long request can't be split, so `[50, 10, 10]` on two slots takes 50, not 35.
:::

## 21.2 The Future trait

A **future** is a value representing a computation that may not have finished yet. Its whole interface is one method:

```rust norun
pub trait Future {
    type Output;
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output>;
}

pub enum Poll<T> { Ready(T), Pending }
```

An executor calls `poll`. If the future can finish, it returns `Ready(value)`. If it must wait, it returns `Pending` — and, crucially, **arranges to be woken**: it stores the `Waker` from the context and calls `waker.wake()` when progress is possible. The executor then polls it again. Returning `Pending` without arranging a wake-up means the task is never polled again: it hangs. That's the **waker contract**.

:::figure The poll loop: an executor polls a future; Pending means "wake me later" and the future stores the waker; whoever completes the awaited event calls wake(), and the executor polls again
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<defs><marker id="ah211" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxa" x="20" y="70" width="140" height="44" rx="6"/><text x="90" y="96" text-anchor="middle">executor</text>
<rect class="boxg" x="270" y="70" width="140" height="44" rx="6"/><text x="340" y="96" text-anchor="middle">future</text>
<rect class="box" x="520" y="70" width="140" height="44" rx="6"/><text x="590" y="90" text-anchor="middle">timer / socket /</text><text x="590" y="106" text-anchor="middle">other thread</text>
</g>
<line class="lnA" x1="160" y1="80" x2="266" y2="80" marker-end="url(#ah211)"/><text x="170" y="72" class="sm">1. poll(cx)</text>
<line class="lnA" x1="266" y1="104" x2="164" y2="104" marker-end="url(#ah211)"/><text x="170" y="124" class="sm">2. Pending</text>
<line class="lnA" x1="410" y1="86" x2="516" y2="86" marker-end="url(#ah211)"/><text x="418" y="78" class="sm">store waker</text>
<path class="lnA" d="M590,114 C590,175 90,175 90,118" fill="none" marker-end="url(#ah211)"/><text x="300" y="168" class="sm">3. event ready: waker.wake()  →  4. poll again → Ready(v)</text>
</svg>
:::

A hand-written future that needs to be polled several times before finishing:

```rust
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll, Waker};

struct Countdown(u32);

impl Future for Countdown {
    type Output = &'static str;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<&'static str> {
        if self.0 == 0 {
            Poll::Ready("liftoff")
        } else {
            println!("  poll: {} to go", self.0);
            self.0 -= 1;
            cx.waker().wake_by_ref();          // "poll me again soon"
            Poll::Pending
        }
    }
}

fn main() {
    let mut fut = Countdown(3);
    let mut cx = Context::from_waker(Waker::noop());   // a waker that does nothing (fine for a manual loop)
    let mut pinned = Pin::new(&mut fut);
    loop {
        if let Poll::Ready(v) = pinned.as_mut().poll(&mut cx) {
            println!("{v}");
            break;
        }
    }
}
```

:::quiz single
What must a future do before returning `Poll::Pending`?
- [ ] Nothing
- [x] Make sure its waker will be called when it can make progress
- [ ] Spawn a thread
- [ ] Return its partial result
> Otherwise the executor has no reason to poll it again, and the task hangs.
:::

:::quiz multi
Which statements about `Future` are true?
- [x] `poll` returns `Poll::Ready(output)` or `Poll::Pending`
- [x] Futures do nothing until polled
- [x] The `Context` passed to `poll` gives access to the task's `Waker`
- [ ] `poll` should block until the result is ready
> Blocking inside `poll` would stall every other task on the executor's thread.
:::

:::exercise A future that keeps its promise
Implement `Future` for `struct Yield { left: u32 }` with `Output = u32`: while `left > 0`, decrement it, **wake the waker** (`cx.waker().wake_by_ref()`) and return `Pending`; when it reaches 0, return `Ready` with the original count of pending polls. Store that count in an extra field `total`. The tests' executor detects futures that return `Pending` without waking, and reports them instead of hanging.
```rust starter
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll};

struct Yield { left: u32, total: u32 }

impl Yield {
    fn new(n: u32) -> Self { Yield { left: n, total: n } }
}

impl Future for Yield {
    type Output = u32;
    fn poll(mut self: Pin<&mut Self>, _cx: &mut Context<'_>) -> Poll<u32> {
        if self.left == 0 { return Poll::Ready(self.total); }
        self.left -= 1;
        Poll::Pending
    }
}
```
```rust solution
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll};

struct Yield { left: u32, total: u32 }

impl Yield {
    fn new(n: u32) -> Self {
        Yield { left: n, total: n }
    }
}

impl Future for Yield {
    type Output = u32;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<u32> {
        if self.left == 0 {
            return Poll::Ready(self.total);
        }
        self.left -= 1;
        cx.waker().wake_by_ref();
        Poll::Pending
    }
}
```
```rust tests
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::task::{Wake, Waker};
struct Flag(AtomicBool);
impl Wake for Flag { fn wake(self: Arc<Self>) { self.0.store(true, Ordering::SeqCst); } }
fn run<F: Future>(f: F) -> Result<(F::Output, u32), &'static str> {
    let flag = Arc::new(Flag(AtomicBool::new(false)));
    let waker = Waker::from(Arc::clone(&flag));
    let mut cx = Context::from_waker(&waker);
    let mut f = std::pin::pin!(f);
    let mut polls = 0;
    loop {
        polls += 1;
        match f.as_mut().poll(&mut cx) {
            Poll::Ready(v) => return Ok((v, polls)),
            Poll::Pending => if !flag.0.swap(false, Ordering::SeqCst) { return Err("returned Pending without waking: the task would hang"); },
        }
    }
}

fn main() {
    check_eq!(run(Yield::new(3)), Ok((3, 4)));
    check_eq!(run(Yield::new(0)), Ok((0, 1)));
    check_eq!(run(Yield::new(10)).map(|r| r.1), Ok(11));
    cm::done();
}
```
- **L14** `mut self: Pin<&mut Self>` lets the method modify the future's fields. `Yield` contains only integers, so it's `Unpin`, and field access through the `Pin` works directly.
- **L15–L17** Done: report how many times we waited.
- **L18–L20** Make progress, then **wake before returning `Pending`**. Here the future is immediately ready to be polled again, so it wakes itself; a real future would hand the waker to whatever it's waiting on (a timer, a socket). The starter forgot, and under a real executor the task would sleep forever — the tests' executor catches it instead.
:::

## 21.3 async and await

Writing `poll` by hand is tedious. `async fn` and `async { }` blocks generate futures automatically, and `.await` inside them polls another future, yielding `Pending` upward until it's ready:

```rust
use std::future::Future;
use std::pin::pin;
use std::task::{Context, Poll, Waker};

async fn add_slowly(a: u32, b: u32) -> u32 {      // returns impl Future<Output = u32>
    a + b
}

async fn compute() -> u32 {
    let x = add_slowly(1, 2).await;                // await: suspend here until ready
    let y = add_slowly(x, 10).await;
    let big = [0u8; 256];                          // a local that lives ACROSS an await
    yield_once().await;
    y + big.len() as u32
}

async fn yield_once() {                            // a future that returns Pending once
    let mut yielded = false;
    std::future::poll_fn(move |cx| {
        if yielded { return Poll::Ready(()); }
        yielded = true;
        cx.waker().wake_by_ref();
        Poll::Pending
    }).await
}

fn block_on<F: Future>(f: F) -> F::Output {        // a busy-polling executor, fine for demos
    let mut f = pin!(f);
    let mut cx = Context::from_waker(Waker::noop());
    loop {
        if let Poll::Ready(v) = f.as_mut().poll(&mut cx) { return v; }
    }
}

fn main() {
    let fut = compute();                           // nothing has run yet: futures are lazy
    println!("size of the compute() future: {} bytes", std::mem::size_of_val(&fut));
    println!("result: {}", block_on(fut));
}
```

The compiler turns each `async fn` into an **enum-like state machine**: one state per `.await` point, holding exactly the local variables that are alive across that await. Calling an async function only builds that value; it runs when polled. That's why its size is known (here it includes the 256-byte array, which lives across an await), why there's no heap allocation per call, and why **futures are lazy**: forgetting to `.await` (or spawn) a future means its code never runs (the compiler warns: "futures do nothing unless you `.await` or poll them").

:::figure An async fn compiles to a state machine: each await is a state that saves the locals still needed after it
<svg class="dg" viewBox="0 0 680 150" width="680" role="img">
<defs><marker id="ah212" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxw" x="10" y="50" width="110" height="44" rx="6"/><text x="65" y="76" text-anchor="middle">Start</text>
<rect class="boxa" x="150" y="50" width="140" height="44" rx="6"/><text x="220" y="70" text-anchor="middle">Await1</text><text x="220" y="86" text-anchor="middle">{ fut1 }</text>
<rect class="boxa" x="320" y="50" width="140" height="44" rx="6"/><text x="390" y="70" text-anchor="middle">Await2</text><text x="390" y="86" text-anchor="middle">{ x, fut2 }</text>
<rect class="boxa" x="490" y="50" width="100" height="44" rx="6"/><text x="540" y="70" text-anchor="middle">Await3</text><text x="540" y="86" text-anchor="middle">{ y, big }</text>
<rect class="boxg" x="610" y="50" width="60" height="44" rx="6"/><text x="640" y="76" text-anchor="middle">Done</text>
</g>
<line class="lnA" x1="120" y1="72" x2="146" y2="72" marker-end="url(#ah212)"/>
<line class="lnA" x1="290" y1="72" x2="316" y2="72" marker-end="url(#ah212)"/>
<line class="lnA" x1="460" y1="72" x2="486" y2="72" marker-end="url(#ah212)"/>
<line class="lnA" x1="590" y1="72" x2="606" y2="72" marker-end="url(#ah212)"/>
<text x="10" y="130" class="sm t-mut">each poll resumes from the saved state; Pending from an inner future leaves the machine in its current state</text>
</svg>
:::

:::quiz single
What happens when you call an `async fn` without awaiting its result?
- [ ] It runs in the background
- [x] It only builds the future; none of its body runs
- [ ] It runs synchronously to the end
- [ ] It panics
> Futures are lazy. Something must poll them: `.await`, an executor's `block_on`, or `spawn`.
:::

:::quiz multi
Which statements about `async fn` are true?
- [x] It returns an anonymous type implementing `Future`
- [x] Locals that live across an `.await` are stored inside the future
- [x] Each `.await` point becomes a state of a state machine
- [ ] Every `.await` allocates on the heap
> Heap allocation happens only if you box a future, e.g. for recursion or `dyn Future`.
:::

:::exercise Join two futures
Write `fn join2<A: Future, B: Future>(a: A, b: B) -> impl Future<Output = (A::Output, B::Output)>` that runs both futures **concurrently** within one task: each poll polls whichever of the two hasn't finished, storing its output, and returns `Ready` only when both are done. Use `std::future::poll_fn`, `Box::pin` to pin each future, and two `Option` slots for the outputs.
```rust starter
use std::future::{poll_fn, Future};
use std::task::Poll;

fn join2<A: Future, B: Future>(a: A, b: B) -> impl Future<Output = (A::Output, B::Output)> {
    let mut a = Box::pin(a);
    let mut b = Box::pin(b);
    poll_fn(move |cx| {
        let ra = match a.as_mut().poll(cx) { Poll::Ready(v) => v, Poll::Pending => return Poll::Pending };
        let rb = match b.as_mut().poll(cx) { Poll::Ready(v) => v, Poll::Pending => return Poll::Pending };
        Poll::Ready((ra, rb))
    })
}
```
```rust solution
use std::future::{poll_fn, Future};
use std::task::Poll;

fn join2<A: Future, B: Future>(a: A, b: B) -> impl Future<Output = (A::Output, B::Output)> {
    let mut a = Box::pin(a);
    let mut b = Box::pin(b);
    let mut ra: Option<A::Output> = None;
    let mut rb: Option<B::Output> = None;
    poll_fn(move |cx| {
        if ra.is_none() {
            if let Poll::Ready(v) = a.as_mut().poll(cx) {
                ra = Some(v);
            }
        }
        if rb.is_none() {
            if let Poll::Ready(v) = b.as_mut().poll(cx) {
                rb = Some(v);
            }
        }
        if ra.is_some() && rb.is_some() {
            Poll::Ready((ra.take().unwrap(), rb.take().unwrap()))
        } else {
            Poll::Pending
        }
    })
}
```
```rust tests
use std::cell::RefCell;
use std::rc::Rc;
use std::task::{Context, Waker};

fn yielding(name: &'static str, n: u32, log: Rc<RefCell<Vec<String>>>) -> impl Future<Output = u32> {
    let mut left = n;
    poll_fn(move |cx| {
        log.borrow_mut().push(format!("{name}{left}"));
        if left == 0 { return Poll::Ready(n * 10); }
        left -= 1;
        cx.waker().wake_by_ref();
        Poll::Pending
    })
}
fn block_on<F: Future>(f: F) -> F::Output {
    let mut f = std::pin::pin!(f);
    let mut cx = Context::from_waker(Waker::noop());
    loop { if let Poll::Ready(v) = f.as_mut().poll(&mut cx) { return v; } }
}

fn main() {
    let log = Rc::new(RefCell::new(Vec::new()));
    let r = block_on(join2(yielding("a", 2, log.clone()), yielding("b", 1, log.clone())));
    check_eq!(r, (20, 10));
    check_eq!(log.borrow().join(" "), "a2 b1 a1 b0 a0");
    check_eq!(block_on(join2(async { 1 }, async { "x" })), (1, "x"));
    cm::done();
}
```
- **L6–L7** `Box::pin` puts each future on the heap at a fixed address, giving a `Pin<Box<…>>` that can be polled repeatedly (`as_mut()` reborrows it as `Pin<&mut _>`).
- **L8–L9** Output slots, so a future that finishes early isn't polled again (polling a completed future is not allowed; many panic).
- **L10–L26** Each poll advances **both** unfinished futures, so their progress interleaves: `a2 b1 a1 b0 a0`. The starter returned `Pending` as soon as `a` was pending, without polling `b` — sequential, not concurrent: `b` only started after `a` finished, and it would also re-poll `a` after it completed.
- **L21–L25** Only when both slots are full is the pair returned; `take()` moves the outputs out of the slots.
:::

## 21.4 Executors and wakers

An **executor** drives futures to completion. The simplest real one, `block_on`, polls a single future and **sleeps** (instead of spinning) until the future's waker is called. A `Waker` can be built from any `Arc<T>` where `T: std::task::Wake`:

```rust
use std::future::Future;
use std::pin::pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};
use std::thread::{self, Thread};
use std::time::Duration;

struct ThreadWaker(Thread);
impl Wake for ThreadWaker {
    fn wake(self: Arc<Self>) { self.0.unpark(); }          // wake the executor's thread
}

fn block_on<F: Future>(f: F) -> F::Output {
    let mut f = pin!(f);
    let waker = Waker::from(Arc::new(ThreadWaker(thread::current())));
    let mut cx = Context::from_waker(&waker);
    loop {
        match f.as_mut().poll(&mut cx) {
            Poll::Ready(v) => return v,
            Poll::Pending => thread::park(),                // sleep until unpark (or spuriously)
        }
    }
}

/// A future completed by another thread after `ms` milliseconds.
fn delay(ms: u64) -> impl Future<Output = u64> {
    let state: Arc<Mutex<(bool, Option<Waker>)>> = Arc::new(Mutex::new((false, None)));
    let s2 = Arc::clone(&state);
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(ms));
        let mut st = s2.lock().unwrap();
        st.0 = true;
        if let Some(w) = st.1.take() { w.wake(); }           // the waker contract, fulfilled
    });
    std::future::poll_fn(move |cx| {
        let mut st = state.lock().unwrap();
        if st.0 { Poll::Ready(ms) } else { st.1 = Some(cx.waker().clone()); Poll::Pending }
    })
}

fn main() {
    let total = block_on(async {
        let a = delay(30).await;
        let b = delay(20).await;
        a + b
    });
    println!("waited {total} ms in total, sleeping instead of spinning");
}
```

A multi-task executor keeps a **queue of ready tasks**. Each task's waker, when called, puts the task back on the queue; the executor pops tasks and polls them. Tokio adds a **reactor** (which asks the operating system, through epoll/kqueue/IOCP, which sockets are ready and calls the right wakers), timers, and a work-stealing thread pool.

:::quiz single
In the `block_on` above, why does the loop call `thread::park()` on `Pending`?
- [ ] To give up forever
- [x] To sleep without burning CPU until a waker calls `unpark` on this thread
- [ ] Because futures must run on a different thread
- [ ] To clear the waker
> `park` may also wake spuriously; the loop simply polls again, which is harmless.
:::

:::quiz multi
Which statements about executors are true?
- [x] A `Waker` can be built from `Arc<T>` where `T: Wake`
- [x] Calling `wake` typically re-queues the task for polling
- [x] Tokio's reactor uses OS readiness APIs like epoll to know which I/O is ready
- [ ] Every future needs its own OS thread
> One executor thread can drive many thousands of futures.
:::

:::exercise A round-robin executor
Write `fn run_all(tasks: Vec<Pin<Box<dyn Future<Output = &'static str>>>>) -> Vec<&'static str>` that runs several futures **concurrently on one thread**: keep them in a `VecDeque`; repeatedly pop a task, poll it once, and either record its output (in completion order) or push it to the **back** of the queue. Use `Waker::noop()` (the tasks in this exercise always wake themselves). Return the outputs in the order the tasks finished.
```rust starter
use std::collections::VecDeque;
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll, Waker};

fn run_all(tasks: Vec<Pin<Box<dyn Future<Output = &'static str>>>>) -> Vec<&'static str> {
    let mut cx = Context::from_waker(Waker::noop());
    let mut done = Vec::new();
    for mut t in tasks {
        loop {
            if let Poll::Ready(v) = t.as_mut().poll(&mut cx) {
                done.push(v);
                break;
            }
        }
    }
    done
}
```
```rust solution
use std::collections::VecDeque;
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll, Waker};

fn run_all(tasks: Vec<Pin<Box<dyn Future<Output = &'static str>>>>) -> Vec<&'static str> {
    let mut cx = Context::from_waker(Waker::noop());
    let mut queue: VecDeque<_> = tasks.into_iter().collect();
    let mut done = Vec::new();
    while let Some(mut task) = queue.pop_front() {
        match task.as_mut().poll(&mut cx) {
            Poll::Ready(v) => done.push(v),
            Poll::Pending => queue.push_back(task),
        }
    }
    done
}
```
```rust tests
fn steps(name: &'static str, n: u32) -> Pin<Box<dyn Future<Output = &'static str>>> {
    let mut left = n;
    Box::pin(std::future::poll_fn(move |cx| {
        if left == 0 { return Poll::Ready(name); }
        left -= 1;
        cx.waker().wake_by_ref();
        Poll::Pending
    }))
}

fn main() {
    check_eq!(run_all(vec![steps("slow", 5), steps("fast", 1), steps("medium", 3)]), vec!["fast", "medium", "slow"]);
    check_eq!(run_all(vec![steps("a", 0), steps("b", 0)]), vec!["a", "b"]);
    check_eq!(run_all(vec![]), Vec::<&str>::new());
    cm::done();
}
```
- **L7** Every task gets the same no-op waker; in this cooperative setting, "re-queue after `Pending`" stands in for "wake".
- **L8** The run queue. `Pin<Box<dyn Future>>` lets tasks of different types share one queue; the box keeps each future at a fixed address while it moves around the queue.
- **L10–L15** Poll each task **once**, then move on: a pending task goes to the back. The starter ran each task to completion before starting the next, so a slow first task delayed everything — exactly what async is meant to avoid — and finish order was just input order.
:::

## 21.5 Pin, and async in the real world

**Why `Pin`?** An async block may hold a reference to one of its own locals across an `.await` — say, a `&buf[..]` slice of a local array. The future then contains a pointer into itself: it's **self-referential**. Moving it to another address would leave that pointer dangling. `Pin<P>` is a wrapper around a pointer type that promises the pointee **will never move again** (unless it's `Unpin`, meaning moving it is harmless). Executors pin futures — on the heap with `Box::pin`, or on the stack with `std::pin::pin!` — before polling. Most types are `Unpin`; compiler-generated futures generally aren't. You rarely need more than: *pin a future before you poll it, and use `Pin<&mut Self>` in hand-written `poll` methods.*

In practice you use a runtime. Tokio, the most widely used:

```rust norun
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:8080").await?;
    loop {
        let (mut socket, addr) = listener.accept().await?;
        tokio::spawn(async move {                         // a lightweight task, not a thread
            let mut buf = [0u8; 1024];
            while let Ok(n) = socket.read(&mut buf).await {
                if n == 0 { break; }
                socket.write_all(&buf[..n]).await.ok();   // echo it back
            }
            println!("{addr} disconnected");
        });
    }
}

// Racing futures: whichever finishes first wins; the other is dropped (cancelled).
tokio::select! {
    reply = fetch(url) => println!("got {reply:?}"),
    _ = tokio::time::sleep(Duration::from_secs(2)) => println!("timed out"),
}
```

A complete tokio program you can run here. It shows `join!` (concurrent waiting), `spawn` (independent tasks), `timeout` and `select!` (cancellation by dropping the loser). Notice that the three joined requests take 300 ms in total, not 600 ms:

```rust crates
use std::time::Duration;
use tokio::time::{sleep, timeout};

async fn fetch(name: &str, ms: u64) -> String {
    sleep(Duration::from_millis(ms)).await;            // stands in for a network request
    format!("{name} ({ms} ms)")
}

#[tokio::main]
async fn main() {
    let start = tokio::time::Instant::now();

    // 1. Run three requests concurrently and wait for all of them.
    let (a, b, c) = tokio::join!(fetch("alpha", 300), fetch("beta", 200), fetch("gamma", 100));
    println!("join!: {a}, {b}, {c} — total {} ms", start.elapsed().as_millis() / 100 * 100);

    // 2. Spawn independent tasks; collect results through their JoinHandles.
    let handles: Vec<_> = (1..=4).map(|i| tokio::spawn(async move { fetch(&format!("task{i}"), 50 * i).await })).collect();
    for h in handles {
        println!("spawned -> {}", h.await.unwrap());
    }

    // 3. Race a slow request against a deadline: the loser is dropped (cancelled).
    match timeout(Duration::from_millis(150), fetch("slow", 1000)).await {
        Ok(r) => println!("finished: {r}"),
        Err(_) => println!("timeout: the slow request was cancelled after 150 ms"),
    }
    tokio::select! {
        r = fetch("fast", 50) => println!("select!: {r} won"),
        r = fetch("lazy", 500) => println!("select!: {r} won"),
    }
}
```

Things to know:

- **`spawn` requires `Send + 'static`** on a multi-threaded runtime, because tasks can move between worker threads. Holding an `Rc` or a `std::sync::MutexGuard` across an `.await` makes a future non-`Send`.
- **Cancellation is dropping.** A future that is dropped mid-way (by `select!`, a timeout, or a dropped `JoinHandle`) simply stops at its last `.await`; its destructors run. Code between awaits must leave state consistent.
- **Never block in async code.** `std::thread::sleep`, blocking file I/O or heavy computation stall the executor thread; use `tokio::time::sleep`, async I/O, or `spawn_blocking`.
- Async functions in traits are supported (`async fn` in traits since Rust 1.75), with some limits for `dyn` use.

:::quiz single
What does `Pin<&mut T>` guarantee for a `!Unpin` type `T`?
- [ ] The value can't be modified
- [x] The value won't be moved to another memory location
- [ ] The value lives forever
- [ ] The value is on the heap
> Self-referential futures rely on that guarantee; `Unpin` types (most ordinary types) may be moved freely.
:::

:::quiz multi
Which statements about real-world async Rust are true?
- [x] Dropping a future cancels it at its current await point
- [x] `tokio::spawn` usually requires the future to be `Send + 'static`
- [x] Calling `std::thread::sleep` inside an async task blocks the whole executor thread
- [ ] `select!` runs both branches to completion
> `select!` completes with the first branch and drops the others.
:::

:::exercise Who finishes first
Write `fn race<A: Future, B: Future>(a: A, b: B) -> impl Future<Output = Either<A::Output, B::Output>>`, the core of `select!`: poll `a`, and if it's ready return `Either::Left`; otherwise poll `b` and return `Either::Right` if it's ready; otherwise `Pending`. The other future is then dropped — that's cancellation. (`enum Either<L, R> { Left(L), Right(R) }` is defined in the tests.)
```rust starter
use std::future::{poll_fn, Future};
use std::task::Poll;

fn race<A: Future, B: Future>(a: A, b: B) -> impl Future<Output = Either<A::Output, B::Output>> {
    let mut a = Box::pin(a);
    let mut b = Box::pin(b);
    poll_fn(move |cx| {
        if let Poll::Ready(v) = b.as_mut().poll(cx) { return Poll::Ready(Either::Right(v)); }
        if let Poll::Ready(v) = a.as_mut().poll(cx) { return Poll::Ready(Either::Left(v)); }
        Poll::Pending
    })
}
```
```rust solution
use std::future::{poll_fn, Future};
use std::task::Poll;

fn race<A: Future, B: Future>(a: A, b: B) -> impl Future<Output = Either<A::Output, B::Output>> {
    let mut a = Box::pin(a);
    let mut b = Box::pin(b);
    poll_fn(move |cx| {
        if let Poll::Ready(v) = a.as_mut().poll(cx) {
            return Poll::Ready(Either::Left(v));
        }
        if let Poll::Ready(v) = b.as_mut().poll(cx) {
            return Poll::Ready(Either::Right(v));
        }
        Poll::Pending
    })
}
```
```rust tests
use std::task::{Context, Waker};
#[derive(Debug, PartialEq)]
enum Either<L, R> { Left(L), Right(R) }
fn after(n: u32, v: u32) -> impl Future<Output = u32> {
    let mut left = n;
    poll_fn(move |cx| { if left == 0 { Poll::Ready(v) } else { left -= 1; cx.waker().wake_by_ref(); Poll::Pending } })
}
fn block_on<F: Future>(f: F) -> F::Output {
    let mut f = std::pin::pin!(f);
    let mut cx = Context::from_waker(Waker::noop());
    loop { if let Poll::Ready(v) = f.as_mut().poll(&mut cx) { return v; } }
}

fn main() {
    check_eq!(block_on(race(after(1, 10), after(5, 20))), Either::Left(10));
    check_eq!(block_on(race(after(5, 10), after(2, 20))), Either::Right(20));
    check_eq!(block_on(race(after(0, 1), after(0, 2))), Either::Left(1));
    cm::done();
}
```
- **L8–L10** Poll `a` first, so that when both are ready on the same poll, `a` wins — a deterministic bias, like `select!` with the `biased;` option. The starter checked `b` first, so a tie went to `b`. (`tokio::select!` normally picks randomly among ready branches, for fairness.)
- **L11–L13** Then `b`.
- **L14** Neither is ready: both have registered wakers, so whichever becomes ready first will wake the task. When the race completes, the closure — and the losing future inside it — is dropped.
:::

## 21.6 Streams, and what cancellation means

A `Future` delivers **one** value later. A **stream** delivers many, one after the other: an asynchronous iterator. The standard library has no stable version yet; the `futures` crate has one, and it's small enough to write here:

```rust
use std::pin::{Pin, pin};
use std::task::{Context, Poll, Waker};
use std::future::poll_fn;

trait Stream {
    type Item;
    fn poll_next(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>>;
}

struct Ticks { n: u32, last: u32, ready: bool }       // ready only on every second poll

impl Stream for Ticks {
    type Item = u32;
    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<u32>> {
        if self.n == self.last { return Poll::Ready(None); }
        self.ready = !self.ready;
        if self.ready {
            cx.waker().wake_by_ref();                 // "please poll me again"
            return Poll::Pending;
        }
        self.n += 1;
        Poll::Ready(Some(self.n))
    }
}

async fn total(stream: impl Stream<Item = u32>) -> u32 {
    let mut stream = pin!(stream);
    let mut sum = 0;
    while let Some(x) = poll_fn(|cx| stream.as_mut().poll_next(cx)).await { sum += x; }
    sum
}

fn main() {
    let mut fut = pin!(total(Ticks { n: 0, last: 4, ready: false }));
    let mut cx = Context::from_waker(Waker::noop());
    let mut polls = 0;
    let sum = loop {
        polls += 1;
        if let Poll::Ready(v) = fut.as_mut().poll(&mut cx) { break v; }
    };
    println!("sum {sum} after {polls} polls");
}
```

`while let Some(x) = … .await` is the async counterpart of a `for` loop. Three outcomes are possible at each poll: an item, "not yet", or "finished".

**Cancellation is a drop.** A future does nothing unless polled, so to cancel it you simply stop polling and drop it. It ends at the `.await` where it was waiting, and its local variables are dropped as usual. That's convenient, and it has a trap: anything *half done* at that point stays half done. If a function has read two of four bytes into a local buffer and is then cancelled, those two bytes are lost.

A function is called **cancel-safe** if dropping it at any `.await` loses nothing. Keep partial progress in the object, not in a local variable, and check the documentation before you use a future in `select!`.

| | Threads | Async tasks |
|---|---|---|
| Cost of one | a stack, a kernel object | a few hundred bytes |
| Stop from outside | not possible | drop it |
| Long calculations | fine | blocks all other tasks |
| Many idle connections | expensive | ideal |

:::quiz single
A task is dropped while it waits at the second of three `.await` points. What happens?
- [ ] The rest runs to the end in the background
- [x] Its locals are dropped. The code after the second `.await` never runs
- [ ] The program panics
- [ ] The first `.await` is undone
> There is no undo, and no completion. Only destructors run.
:::

:::exercise A frame reader that survives cancellation
`Frames` collects bytes into frames of exactly 4. `poll_next_frame` is called with whatever bytes have arrived, possibly none, and returns a complete frame when there is one. The starter forgets partial data between calls. Keep it in the struct.
```rust starter
use std::task::Poll;

#[derive(Default)]
struct Frames { buf: Vec<u8> }

impl Frames {
    fn poll_next_frame(&mut self, arrived: &[u8]) -> Poll<[u8; 4]> {
        self.buf = arrived.to_vec();
        match self.buf.first_chunk::<4>() {
            Some(f) => Poll::Ready(*f),
            None => Poll::Pending,
        }
    }
}
```
```rust solution
use std::task::Poll;

#[derive(Default)]
struct Frames { buf: Vec<u8> }

impl Frames {
    fn poll_next_frame(&mut self, arrived: &[u8]) -> Poll<[u8; 4]> {
        self.buf.extend_from_slice(arrived);
        match self.buf.first_chunk::<4>() {
            Some(&frame) => {
                self.buf.drain(..4);
                Poll::Ready(frame)
            }
            None => Poll::Pending,
        }
    }
}
```
```rust tests
fn main() {
    let mut f = Frames::default();
    check_eq!(f.poll_next_frame(b"ab"), Poll::Pending);
    check_eq!(f.poll_next_frame(b""), Poll::Pending);
    check_eq!(f.poll_next_frame(b"cdefghi"), Poll::Ready(*b"abcd"));
    check_eq!(f.poll_next_frame(b""), Poll::Ready(*b"efgh"));
    check_eq!(f.poll_next_frame(b""), Poll::Pending);
    check_eq!(f.poll_next_frame(b"jkl"), Poll::Ready(*b"ijkl"));
    cm::done();
}
```
- **L8** Add to what's already there. The progress lives in `self`, so it survives when the future that called us is dropped.
- **L10** `&frame` copies the four bytes out, which ends the borrow of `buf`.
- **L11** Remove only the frame. The rest belongs to the next one.
:::

## This module on one page

- An `async fn` returns a future. Nothing runs until somebody polls it.
- `.await` is a point where the task may pause and others may run.
- The executor polls. The waker says when it's worth polling again.
- One after the other: two `.await`s. At the same time: `join`.
- Never block inside a task: no long calculation, no `thread::sleep`.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Calling an async function without `.await` | the compiler warns: read it |
| A `std` mutex guard held across `.await` | unlock first, or use an async mutex |
| Async for number crunching | threads or Rayon |

## Module project: a deterministic async runtime with virtual time

**Goal.** Build a small single-threaded async runtime with **virtual time**: tasks call `sleep(ms).await`, which registers a timer; the executor runs every ready task, and when none is ready it **jumps the clock** to the earliest timer and wakes the tasks waiting for it. Because time is simulated, the output is fully deterministic — ideal for testing concurrent logic. On top of it, run a simulation: three "downloads" of different lengths with progress reports, a heartbeat task, and a supervisor that waits for the downloads with a timeout.

:::answer Full solution with line-by-line explanation
```rust
use std::cell::RefCell;
use std::cmp::Reverse;
use std::collections::{BinaryHeap, VecDeque};
use std::future::Future;
use std::pin::Pin;
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};

type TaskId = usize;

#[derive(Default)]
struct Shared {
    now: u64,
    timers: BinaryHeap<Reverse<(u64, u64, TaskId)>>,
    seq: u64,
    current: TaskId,
}

thread_local! {
    static RT: RefCell<Shared> = RefCell::new(Shared::default());
}

fn now() -> u64 {
    RT.with(|r| r.borrow().now)
}

struct Sleep { until: u64, registered: bool }

fn sleep(ms: u64) -> Sleep {
    Sleep { until: now() + ms, registered: false }
}

impl Future for Sleep {
    type Output = ();
    fn poll(mut self: Pin<&mut Self>, _cx: &mut Context<'_>) -> Poll<()> {
        if now() >= self.until {
            return Poll::Ready(());
        }
        if !self.registered {
            let until = self.until;
            RT.with(|r| {
                let mut r = r.borrow_mut();
                r.seq += 1;
                let (seq, task) = (r.seq, r.current);
                r.timers.push(Reverse((until, seq, task)));
            });
            self.registered = true;
        }
        Poll::Pending
    }
}

struct TaskWaker { id: TaskId, ready: Arc<Mutex<VecDeque<TaskId>>> }

impl Wake for TaskWaker {
    fn wake(self: Arc<Self>) {
        self.ready.lock().unwrap().push_back(self.id);
    }
}

struct Runtime {
    tasks: Vec<Option<Pin<Box<dyn Future<Output = ()>>>>>,
    ready: Arc<Mutex<VecDeque<TaskId>>>,
}

impl Runtime {
    fn new() -> Self {
        Runtime { tasks: Vec::new(), ready: Arc::new(Mutex::new(VecDeque::new())) }
    }

    fn spawn(&mut self, f: impl Future<Output = ()> + 'static) {
        self.tasks.push(Some(Box::pin(f)));
        self.ready.lock().unwrap().push_back(self.tasks.len() - 1);
    }

    fn run(&mut self) {
        loop {
            let next = self.ready.lock().unwrap().pop_front();
            if let Some(id) = next {
                let Some(task) = self.tasks[id].as_mut() else { continue };
                RT.with(|r| r.borrow_mut().current = id);
                let waker = Waker::from(Arc::new(TaskWaker { id, ready: Arc::clone(&self.ready) }));
                if task.as_mut().poll(&mut Context::from_waker(&waker)).is_ready() {
                    self.tasks[id] = None;
                }
                continue;
            }
            let due = RT.with(|r| {
                let mut r = r.borrow_mut();
                let Reverse((t, _, _)) = *r.timers.peek()?;
                r.now = t;
                let mut woken = Vec::new();
                while let Some(&Reverse((t2, _, id))) = r.timers.peek() {
                    if t2 > t { break; }
                    r.timers.pop();
                    woken.push(id);
                }
                Some(woken)
            });
            match due {
                Some(ids) => self.ready.lock().unwrap().extend(ids),
                None => break,
            }
        }
    }
}

fn log(msg: String) {
    println!("[t={:>4} ms] {msg}", now());
}

async fn download(name: &'static str, chunks: u32, ms_per_chunk: u64, done: Rc<RefCell<Vec<&'static str>>>) {
    log(format!("{name}: start ({chunks} chunks)"));
    for c in 1..=chunks {
        sleep(ms_per_chunk).await;
        if c % 2 == 0 || c == chunks {
            log(format!("{name}: {}%", c * 100 / chunks));
        }
    }
    done.borrow_mut().push(name);
}

async fn heartbeat(period: u64, beats: u32) {
    for i in 1..=beats {
        sleep(period).await;
        log(format!("heartbeat {i}"));
    }
}

async fn supervisor(expected: usize, deadline: u64, done: Rc<RefCell<Vec<&'static str>>>) {
    loop {
        if done.borrow().len() == expected {
            log(format!("supervisor: all done, order {:?}", done.borrow()));
            return;
        }
        if now() >= deadline {
            log(format!("supervisor: TIMEOUT, finished only {:?}", done.borrow()));
            return;
        }
        sleep(25).await;
    }
}

fn main() {
    let done = Rc::new(RefCell::new(Vec::new()));
    let mut rt = Runtime::new();
    rt.spawn(download("video.mp4", 6, 40, Rc::clone(&done)));
    rt.spawn(download("notes.pdf", 2, 30, Rc::clone(&done)));
    rt.spawn(download("dataset.csv", 4, 55, Rc::clone(&done)));
    rt.spawn(heartbeat(100, 3));
    rt.spawn(supervisor(3, 200, Rc::clone(&done)));
    rt.run();
    log("runtime idle: no ready tasks and no timers".to_string());
}
```
- **L10–L22** Runtime state shared by the futures through a thread-local: the virtual clock, a min-heap of timers `(wake time, sequence number, task)`, and the task currently being polled. The sequence number breaks ties so that timers set for the same instant fire in the order they were set — determinism.
- **L28–L32** `sleep` creates a future that is ready once the virtual clock reaches its deadline.
- **L34–L52** Its `poll` registers a timer once (for the current task) and returns `Pending`. Here the "waker" is the timer entry: the runtime will make the task ready when the clock reaches the deadline. (A real runtime would store `cx.waker()` instead; the task id serves the same purpose in this single-threaded design.)
- **L54–L60** A `Waker` that re-queues its task by id.
- **L62–L65** Tasks are pinned, boxed futures; `None` marks a finished task.
- **L72–L75** Spawning stores the task and marks it ready to be polled for the first time.
- **L77–L88** Phase 1: poll every ready task once, telling the timers which task is current. A finished task's slot is set to `None`, dropping its future.
- **L89–L104** Phase 2: nothing is ready, so advance the clock to the earliest timer and collect **all** tasks whose timers fire at that instant; with no timers left, the runtime stops.
- **L109–L111** Logging stamped with virtual time.
- **L113–L122** A download sleeps once per chunk and reports progress every second chunk. Tasks share the `done` list through `Rc<RefCell<…>>`, fine on a single-threaded runtime (with tokio's multi-threaded runtime this would have to be `Arc<Mutex<…>>`).
- **L124–L129** A periodic heartbeat.
- **L131–L143** The supervisor polls the shared state every 25 ms until everything is done or its deadline passes. Its timeout fires at t = 200, before the video finishes.
- **L145–L155** Spawn five concurrent tasks and run until idle.

Output:

```text
[t=   0 ms] video.mp4: start (6 chunks)
[t=   0 ms] notes.pdf: start (2 chunks)
[t=   0 ms] dataset.csv: start (4 chunks)
[t=  60 ms] notes.pdf: 100%
[t=  80 ms] video.mp4: 33%
[t= 100 ms] heartbeat 1
[t= 110 ms] dataset.csv: 50%
[t= 160 ms] video.mp4: 66%
[t= 200 ms] heartbeat 2
[t= 200 ms] supervisor: TIMEOUT, finished only ["notes.pdf"]
[t= 220 ms] dataset.csv: 100%
[t= 240 ms] video.mp4: 100%
[t= 300 ms] heartbeat 3
[t= 300 ms] runtime idle: no ready tasks and no timers
```

Five tasks interleave on a single thread: three downloads progress together, the heartbeat keeps its rhythm, and the supervisor gives up at its 200 ms deadline while the video and the dataset are still running. Every run prints exactly this, because time is simulated: change a duration and the interleaving changes predictably. Real runtimes provide the same kind of facility for tests (`tokio::time::pause` makes tokio's clock virtual).
:::

## Twenty books, one chapter

:::merge
all: A future is a state machine that somebody has to poll. Async is for waiting, threads are for working.
trpl | has a full chapter in its recent editions: futures, joining, racing, streams, and how it all compares with threads.
progrust | builds a chat server and an executor of its own.
rustaceans | explains the machinery: generated state machines, `Pin` and wakers.
samson | builds what this module describes, down to the system calls. Module 36 follows its path.
asyncbook | The official guide, free *(the whole book)*
zero2prod | Async in a real web service *(Chapters 3 and 10)*
differ: *Rust Atomics and Locks* and *Rust in Action* leave async out. Examples from 2021 often use the `async-std` crate, which is no longer maintained. New projects generally use Tokio or smol.
:::
