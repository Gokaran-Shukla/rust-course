---
title: "Build Your Own Locks, Channels and Arc"
part: Part VI · The Complete Picture
focus: ★ In depth
time: 14 h
summary: The tools of Module 20, built by hand from the atomics of Module 29. A spin lock with a guard; a one-shot channel whose misuse doesn't compile; reference counting done right; a mutex that sleeps instead of spinning, and what the operating system contributes. The project is a lock-free ring buffer between two threads.
tag: Take Mutex, channel and Arc apart by building small versions of each.
first: 1,2,3
---

The best way to trust a tool is to build a simple one yourself. In this module you write a lock, a channel and an `Arc`. Each takes less than fifty lines. Don't use them in production: the ones in the standard library are faster and have been tested by millions. But afterwards, their documentation will read like plain English.

:::start
plain: A lock is a single key on a hook. Whoever takes the key may enter; the others wait. This module builds the hook, the key and the waiting room, one after the other.
can: build a lock whose guard makes misuse impossible
can: explain the orderings inside `Arc`
can: say what a futex is and why it's needed
words: spin lock, lock guard, UnsafeCell, critical section, reference counting, futex, ring buffer, lock-free
:::

## 30.1 A spin lock

A lock is one bit: free or taken. Taking it must be a single atomic step, so `swap(true)` is ideal: whoever gets `false` back has it.

The protected value sits in an **`UnsafeCell`**, the only legal way in Rust to change something behind a shared reference. `Cell`, `RefCell` and `Mutex` are all built on it.

```rust
use std::cell::UnsafeCell;
use std::ops::{Deref, DerefMut};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

struct SpinLock<T> { taken: AtomicBool, value: UnsafeCell<T> }

// SAFETY: the lock lets only one thread at a time reach the value. T: Send, because the value
// is used by (and so in effect moves between) different threads.
unsafe impl<T: Send> Sync for SpinLock<T> {}

struct Guard<'a, T> { lock: &'a SpinLock<T> }

impl<T> SpinLock<T> {
    const fn new(value: T) -> Self { SpinLock { taken: AtomicBool::new(false), value: UnsafeCell::new(value) } }
    fn lock(&self) -> Guard<'_, T> {
        while self.taken.swap(true, Ordering::Acquire) {
            while self.taken.load(Ordering::Relaxed) { thread::yield_now(); }
        }
        Guard { lock: self }
    }
}

impl<T> Deref for Guard<'_, T> {
    type Target = T;
    fn deref(&self) -> &T { unsafe { &*self.lock.value.get() } }            // SAFETY: a Guard exists only while locked
}
impl<T> DerefMut for Guard<'_, T> {
    fn deref_mut(&mut self) -> &mut T { unsafe { &mut *self.lock.value.get() } }   // SAFETY: as above
}
impl<T> Drop for Guard<'_, T> {
    fn drop(&mut self) { self.lock.taken.store(false, Ordering::Release); }
}

fn main() {
    let list = SpinLock::new(Vec::new());
    thread::scope(|s| {
        s.spawn(|| list.lock().push(1));
        s.spawn(|| { let mut g = list.lock(); g.push(2); g.push(2); });
    });
    let g = list.lock();
    println!("{}", *g == [1, 2, 2] || *g == [2, 2, 1]);
}
```

**The orderings are the envelope again.** Unlocking is a Release store, locking is an Acquire swap. So whatever the previous owner did in the *critical section* is visible to the next one.

**The guard is the clever part.** The value can only be reached through a `Guard`, a `Guard` only comes from `lock()`, and unlocking happens in `drop`. Forgetting to lock or unlock isn't a mistake you can make any more: it doesn't compile.

**The inner loop** only reads while waiting. Reading leaves the cache line shared; repeating `swap` would make all the waiting cores fight for it.

:::warn When spinning is wrong
If the owner is put to sleep by the operating system, everybody else burns time for nothing. Spin locks belong in kernels, and in places where the critical section is a few instructions long. This version calls `yield_now`, which makes it bearable elsewhere.
:::

:::quiz single
What would go wrong if `Guard`'s `drop` used `Relaxed`?
- [ ] The lock would never open
- [ ] Two threads could take the lock at the same time
- [x] The next owner could see the value without the latest changes
- [ ] Nothing
> The bit itself stays correct. What's lost is the promise about the *other* memory: a data race, and thus undefined behaviour.
:::

:::exercise try_lock
Add `fn try_lock(&self) -> Option<Guard<'_>>` to this small lock: it returns at once, with `None` if the lock is taken. The guard must unlock when it's dropped.
:::hint Hint
`compare_exchange(false, true, Acquire, Relaxed)`: success needs Acquire, failure needs nothing.
:::
```rust starter
use std::sync::atomic::{AtomicBool, Ordering};

struct Lock { taken: AtomicBool }
struct Guard<'a>(&'a Lock);

impl Lock {
    fn try_lock(&self) -> Option<Guard<'_>> {
        if self.taken.load(Ordering::Relaxed) { return None; }
        self.taken.store(true, Ordering::Relaxed);
        Some(Guard(self))
    }
    fn is_taken(&self) -> bool { self.taken.load(Ordering::Relaxed) }
}
```
```rust solution
use std::sync::atomic::{AtomicBool, Ordering};

struct Lock { taken: AtomicBool }
struct Guard<'a>(&'a Lock);

impl Lock {
    fn try_lock(&self) -> Option<Guard<'_>> {
        self.taken
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .ok()
            .map(|_| Guard(self))
    }
    fn is_taken(&self) -> bool { self.taken.load(Ordering::Relaxed) }
}

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.0.taken.store(false, Ordering::Release);
    }
}
```
```rust tests
fn main() {
    let l = Lock { taken: AtomicBool::new(false) };
    {
        let g = l.try_lock();
        check!(g.is_some());
        check!(l.try_lock().is_none());
        check!(l.is_taken());
    }
    check!(!l.is_taken());
    check!(l.try_lock().is_some());
    check!(!l.is_taken());
    cm::done();
}
```
- **L8–L9** Test and set in one step. In the starter, another thread could slip in between the `load` and the `store`.
- **L11** A guard is created only on success. `map(|_| …)` matters: a guard made for a failed attempt would unlock somebody else's lock when dropped.
- **L16–L20** Without `Drop`, the lock would stay taken for ever.
:::

## 30.2 A one-shot channel that can't be misused

The simplest channel carries exactly one message. It needs a place for the message and a flag. The obvious interface has obvious holes: `send` could be called twice, or `receive` before the message is there. You could check at run time and panic. Better: **let the types forbid it**.

```rust
use std::cell::UnsafeCell;
use std::mem::MaybeUninit;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::{self, Thread};

struct Shared<T> { slot: UnsafeCell<MaybeUninit<T>>, ready: AtomicBool }
unsafe impl<T: Send> Sync for Shared<T> {}      // SAFETY: `ready` hands the slot from sender to receiver

struct Sender<T> { shared: Arc<Shared<T>>, receiver: Thread }
struct Receiver<T> { shared: Arc<Shared<T>>, _not_send: std::marker::PhantomData<*const ()> }

fn channel<T>() -> (Sender<T>, Receiver<T>) {
    let shared = Arc::new(Shared { slot: UnsafeCell::new(MaybeUninit::uninit()), ready: AtomicBool::new(false) });
    (Sender { shared: shared.clone(), receiver: thread::current() }, Receiver { shared, _not_send: Default::default() })
}

impl<T> Sender<T> {
    fn send(self, message: T) {                                   // self: can be called only once
        unsafe { (*self.shared.slot.get()).write(message) };      // SAFETY: the only sender, before `ready`
        self.shared.ready.store(true, Ordering::Release);
        self.receiver.unpark();
    }
}

impl<T> Receiver<T> {
    fn receive(self) -> T {                                       // (waits for ever if the sender is dropped unused)
        while !self.shared.ready.swap(false, Ordering::Acquire) { thread::park(); }
        unsafe { (*self.shared.slot.get()).assume_init_read() }   // SAFETY: `ready` was true, and is false now
    }
}

impl<T> Drop for Shared<T> {
    fn drop(&mut self) {
        if *self.ready.get_mut() { unsafe { self.slot.get_mut().assume_init_drop() } }   // sent, never received
    }
}

fn main() {
    let (tx, rx) = channel();
    thread::spawn(move || tx.send(String::from("done")));
    println!("{}", rx.receive());
}
```

- **`send(self, …)`** consumes the sender. A second call is error E0382, "use of moved value". The rule "send only once" isn't a comment, it's checked.
- **`park` in a loop**, because a parked thread may wake for no reason.
- **`PhantomData<*const ()>`** makes the receiver `!Send`. The sender remembers which thread to wake, so the receiver mustn't move to a different one.
- **`Drop`** takes care of a message that was sent and never collected.

:::quiz single
Why does `Shared` need its own `Drop`?
- [ ] To free the `Arc`
- [x] `MaybeUninit` never drops its content, so an uncollected message would leak
- [ ] To wake the receiver
- [ ] To reset the flag for the next message
> The flag tells `Drop` whether there's something to drop.
:::

## 30.3 Arc: counting without a lock

`Arc<T>` is a pointer to a block on the heap with the value and a counter. Cloning adds one, dropping subtracts one, and whoever brings it to zero frees the block. The whole difficulty is in the orderings.

```rust miri
use std::ops::Deref;
use std::ptr::NonNull;
use std::sync::atomic::{AtomicUsize, Ordering, fence};

struct Inner<T> { count: AtomicUsize, value: T }
struct MyArc<T> { ptr: NonNull<Inner<T>> }

unsafe impl<T: Send + Sync> Send for MyArc<T> {}    // SAFETY: gives other threads &T, and the last one drops T
unsafe impl<T: Send + Sync> Sync for MyArc<T> {}

impl<T> MyArc<T> {
    fn new(value: T) -> Self {
        let block = Box::new(Inner { count: AtomicUsize::new(1), value });
        MyArc { ptr: NonNull::from(Box::leak(block)) }
    }
    fn inner(&self) -> &Inner<T> { unsafe { self.ptr.as_ref() } }     // SAFETY: alive while a MyArc exists
}

impl<T> Clone for MyArc<T> {
    fn clone(&self) -> Self {
        self.inner().count.fetch_add(1, Ordering::Relaxed);
        MyArc { ptr: self.ptr }
    }
}

impl<T> Deref for MyArc<T> {
    type Target = T;
    fn deref(&self) -> &T { &self.inner().value }
}

impl<T> Drop for MyArc<T> {
    fn drop(&mut self) {
        if self.inner().count.fetch_sub(1, Ordering::Release) == 1 {
            fence(Ordering::Acquire);
            drop(unsafe { Box::from_raw(self.ptr.as_ptr()) });        // SAFETY: we were the last one
        }
    }
}

fn main() {
    let a = MyArc::new(String::from("shared"));
    let b = a.clone();
    let t = std::thread::spawn(move || b.len());
    println!("{} {}", t.join().unwrap(), *a);
}
```

**Why `Relaxed` for the clone?** You can only clone an `Arc` you already hold, so the value can't disappear meanwhile. Nothing else has to be in order.

**Why Release and Acquire for the drop?** Other threads may have used the value just before dropping their handles. The one that frees it must see all of that as *finished*. Each drop publishes (Release), and the last one collects everything (the Acquire fence). The others don't need the fence and don't pay for it.

:::exercise get_mut
Real `Arc`s offer `get_mut(&mut self) -> Option<&mut T>`: mutable access, but only if there's exactly one handle. Add it to this version (without `Weak`).
```rust starter
use std::ptr::NonNull;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Inner<T> { count: AtomicUsize, value: T }
struct MyArc<T> { ptr: NonNull<Inner<T>> }

impl<T> MyArc<T> {
    fn new(value: T) -> Self {
        MyArc { ptr: NonNull::from(Box::leak(Box::new(Inner { count: AtomicUsize::new(1), value }))) }
    }
    fn get_mut(&mut self) -> Option<&mut T> {
        // SAFETY: wrong! other handles may be reading.
        Some(unsafe { &mut self.ptr.as_mut().value })
    }
}
```
```rust solution
use std::ptr::NonNull;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Inner<T> { count: AtomicUsize, value: T }
struct MyArc<T> { ptr: NonNull<Inner<T>> }

impl<T> MyArc<T> {
    fn new(value: T) -> Self {
        MyArc { ptr: NonNull::from(Box::leak(Box::new(Inner { count: AtomicUsize::new(1), value }))) }
    }
    fn get_mut(&mut self) -> Option<&mut T> {
        // SAFETY: the block is alive while we hold a handle.
        let count = unsafe { self.ptr.as_ref() }.count.load(Ordering::Acquire);
        // SAFETY: ours is the only handle, and `&mut self` keeps it from being cloned.
        (count == 1).then(|| unsafe { &mut self.ptr.as_mut().value })
    }
}
```
```rust tests
impl<T> Clone for MyArc<T> {
    fn clone(&self) -> Self { unsafe { self.ptr.as_ref() }.count.fetch_add(1, Ordering::Relaxed); MyArc { ptr: self.ptr } }
}
impl<T> Drop for MyArc<T> {
    fn drop(&mut self) {
        if unsafe { self.ptr.as_ref() }.count.fetch_sub(1, Ordering::AcqRel) == 1 { drop(unsafe { Box::from_raw(self.ptr.as_ptr()) }); }
    }
}
fn main() {
    let mut a = MyArc::new(5);
    *a.get_mut().unwrap() += 1;
    check_eq!(a.get_mut().map(|x| *x), Some(6));
    let b = a.clone();
    check!(a.get_mut().is_none());
    drop(b);
    check_eq!(a.get_mut().map(|x| *x), Some(6));
    cm::done();
}
```
- **L13** Acquire pairs with the Release in the other handles' `drop`: if we see 1, their last use of the value is over.
- **L15** `&mut self` means that nobody can clone *this* handle while the result is in use, and no other handle exists. So the reference is unique.
:::

## 30.4 Sleeping: what the operating system adds

A lock without spinning needs help from the kernel, because only the kernel can put a thread to sleep. On Linux the tool is the **futex** ("fast user-space mutex"), with two operations on an ordinary atomic integer:

- **wait(address, expected):** sleep, but only if the value is still `expected`. Checking and falling asleep are one step.
- **wake(address, n):** wake up to n threads that sleep on that address.

The trick is in the word *fast*: as long as nobody has to wait, the kernel isn't involved. A mutex needs three states:

| State | Meaning | Unlocking |
|---|---|---|
| 0 | free | – |
| 1 | taken, nobody waits | set 0, done |
| 2 | taken, somebody may be waiting | set 0, wake one |

Locking tries 0 → 1. If that fails, it sets 2 and sleeps while the value is 2. The crate `atomic-wait` offers these operations on Linux, Windows and macOS. Here's the same design with a hand-made waiting room, so that it runs everywhere:

```rust
use std::sync::atomic::{AtomicU32, Ordering::*};
use std::sync::{Condvar, Mutex};
use std::thread;

struct Kernel { door: Mutex<()>, bell: Condvar }                 // stands in for the operating system
impl Kernel {
    fn wait(&self, a: &AtomicU32, expected: u32) {
        let mut g = self.door.lock().unwrap();
        while a.load(Relaxed) == expected { g = self.bell.wait(g).unwrap(); }
    }
    fn wake(&self) { drop(self.door.lock().unwrap()); self.bell.notify_all(); }
}

struct RawLock { state: AtomicU32, os: Kernel, sleeps: AtomicU32 }
impl RawLock {
    fn lock(&self) {
        if self.state.compare_exchange(0, 1, Acquire, Relaxed).is_err() {
            while self.state.swap(2, Acquire) != 0 {             // 2: "wake me when you go"
                self.sleeps.fetch_add(1, Relaxed);
                self.os.wait(&self.state, 2);
            }
        }
    }
    fn unlock(&self) {
        if self.state.swap(0, Release) == 2 { self.os.wake(); }
    }
}

fn main() {
    let l = RawLock { state: AtomicU32::new(0), os: Kernel { door: Mutex::new(()), bell: Condvar::new() }, sleeps: AtomicU32::new(0) };
    let shared = AtomicU32::new(0);
    thread::scope(|s| for _ in 0..4 {
        s.spawn(|| for _ in 0..2000 {
            l.lock();
            shared.store(shared.load(Relaxed) + 1, Relaxed);     // load + store: correct only under the lock
            l.unlock();
        });
    });
    println!("{} additions, slept {} times out of 8000", shared.into_inner(), l.sleeps.into_inner());
}
```

The number of sleeps changes from run to run, but it's far below 8000: most of the time the lock is free. The standard library's `Mutex` on Linux works on the same principle, and also spins for a very short time before it sleeps.

:::quiz single
Why must `wait` compare the value again before it sleeps?
- [ ] To save electricity
- [x] The lock may have been released between our failed attempt and the call. Without the comparison we'd sleep and nobody would wake us
- [ ] To find out how many threads are waiting
- [ ] The kernel can't read user memory otherwise
> This gap is called a *lost wake-up*. `Condvar` solves the same problem with its mutex.
:::

## 30.5 Three ideas for going further

**Reader-writer lock.** The state counts the readers, and a special value (such as `u32::MAX`) means "a writer". Easy to build, hard to make fair: if new readers keep arriving, a writer can wait for ever.

**Sequence lock.** The writer raises a counter before and after each change, so it's odd during a write. Readers read the counter, the data, and the counter again, and repeat if it has changed or is odd. Readers never write anything, so they never slow each other down. Good for small data that's read constantly, such as the time.

**Read-copy-update.** The writer makes a changed *copy* and swaps one pointer. Readers never wait. The hard question is when the old copy can be freed. The crate `arc-swap` answers it for you.

| Situation | Take |
|---|---|
| Short critical section, normal program | `Mutex` |
| Many readers, long reading, rare writes | `RwLock` (measure!) |
| Configuration read everywhere, replaced now and then | `arc-swap`, or `RwLock<Arc<T>>` |
| One producer, one consumer, no waiting allowed (audio, network cards) | a ring buffer: the project below |

:::exercise A sequence lock
Finish `read` for this sequence lock with two values that belong together. It should repeat until it has a consistent pair. (The values are atomics, so there's no data race; the counter protects their *consistency*.)
```rust starter
use std::sync::atomic::{AtomicU64, Ordering, fence};

struct Pair { seq: AtomicU64, a: AtomicU64, b: AtomicU64 }

impl Pair {
    fn write(&self, a: u64, b: u64) {
        let s = self.seq.load(Ordering::Relaxed);
        self.seq.store(s + 1, Ordering::Relaxed);
        fence(Ordering::Release);
        self.a.store(a, Ordering::Relaxed);
        std::thread::yield_now();
        self.b.store(b, Ordering::Relaxed);
        self.seq.store(s + 2, Ordering::Release);
    }
    fn read(&self) -> (u64, u64) {
        let a = self.a.load(Ordering::Relaxed);
        std::thread::yield_now();
        (a, self.b.load(Ordering::Relaxed))
    }
}
```
```rust solution
use std::sync::atomic::{AtomicU64, Ordering, fence};

struct Pair { seq: AtomicU64, a: AtomicU64, b: AtomicU64 }

impl Pair {
    fn write(&self, a: u64, b: u64) {
        let s = self.seq.load(Ordering::Relaxed);
        self.seq.store(s + 1, Ordering::Relaxed);
        fence(Ordering::Release);
        self.a.store(a, Ordering::Relaxed);
        std::thread::yield_now();
        self.b.store(b, Ordering::Relaxed);
        self.seq.store(s + 2, Ordering::Release);
    }
    fn read(&self) -> (u64, u64) {
        loop {
            let before = self.seq.load(Ordering::Acquire);
            let pair = (self.a.load(Ordering::Relaxed), self.b.load(Ordering::Relaxed));
            fence(Ordering::Acquire);
            if before % 2 == 0 && self.seq.load(Ordering::Relaxed) == before {
                return pair;
            }
            std::thread::yield_now();
        }
    }
}
```
```rust tests
fn main() {
    let p = Pair { seq: AtomicU64::new(0), a: AtomicU64::new(0), b: AtomicU64::new(0) };
    p.write(3, 6);
    check_eq!(p.read(), (3, 6));
    let torn = std::thread::scope(|s| {
        s.spawn(|| for i in 0..5000 { p.write(i, 2 * i); std::thread::yield_now(); });
        s.spawn(|| (0..5000).filter(|_| { let (a, b) = p.read(); b != 2 * a }).count()).join().unwrap()
    });
    check_eq!(torn, 0);
    check_eq!(p.read(), (4999, 9998));
    cm::done();
}
```
- **L17** Acquire: the values we read next are at least as new as this counter.
- **L19** The fence keeps the second look at the counter *after* the values were read.
- **L20** Even and unchanged: no write happened in between, so the two values belong together.
- **L23** Otherwise try again. Only readers repeat; the writer never waits.
:::

## This module on one page

- A lock is an atomic flag, an `UnsafeCell`, and a guard that unlocks in `drop`.
- Locking acquires, unlocking releases.
- Consuming `self` turns "only once" into a compile-time rule.
- `Arc`: relaxed increment, Release decrement, Acquire fence before freeing.
- Sleeping needs the kernel. A futex avoids the kernel when nobody waits.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `unsafe impl Sync` without `T: Send` | then even `Rc` could cross threads |
| Checking and sleeping in two steps | futex, `Condvar`, or `park` with a flag |
| Your own lock in production | `std::sync`, `parking_lot`, `crossbeam` |

## Module project: a lock-free ring buffer

**Goal.** Connect exactly one producer to one consumer without a lock. The buffer has a fixed capacity. `push` returns the item if it's full, `pop` returns `None` if it's empty, and neither ever waits. Make it impossible to have two producers, drop leftover items correctly, and keep the two counters in separate cache lines. Send 200 000 heap-allocated items through it and check that none is lost, doubled or out of order.

:::answer Full solution with line-by-line explanation
```rust
use std::cell::UnsafeCell;
use std::mem::MaybeUninit;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

#[repr(align(64))]
struct Padded(AtomicUsize);

pub struct Ring<T, const N: usize> {
    slots: [UnsafeCell<MaybeUninit<T>>; N],
    head: Padded,
    tail: Padded,
}

// SAFETY: split() hands out one Producer and one Consumer; each slot is accessed by one side
// at a time, and the Release/Acquire pairs on head and tail pass it from one to the other.
unsafe impl<T: Send, const N: usize> Sync for Ring<T, N> {}

pub struct Producer<'a, T, const N: usize> { ring: &'a Ring<T, N> }
pub struct Consumer<'a, T, const N: usize> { ring: &'a Ring<T, N> }

impl<T, const N: usize> Ring<T, N> {
    pub fn new() -> Self {
        assert!(N.is_power_of_two(), "the capacity must be a power of two");
        Ring {
            slots: [const { UnsafeCell::new(MaybeUninit::uninit()) }; N],
            head: Padded(AtomicUsize::new(0)),
            tail: Padded(AtomicUsize::new(0)),
        }
    }
    pub fn split(&mut self) -> (Producer<'_, T, N>, Consumer<'_, T, N>) {
        (Producer { ring: self }, Consumer { ring: self })
    }
}

impl<T, const N: usize> Producer<'_, T, N> {
    pub fn push(&mut self, value: T) -> Result<(), T> {
        let tail = self.ring.tail.0.load(Ordering::Relaxed);
        let head = self.ring.head.0.load(Ordering::Acquire);
        if tail.wrapping_sub(head) == N {
            return Err(value);
        }
        // SAFETY: the slot is empty, and only the producer writes to empty slots.
        unsafe { (*self.ring.slots[tail % N].get()).write(value) };
        self.ring.tail.0.store(tail.wrapping_add(1), Ordering::Release);
        Ok(())
    }
}

impl<T, const N: usize> Consumer<'_, T, N> {
    pub fn pop(&mut self) -> Option<T> {
        let head = self.ring.head.0.load(Ordering::Relaxed);
        let tail = self.ring.tail.0.load(Ordering::Acquire);
        if head == tail {
            return None;
        }
        // SAFETY: the slot is full (Acquire saw the producer's Release), and we read it once.
        let value = unsafe { (*self.ring.slots[head % N].get()).assume_init_read() };
        self.ring.head.0.store(head.wrapping_add(1), Ordering::Release);
        Some(value)
    }
}

impl<T, const N: usize> Drop for Ring<T, N> {
    fn drop(&mut self) {
        while (Consumer { ring: self }).pop().is_some() {}
    }
}

fn main() {
    const ITEMS: u64 = 200_000;
    let mut ring: Ring<Box<u64>, 256> = Ring::new();
    let (mut tx, mut rx) = ring.split();

    let (sum, in_order) = thread::scope(|s| {
        s.spawn(move || {
            for i in 1..=ITEMS {
                let mut item = Box::new(i);
                while let Err(back) = tx.push(item) {
                    item = back;
                    thread::yield_now();
                }
            }
        });
        s.spawn(move || {
            let (mut sum, mut expected, mut in_order) = (0, 1, true);
            while expected <= ITEMS {
                match rx.pop() {
                    Some(x) => {
                        in_order &= *x == expected;
                        sum += *x;
                        expected += 1;
                    }
                    None => thread::yield_now(),
                }
            }
            (sum, in_order)
        })
        .join()
        .unwrap()
    });
    println!("{ITEMS} boxes received, in order: {in_order}");
    println!("sum {sum}, expected {}", ITEMS * (ITEMS + 1) / 2);

    let (mut tx, _) = ring.split();
    for i in 0..300 {
        if tx.push(Box::new(i)).is_err() {
            println!("full after {i} items; the ring drops them when it goes");
            break;
        }
    }
}
```

Output:

```text
200000 boxes received, in order: true
sum 20000100000, expected 20000100000
full after 256 items; the ring drops them when it goes
```

- **L6–L7** `head` is written by the consumer and `tail` by the producer. Padding keeps them from sharing a cache line.
- **L9–L13** The counters only grow (and eventually wrap round). The slot number is the counter modulo N. So "empty" is `head == tail` and "full" is a difference of N, and no slot is wasted.
- **L15–L17** The safety argument in one place: who may touch which slot, and what passes it on.
- **L31–L33** `split` borrows the ring mutably. While the two halves exist nobody can call it again, so there's never a second producer. No run-time check is needed.
- **L38** Our own counter: only we write to it, so `Relaxed` is enough.
- **L39** The other side's counter: Acquire, because a slot that the consumer has emptied must really be empty.
- **L44–L45** First write the item, then publish it with Release. This is the envelope of Module 29.
- **L58–L59** Move the item out, then give the slot back.
- **L64–L68** At the end, pop whatever is still there, so that each item is dropped once.
- **L77–L83** The producer keeps the item that `push` hands back, and tries again later.
- **L105–L111** 256 items fit. Number 257 is refused, and the ring drops the rest.

**Extensions.** Let the producer remember the last `head` it has seen, and look again only when the buffer *seems* full. Measure how much that saves. Then compare with `std::sync::mpsc::sync_channel(256)`.
:::

## Five books, one chapter

:::merge
all: Synchronisation tools are ordinary programs. Once you've built one, you'll choose and use them better.
atomics | is the model for this module: spin lock, channels, `Arc`, and finally mutex, condition variable and reader-writer lock on top of the futex, each improved in small steps. The code here is our own; read the book for the reasoning and the benchmarks.
rustaceans | explains the traits, `UnsafeCell` and aliasing rules that such code must obey.
trpl | shows the same tools from outside, which is where you should normally stay.
progrust | shows the full menu in the standard library, so that you know what you don't have to build.
differ: *Atomics and Locks* starts from the problem and arrives at the type. *The Rust Book* starts from the type. If one of them leaves you cold, try the other direction.
:::

**Further reading on this topic**

:::books
nomicon | Implementing Arc and Mutex | The official walk through `Arc`
effective | Item 17 | Why shared state needs respect
:::
