---
title: "An Async Runtime from Scratch"
part: Part VI · The Complete Picture
focus: ★ Inside
time: 13 h
summary: What happens behind await, built piece by piece. A coroutine written by hand as a state machine; asking the operating system which of many files is ready; a reactor that sleeps for timers and sockets, and an executor that polls only what can go on; joining and racing futures; fairness, blocking and cancellation. The project is a complete single-threaded runtime in about a hundred lines, with an echo server on top.
tag: Build the machine behind await yourself: a hundred lines that serve many clients on one thread.
first: 1,3
---

In Module 21 you used futures and wrote a small `block_on`. One question stayed open: who wakes the task when a network packet arrives? This module answers it by building the missing half. In the end you have a small Tokio of your own, and the real one holds no secrets any more.

:::start
plain: One waiter serves ten tables. He doesn't stand next to table 1 until its guests have chosen. He goes where a hand is raised, and when nobody needs him, he sits down. The executor is the waiter, the futures are the tables, the wakers are the raised hands, and the reactor is the one who watches the room.
can: write an async function by hand as a state machine
can: wait for many files or sockets at once with a single system call
can: explain what a reactor does, and what an executor does
can: say what happens to a future that is dropped half-way
words: future, executor, waker, state machine, file descriptor, async task, pinning
:::

## 36.1 A function that can pause

A normal function keeps its variables in a stack frame, and the frame dies with the return. A **coroutine** has to give up control in the middle and continue later. There are two ways to do this:

| | Stackful (fibers, goroutines) | Stackless (Rust, C#, Python) |
|---|---|---|
| Where the variables live | on a stack of its own | in a struct |
| Memory for each task | some kilobytes, can grow | exactly what is needed |
| Can pause | anywhere, in any called function | only at `await` |
| Needs | a little assembly to switch stacks | a compiler that rewrites the function |

Rust writes the struct for you. It is an **enum**: one variant for each `await`, holding the variables that are still needed after it. By hand it looks like this:

```rust
/// What the compiler makes of:  let a = next().await; let b = next().await; a * b
enum Product { WaitA, WaitB { a: i64 }, Done }

impl Product {
    fn resume(&mut self, input: i64) -> Option<i64> {
        match *self {
            Product::WaitA => { *self = Product::WaitB { a: input }; None }        // pause
            Product::WaitB { a } => { *self = Product::Done; Some(a * input) }     // finished
            Product::Done => panic!("resumed after completion"),
        }
    }
}

fn main() {
    let mut tasks = [Product::WaitA, Product::WaitA];         // two of them take turns on one thread
    for (who, x) in [(0, 6), (1, 10), (1, 5), (0, 7)] {
        match tasks[who].resume(x) {
            None => println!("task {who} got {x} and waits"),
            Some(r) => println!("task {who} got {x} and is finished: {r}"),
        }
    }
    println!("size of one task: {} bytes", size_of::<Product>());
}
```

Sixteen bytes for a paused task. That is why a hundred thousand waiting tasks are no problem. It also explains two rules that seem strange at first: a recursive `async fn` needs a `Box` (its enum would contain itself), and a large array that lives across an `await` makes the future large.

:::exercise An async function by hand
Write the state machine for this function, in which every `next().await` receives one number:

`let a = next().await; let b = next().await; let c = next().await; (a + b) * c`

`resume` returns `None` as long as it waits, and `Some(result)` at the end. A call after the end panics.
:::hint Hint
What is still needed after the second number has arrived? Not a and b, only their sum.
:::
```rust starter
enum Calc { WaitA, WaitB(i64), WaitC(i64), Done }

impl Calc {
    fn resume(&mut self, x: i64) -> Option<i64> {
        match *self {
            Calc::WaitA => { *self = Calc::WaitB(x); None }
            Calc::WaitB(a) => { *self = Calc::WaitC(x); None }
            Calc::WaitC(sum) => Some(sum * x),
            Calc::Done => panic!("resumed after completion"),
        }
    }
}
```
```rust solution
enum Calc { WaitA, WaitB(i64), WaitC(i64), Done }

impl Calc {
    fn resume(&mut self, x: i64) -> Option<i64> {
        match *self {
            Calc::WaitA => { *self = Calc::WaitB(x); None }
            Calc::WaitB(a) => { *self = Calc::WaitC(a + x); None }
            Calc::WaitC(sum) => { *self = Calc::Done; Some(sum * x) }
            Calc::Done => panic!("resumed after completion"),
        }
    }
}
```
```rust tests
fn main() {
    let mut c = Calc::WaitA;
    check_eq!((c.resume(2), c.resume(3), c.resume(10)), (None, None, Some(50)));
    check_panics!(c.resume(1));
    let mut d = Calc::WaitA;
    let mut e = Calc::WaitA;
    d.resume(1); e.resume(100); d.resume(1); e.resume(100);
    check_eq!((d.resume(7), e.resume(1)), (Some(14), Some(200)));
    cm::done();
}
```
- **L1** One variant for each place where the function can wait, with exactly the values it still needs.
- **L7** The addition belongs to the piece of code between the second and the third `await`. The starter forgot `a`.
- **L8** The last piece moves to `Done`. Without it a further call would calculate a second result from old data.
:::

:::quiz single
Why does a future do nothing until somebody polls it?
- [ ] Because it is waiting for a thread
- [x] Because it is only a value: an enum in its first state
- [ ] Because the compiler runs it at the end of the program
- [ ] Because it must be sent to another thread first
> Calling an `async fn` builds the enum and returns it. Not one line of the body has run. JavaScript is different here: its promises start at once.
:::

## 36.2 Which of them is ready?

A server has a thousand connections, and most are silent. Reading one of them would block the thread. So we ask the operating system one question for all of them: "Which of these can be read *now*? Wake me when there is one." On Linux and macOS the old call for this is `poll`, on Linux the faster ones are `epoll` and `io_uring`, on macOS `kqueue`, on Windows IOCP.

This program watches three sockets on one thread. Three helper threads send something at different times:

```rust
use std::ffi::{c_int, c_short, c_ulong};
use std::io::{Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::{thread, time::Duration};

#[repr(C)]
struct PollFd { fd: c_int, events: c_short, revents: c_short }
const POLLIN: c_short = 1;
unsafe extern "C" { fn poll(fds: *mut PollFd, n: c_ulong, timeout_ms: c_int) -> c_int; }

fn main() {
    let mut ends = Vec::new();
    for (i, (name, ms)) in [("slow", 90), ("quick", 10), ("medium", 50)].into_iter().enumerate() {
        let (here, mut there) = UnixStream::pair().unwrap();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(ms));
            there.write_all(name.as_bytes()).unwrap();
        });
        ends.push((i, here));
    }
    let mut left = 3;
    while left > 0 {
        let mut fds: Vec<PollFd> = ends.iter().map(|e| PollFd { fd: e.1.as_raw_fd(), events: POLLIN, revents: 0 }).collect();
        // SAFETY: the pointer and the length describe a live vector of #[repr(C)] structs.
        let n = unsafe { poll(fds.as_mut_ptr(), fds.len() as c_ulong, 1000) };
        assert!(n > 0, "timeout or error");
        for i in (0..fds.len()).rev() {
            if fds[i].revents != 0 {
                let mut buf = [0; 16];
                let len = ends[i].1.read(&mut buf).unwrap();
                println!("socket {} says {:?}", ends[i].0, String::from_utf8_lossy(&buf[..len]));
                ends.remove(i);                              // finished with this one
                left -= 1;
            }
        }
    }
}
```

The thread slept during all the waiting, and the answers came in the order of their arrival. `poll` gets the whole list at each call, which costs time proportional to the number of connections. `epoll` keeps the list in the kernel and returns only the ready ones. That is the difference between a hundred connections and a hundred thousand.

**Readiness or completion?** `poll` and `epoll` say: "You *can* read now." You then read yourself. `io_uring` and Windows say: "I *have* read, here is your data." Then the buffer belongs to the kernel in the meantime. This fits less well with Rust's futures, because a future can be dropped at any time, and its buffer with it.

:::quiz single
A socket is reported as readable. You read 10 of the 100 bytes that have arrived and call `poll` again. What happens?
- [ ] It sleeps until new bytes arrive
- [x] It returns at once, because the socket is still readable
- [ ] The 90 bytes are lost
- [ ] It returns an error
> This is "level-triggered" behaviour: it reports a state. With `epoll` you can choose "edge-triggered": it reports only *changes*. Then you must read until the socket says `WouldBlock`, or the rest waits for ever.
:::

## 36.3 Reactor and executor

Now the parts fit together. A runtime has two halves:

- The **executor** holds the tasks and a queue of those that can go on. It takes one from the queue and polls it.
- The **reactor** holds what the tasks are waiting for: file descriptors and points in time, each with a waker. It asks the operating system and calls the wakers.

One round of a single-threaded runtime:

1. Poll all the tasks in the ready queue, until it is empty.
2. If no task is left, stop.
3. How long until the next timer? Sleep in `poll` for that time at most.
4. Call the wakers of everything that is ready. They put their tasks into the queue. Go to 1.

The **waker** is the only connection between the two halves. A task says to the reactor "here is my waker, and this is the socket", and returns `Pending`. The executor knows nothing about sockets, and the reactor knows nothing about tasks. For this reason libraries can be written for *any* runtime, at least in theory.

:::exercise The timer queue
The reactor needs to know which timer expires next. Finish `Timers`: `add(at, id)`, `next()` returns the earliest time, and `due(now)` removes all the timers with a time ≤ now and returns their ids, the earliest first. For equal times the one that was added first comes first.
:::hint Hint
`BinaryHeap` gives you the *largest* element. `std::cmp::Reverse` turns the order round.
:::
```rust starter
use std::collections::BinaryHeap;

#[derive(Default)]
struct Timers { heap: BinaryHeap<(u64, u64, u32)>, count: u64 }

impl Timers {
    fn add(&mut self, at: u64, id: u32) {
        self.count += 1;
        self.heap.push((at, self.count, id));
    }
    fn next(&self) -> Option<u64> { self.heap.peek().map(|t| t.0) }
    fn due(&mut self, now: u64) -> Vec<u32> {
        let mut out = Vec::new();
        while let Some(&(at, _, id)) = self.heap.peek() {
            if at > now { break; }
            self.heap.pop();
            out.push(id);
        }
        out
    }
}
```
```rust solution
use std::cmp::Reverse;
use std::collections::BinaryHeap;

#[derive(Default)]
struct Timers { heap: BinaryHeap<Reverse<(u64, u64, u32)>>, count: u64 }

impl Timers {
    fn add(&mut self, at: u64, id: u32) {
        self.count += 1;
        self.heap.push(Reverse((at, self.count, id)));
    }
    fn next(&self) -> Option<u64> { self.heap.peek().map(|t| t.0.0) }
    fn due(&mut self, now: u64) -> Vec<u32> {
        let mut out = Vec::new();
        while let Some(&Reverse((at, _, id))) = self.heap.peek() {
            if at > now { break; }
            self.heap.pop();
            out.push(id);
        }
        out
    }
}
```
```rust tests
fn main() {
    let mut t = Timers::default();
    check_eq!(t.next(), None);
    t.add(50, 1); t.add(10, 2); t.add(30, 3); t.add(10, 4);
    check_eq!(t.next(), Some(10));
    check_eq!(t.due(5), vec![]);
    check_eq!(t.due(30), vec![2, 4, 3]);
    check_eq!(t.next(), Some(50));
    check_eq!(t.due(1000), vec![1]);
    check_eq!(t.next(), None);
    cm::done();
}
```
- **L5** `Reverse` makes the smallest time the largest element.
- **L9–L10** The running number breaks ties: tuples are compared from left to right, so among equal times the older timer wins. The starter gave the *latest* timer first, and its `due` stopped too early.
- **L15–L16** Look first, remove afterwards. Everything after the first timer in the future is in the future, too.
:::

:::quiz multi
What does the reactor of a runtime do?
- [x] It asks the operating system which sockets are ready
- [x] It knows the next timer, and limits the sleep accordingly
- [ ] It polls the futures
- [x] It calls the wakers of the tasks whose event has happened
> Polling is the job of the executor. In Tokio both halves run on the same worker threads, but they are separate pieces of code.
:::

## 36.4 Joining and racing

`a.await; b.await` does one after the other. To make progress with both, a future has to contain both and pass on every poll. That is all `join!` does. `select!` is its sister: it finishes with the first one and *drops* the other.

:::exercise Join two futures
Finish `Join`: it is ready when both parts are ready, and it returns both results. A finished future may not be polled again (many panic then), so keep its result and drop the future. The starter polls again.
:::hint Hint
Keep `Option<A>` for the future and `Option<A::Output>` for the result. After `Ready`, set the future to `None`.
:::
```rust starter
use std::{future::Future, pin::Pin, task::{Context, Poll}};

struct Join<A: Future, B: Future> { a: Option<A>, b: Option<B>, ra: Option<A::Output>, rb: Option<B::Output> }

fn join<A: Future, B: Future>(a: A, b: B) -> Join<A, B> { Join { a: Some(a), b: Some(b), ra: None, rb: None } }

impl<A: Future + Unpin, B: Future + Unpin> Future for Join<A, B> where A::Output: Unpin, B::Output: Unpin {
    type Output = (A::Output, B::Output);
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let me = &mut *self;
        if let Some(f) = &mut me.a
            && let Poll::Ready(v) = Pin::new(f).poll(cx) { me.ra = Some(v); }
        if let Some(f) = &mut me.b
            && let Poll::Ready(v) = Pin::new(f).poll(cx) { me.rb = Some(v); }
        if me.ra.is_some() && me.rb.is_some() {
            Poll::Ready((me.ra.take().unwrap(), me.rb.take().unwrap()))
        } else { Poll::Pending }
    }
}
```
```rust solution
use std::{future::Future, pin::Pin, task::{Context, Poll}};

struct Join<A: Future, B: Future> { a: Option<A>, b: Option<B>, ra: Option<A::Output>, rb: Option<B::Output> }

fn join<A: Future, B: Future>(a: A, b: B) -> Join<A, B> { Join { a: Some(a), b: Some(b), ra: None, rb: None } }

impl<A: Future + Unpin, B: Future + Unpin> Future for Join<A, B> where A::Output: Unpin, B::Output: Unpin {
    type Output = (A::Output, B::Output);
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let me = &mut *self;
        if let Some(f) = &mut me.a
            && let Poll::Ready(v) = Pin::new(f).poll(cx) { me.ra = Some(v); me.a = None; }
        if let Some(f) = &mut me.b
            && let Poll::Ready(v) = Pin::new(f).poll(cx) { me.rb = Some(v); me.b = None; }
        if me.a.is_none() && me.b.is_none() {
            Poll::Ready((me.ra.take().unwrap(), me.rb.take().unwrap()))
        } else { Poll::Pending }
    }
}
```
```rust tests
use std::task::Waker;
/// Ready at the n-th poll; panics if it is polled after that.
struct After(u32, char);
impl Future for After {
    type Output = char;
    fn poll(mut self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<char> {
        assert!(self.0 > 0, "polled after completion");
        self.0 -= 1;
        if self.0 == 0 { Poll::Ready(self.1) } else { Poll::Pending }
    }
}
fn polls_needed(a: u32, b: u32) -> (u32, (char, char)) {
    let mut j = join(After(a, 'a'), After(b, 'b'));
    let mut cx = Context::from_waker(Waker::noop());
    for n in 1.. { if let Poll::Ready(r) = Pin::new(&mut j).poll(&mut cx) { return (n, r); } }
    unreachable!()
}
fn main() {
    check_eq!(polls_needed(1, 1), (1, ('a', 'b')));
    check_eq!(std::panic::catch_unwind(|| polls_needed(1, 3)).ok(), Some((3, ('a', 'b'))));
    check_eq!(std::panic::catch_unwind(|| polls_needed(4, 2)).ok(), Some((4, ('a', 'b'))));
    cm::done();
}
```
- **L3** The futures and their results. Each slot is filled or empty at its own time.
- **L10** `Unpin` lets us work with an ordinary `&mut`. The real `join!` pins its parts on the spot, so it works with every future.
- **L12, L14** Both are polled on every call. After `Ready` the future is dropped at once, so nobody can poll it again.
- **L15–L16** Ready when nothing is left to do. The time is the *longer* one, not the sum: 3 polls for 1 and 3.
:::

## 36.5 Fairness, blocking and cancellation

A single thread serves everybody. This makes three mistakes possible that ordinary threads don't know:

**Blocking.** A task that calls `std::thread::sleep`, or calculates for a second, stops *all* the tasks. The compiler doesn't warn. Rule of thumb: no more than about 100 µs between two `await`s. Move longer work to a thread of its own (`spawn_blocking`).

**Unfairness.** A task whose data is always ready never returns `Pending`, and the others starve. Runtimes therefore give each task a budget, and take the turn away when it is used up. `yield_now().await` does it voluntarily.

**Cancellation.** Dropping a future ends it at its last `await`. The rest of the function never runs, but the destructors do:

```rust
use std::future::{Future, poll_fn};
use std::pin::pin;
use std::task::{Context, Poll, Waker};

struct Guard(&'static str);
impl Drop for Guard { fn drop(&mut self) { println!("  {} cleaned up", self.0); } }

async fn pause() {                                        // Pending once, then Ready
    let mut first = true;
    poll_fn(move |_| if std::mem::take(&mut first) { Poll::Pending } else { Poll::Ready(()) }).await
}
async fn work() {
    let _file = Guard("file");
    println!("  step 1");
    pause().await;
    println!("  step 2");
    pause().await;
    println!("  step 3");
}
fn main() {
    for polls in [3, 2] {
        println!("polled {polls} times:");
        let mut f = pin!(work());
        let mut cx = Context::from_waker(Waker::noop());
        for _ in 0..polls { let _ = f.as_mut().poll(&mut cx); }
    }                                                     // the future is dropped here
}
```

In the second run step 3 never happened. If step 1 had taken money from one account, and step 3 were to put it on another, the money would be gone. A function that survives a drop at each `await` is called **cancel-safe**. Keep steps that belong together in one piece without an `await`, or run them in a task of their own.

:::quiz single
`select!` waits for a message and for a timeout at the same time. The timeout wins. What has happened to the future that was reading the message?
- [ ] It goes on in the background
- [x] It was dropped at its last `await`. Bytes that it had read into its own variables are lost
- [ ] It returns an error
- [ ] It blocks the thread until the message is there
> So keep a half-read message *outside* the future, for example in a buffer that belongs to the connection. Then the next attempt continues where this one stopped.
:::

## This module on one page

- An `async fn` is an enum: one variant per `await`, with the variables needed later.
- One system call watches all the sockets. The thread sleeps in it.
- Executor: polls what's ready. Reactor: watches sockets and timers. Waker: the bridge.
- `join` polls both, `select` drops the loser.
- Don't block, stay fair, and expect to be dropped at every `await`.

**Common mistakes**

| Symptom | Likely cause |
|---|---|
| A task hangs for ever | `Pending` was returned, but no waker was stored |
| The CPU is at 100 % although nothing happens | the waker is called on every poll, or `poll` runs with timeout 0 |
| All the tasks stop for a second | blocking work inside a task |
| Data is lost with timeouts | the dropped future held a half-read message |

## Module project: a runtime with an echo server

**Goal.** Write a single-threaded runtime with `spawn`, `sleep` and `readable(socket)`. On top of it run a server task for each of three connections and three clients. Each client sleeps, sends a line and waits for the echo. All of it runs on one thread, and the whole takes as long as the *slowest* client, not as long as the sum.

**Plan.** The tasks live in a map from number to boxed future. The waker holds the number and the shared ready queue. Timers live in a `BTreeMap` with (time, number) as the key, so the first entry is always the next one.

:::answer Full solution with line-by-line explanation
```rust
use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::ffi::{c_int, c_short, c_ulong};
use std::future::{Future, poll_fn};
use std::io::{Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};
use std::time::{Duration, Instant};

#[repr(C)]
struct PollFd { fd: c_int, events: c_short, revents: c_short }
unsafe extern "C" { fn poll(fds: *mut PollFd, n: c_ulong, timeout_ms: c_int) -> c_int; }

type Task = Pin<Box<dyn Future<Output = ()>>>;
type Ready = Arc<Mutex<VecDeque<usize>>>;

#[derive(Default)]
struct Runtime {
    tasks: HashMap<usize, Task>,
    ready: Ready,
    count: usize,
    timers: BTreeMap<(Instant, usize), Waker>,
    sockets: Vec<(c_int, Waker)>,
}
thread_local! { static RT: RefCell<Runtime> = RefCell::default(); }

struct TaskWaker { id: usize, ready: Ready }
impl Wake for TaskWaker {
    fn wake(self: Arc<Self>) { self.ready.lock().unwrap().push_back(self.id); }
}

fn number() -> usize { RT.with_borrow_mut(|rt| { rt.count += 1; rt.count }) }

fn spawn(f: impl Future<Output = ()> + 'static) {
    let id = number();
    RT.with_borrow_mut(|rt| {
        rt.tasks.insert(id, Box::pin(f));
        rt.ready.lock().unwrap().push_back(id);
    });
}
async fn sleep(d: Duration) {
    let key = (Instant::now() + d, number());
    poll_fn(|cx| {
        if Instant::now() >= key.0 { return Poll::Ready(()); }
        RT.with_borrow_mut(|rt| rt.timers.insert(key, cx.waker().clone()));
        Poll::Pending
    }).await
}
async fn readable(s: &UnixStream) {
    let mut asked = false;
    poll_fn(|cx| {
        if asked { return Poll::Ready(()); }
        asked = true;
        RT.with_borrow_mut(|rt| rt.sockets.push((s.as_raw_fd(), cx.waker().clone())));
        Poll::Pending
    }).await
}

fn run() {
    let ready = RT.with_borrow(|rt| rt.ready.clone());
    loop {
        loop {                                                       // executor: poll what can go on
            let Some(id) = ready.lock().unwrap().pop_front() else { break };
            let Some(mut task) = RT.with_borrow_mut(|rt| rt.tasks.remove(&id)) else { continue };
            let waker = Waker::from(Arc::new(TaskWaker { id, ready: ready.clone() }));
            if task.as_mut().poll(&mut Context::from_waker(&waker)).is_pending() {
                RT.with_borrow_mut(|rt| rt.tasks.insert(id, task));
            }
        }
        let done = RT.with_borrow_mut(|rt| {                         // reactor: sleep until something happens
            if rt.tasks.is_empty() { return true; }
            let wait = rt.timers.first_key_value()
                .map_or(-1, |(k, _)| k.0.saturating_duration_since(Instant::now()).as_millis() as c_int + 1);
            let mut fds: Vec<PollFd> = rt.sockets.iter().map(|s| PollFd { fd: s.0, events: 1, revents: 0 }).collect();
            // SAFETY: the pointer and the length describe a live vector of #[repr(C)] structs.
            unsafe { poll(fds.as_mut_ptr(), fds.len() as c_ulong, wait) };
            for i in (0..fds.len()).rev() {
                if fds[i].revents != 0 { rt.sockets.swap_remove(i).1.wake(); }
            }
            let now = Instant::now();
            while let Some(first) = rt.timers.first_entry() {
                if first.key().0 > now { break; }
                first.remove().wake();
            }
            false
        });
        if done { return; }
    }
}

async fn serve(mut s: UnixStream) {
    let mut buf = [0; 64];
    loop {
        readable(&s).await;
        let n = s.read(&mut buf).unwrap();
        if n == 0 { return; }                                        // the client has hung up
        s.write_all(&buf[..n].to_ascii_uppercase()).unwrap();
    }
}
async fn client(name: &'static str, ms: u64, mut s: UnixStream) {
    sleep(Duration::from_millis(ms)).await;
    s.write_all(name.as_bytes()).unwrap();
    readable(&s).await;
    let mut buf = [0; 64];
    let n = s.read(&mut buf).unwrap();
    println!("after about {ms} ms: {name} -> {}", String::from_utf8_lossy(&buf[..n]));
}
fn main() {
    let start = Instant::now();
    for (name, ms) in [("anna", 150), ("bela", 50), ("carl", 100)] {
        let (a, b) = UnixStream::pair().unwrap();
        spawn(serve(a));
        spawn(client(name, ms, b));
    }
    run();
    println!("all finished, faster than one after the other: {}", start.elapsed().as_millis() < 300);
}
```

- **L17–L28** The whole state: tasks, the ready queue, timers and sockets. `thread_local!` lets `sleep` and `readable` find the runtime without a parameter. Tokio does the same, and that is why its timers panic outside a runtime.
- **L30–L33** The waker knows only a number and the queue. It has to be `Send`, hence the `Arc<Mutex>`, although here everything stays on one thread.
- **L44–L50** `sleep` checks the time first, then leaves its waker with the reactor. It would do so again at each poll, because the waker may have changed.
- **L52–L60** `readable` registers once. The reactor removes the entry when it wakes the task, so the second poll means "ready".
- **L66–L71** The task is taken *out* of the map while it runs, so the runtime isn't borrowed when the task itself calls `spawn` or `sleep`. A finished task simply isn't put back.
- **L75–L76** The next timer limits the sleep. −1 means "without a limit". The +1 rounds up, or the loop would wake up a little too early and turn round once more for nothing.
- **L79** The only unsafe line of the runtime.
- **L94–L102** The server is written as if it had a thread for itself. When the client's socket is dropped, `read` returns 0 and the task ends.
- **L119** 150 ms instead of 300: the waiting times overlap.
:::

**Extensions.** Let `spawn` return a `JoinHandle` that can be awaited; write `timeout(d, future)`; replace `poll` with `epoll`; use several worker threads that share the ready queue.

## Twenty books, one chapter

:::merge
all: An async program is a set of state machines, a queue of those that can go on, and one place where the thread sleeps.
samson | builds all of it, from the raw system calls through fibers with their own stacks to a complete runtime. Its order of topics shaped this module.
asyncbook | explains the concepts of the official toolbox: wakers, streams, cancellation and structured concurrency.
rustaceans | concentrates on what a library author must know: pinning, and the contract between `poll` and the waker.
trpl | stays with the user's view, and shows how streams and `select` are used.
atomics | explains the thread parking and the queues that a runtime with several threads needs.
differ: Samson works with the operating system from the first page. The Async Book hides it behind small libraries. If you want to *use* async, read the second one. If you want to know why it behaves as it does, read the first.
:::
