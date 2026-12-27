---
title: "Without an Operating System: no_std, Allocators and Kernels"
part: Part VI · The Complete Picture
focus: ★ In depth
time: 14 h
summary: What's left of Rust when there's nothing below it. core, alloc and std; panic handlers and entry points; talking to hardware through volatile registers; writing a global allocator; interrupts and critical sections; how a small kernel starts. The project is an allocator on a fixed block of memory that really runs a program with strings, vectors and maps.
tag: Write Rust for places where nobody has prepared anything: chips, boot code, kernels.
first: 1,2,3
---

Your washing machine has a processor, but no Linux, no files and perhaps 20 KB of memory. Rust runs there as well. This module shows which parts of the language come along, and builds two of the parts that don't. Everything here that can run in a browser does; the pieces that need real hardware are marked.

:::start
plain: In a hotel, breakfast, heating and cleaning simply happen. On a mountain you have only what you carry. `std` is the hotel. `core` is the rucksack. This module packs the rucksack and builds a stove.
can: say what `core`, `alloc` and `std` contain
can: read and write hardware registers correctly
can: write a simple allocator
words: no_std, core library, alloc library, panic handler, memory-mapped I/O, volatile, register, allocator, fragmentation, interrupt, critical section
:::

## 34.1 Three libraries, not one

| Library | Needs | Contains |
|---|---|---|
| `core` | nothing | integers, `Option`, `Result`, slices, iterators, `fmt`, atomics, `Cell` |
| `alloc` | an allocator | `Box`, `Vec`, `String`, `Rc`, `Arc`, `BTreeMap`, `format!` |
| `std` | an operating system | all of the above, plus files, threads, the network, time, `HashMap`, `println!` |

`#![no_std]` at the top of a crate switches from `std` to `core`. The language doesn't change: ownership, traits, closures, `match` and even `async` stay. For a library, it's often easy, and makes it usable everywhere:

```rust
// In a library:  #![no_std]  at the top. Everything below uses only `core`.
use core::fmt::{self, Write};

/// Text in a fixed buffer: String for people without a heap.
struct Buf<const N: usize> { bytes: [u8; N], len: usize }

impl<const N: usize> Write for Buf<N> {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        let end = self.len + s.len();
        self.bytes.get_mut(self.len..end).ok_or(fmt::Error)?.copy_from_slice(s.as_bytes());
        self.len = end;
        Ok(())
    }
}

impl<const N: usize> Buf<N> {
    fn as_str(&self) -> &str { core::str::from_utf8(&self.bytes[..self.len]).unwrap_or("") }
}

fn main() {
    let mut b = Buf::<16> { bytes: [0; 16], len: 0 };
    println!("{:?} {:?}", write!(b, "t={:.1} C", 21.55), b.as_str());
    println!("{:?} {:?}", write!(b, " and much more"), b.as_str());
}
```

Implementing `write_str` is all it takes, and `write!` with all its formatting works. The same trick prints to a serial port or directly to the screen of a kernel.

:::quiz single
Why is `HashMap` in `std` but `BTreeMap` in `alloc`?
- [ ] `HashMap` is larger
- [x] `HashMap`'s default hasher needs random numbers from the operating system
- [ ] `BTreeMap` needs no memory
- [ ] For historical reasons only
> The random seed protects against chosen keys. Without a system there's no source for it. The crate `hashbrown` offers the same map for `no_std`, and you bring the hasher.
:::

## 34.2 Starting from nothing

An ordinary program doesn't start at `main`. The system loads it, sets up a stack, starts the runtime, and that calls `main`. Without a system, you do it yourself. The smallest possible kernel looks like this (it needs a bare-metal target, so it doesn't run here):

```rust norun
#![no_std]                          // no operating system
#![no_main]                         // no runtime to call main

use core::panic::PanicInfo;

#[panic_handler]
fn panic(_info: &PanicInfo) -> ! {  // somebody has to decide what a panic does
    loop {}
}

#[unsafe(no_mangle)]                // the linker looks for exactly this name
pub extern "C" fn _start() -> ! {   // never returns: there's nobody to return to
    loop {}
}
```

| Missing service | Who provides it now |
|---|---|
| Entry point | your `_start`, placed by a linker script |
| Stack | a few assembly instructions, or a crate such as `cortex-m-rt` |
| Panic message | your `#[panic_handler]` |
| Heap | your `#[global_allocator]` (section 34.4), or none |
| Printing | a driver for a serial port or the screen |

Build it with a target that has no system, for instance `cargo build --target thumbv7em-none-eabihf` for many ARM microcontrollers. For your first experiments, a board with the `embassy` framework or the `probe-rs` tools is the friendliest way in.

:::quiz single
What does the return type `!` of `_start` say?
- [ ] That it returns nothing useful
- [x] That it never returns. The compiler checks that every path ends in an endless loop, a reset or a halt
- [ ] That it's unsafe
- [ ] That it can only be called once
> `()` would mean "returns, without a value". Then the processor would continue with whatever bytes come next.
:::

## 34.3 Talking to hardware: volatile

Devices appear as memory addresses. Write a byte to a certain address and a lamp goes on, read another address and you get the temperature. This is **memory-mapped I/O**.

To the compiler, such an access looks pointless: "you write twice to the same place and never read it, so I'll drop the first write". That's why hardware needs **volatile** access: `read_volatile` and `write_volatile` are carried out exactly as often, and in exactly the order, in which you wrote them.

```rust
use core::cell::UnsafeCell;

#[repr(C)]
struct Uart { data: UnsafeCell<u32>, status: UnsafeCell<u32> }      // two registers side by side

const TX_READY: u32 = 1 << 5;

impl Uart {
    fn send(&self, byte: u8) {
        // SAFETY: both registers are valid for volatile access as long as `self` is.
        unsafe {
            while self.status.get().read_volatile() & TX_READY == 0 { core::hint::spin_loop(); }
            self.data.get().write_volatile(byte as u32);
        }
    }
}

fn main() {
    // On a chip:  let uart = unsafe { &*(0x4000_C000 as *const Uart) };
    let uart = Uart { data: UnsafeCell::new(0), status: UnsafeCell::new(TX_READY) };   // pretend
    for b in b"hi" { uart.send(*b); }
    println!("last byte: {}", unsafe { uart.data.get().read_volatile() } as u8 as char);
}
```

:::warn Volatile isn't atomic
Volatile speaks about a *device*. It says nothing about other threads and prevents no data race. For threads, use atomics.
:::

You'll rarely write addresses by hand. The makers of chips publish a description of all the registers, and the tool `svd2rust` turns it into types in which a wrong bit or a write to a read-only register doesn't compile.

:::exercise Bit fields
A timer's control register is laid out like this: bit 0 enable, bits 1–2 mode (0–3), bits 8–15 prescaler. Write three functions on a plain `u32`: `with_mode(reg, mode)` and `with_prescaler(reg, p)` return the register with **only** that field changed, and `mode(reg)` reads it. A mode above 3 must panic.
```rust starter
fn with_mode(reg: u32, mode: u32) -> u32 { reg | mode << 1 }
fn with_prescaler(reg: u32, p: u8) -> u32 { reg | (p as u32) << 8 }
fn mode(reg: u32) -> u32 { reg >> 1 }
```
```rust solution
fn field(reg: u32, shift: u32, width: u32, value: u32) -> u32 {
    let mask = (1 << width) - 1;
    assert!(value <= mask, "the value doesn't fit into the field");
    reg & !(mask << shift) | value << shift
}

fn with_mode(reg: u32, mode: u32) -> u32 { field(reg, 1, 2, mode) }
fn with_prescaler(reg: u32, p: u8) -> u32 { field(reg, 8, 8, p as u32) }
fn mode(reg: u32) -> u32 { reg >> 1 & 0b11 }
```
```rust tests
fn main() {
    check_eq!(with_mode(0b1, 2), 0b101);
    check_eq!(with_mode(0b111, 1), 0b011);
    check_eq!(with_prescaler(0xFFFF_FFFF, 0x12), 0xFFFF_12FF);
    check_eq!(mode(0xFF05), 2);
    check_eq!(mode(with_mode(u32::MAX, 0)), 0);
    check_panics!(with_mode(0, 4));
    cm::done();
}
```
- **L2** A mask as wide as the field.
- **L3** A value that's too large would spill into the neighbouring field.
- **L4** First clear the field, then insert. The starter only added bits with `|`, so an old mode 3 could never become 1.
- **L9** Shift down and cut off the rest.
:::

## 34.4 Writing an allocator

`Vec` doesn't know where its memory comes from. It calls the **global allocator**, which is any static that implements this trait:

```rust norun
pub unsafe trait GlobalAlloc {
    unsafe fn alloc(&self, layout: std::alloc::Layout) -> *mut u8;                    // null: no memory left
    unsafe fn dealloc(&self, ptr: *mut u8, layout: std::alloc::Layout);
    // realloc and alloc_zeroed have default versions
}
```

A `Layout` is a size and an alignment. The trait is `unsafe` because the compiler can't check your side of the bargain: blocks must not overlap, must be large enough, and must be aligned.

**The simplest allocator** just moves a mark forward: a **bump allocator**. It never frees single blocks, only everything at once. For work in phases (one frame of a game, one request to a server), that's not a weakness but the fastest solution there is.

```rust
use std::alloc::Layout;

struct Bump { size: usize, next: usize }

impl Bump {
    fn alloc(&mut self, l: Layout) -> Option<usize> {               // returns an offset, to keep it safe
        let start = self.next.next_multiple_of(l.align());
        let end = start.checked_add(l.size())?;
        if end > self.size { return None; }
        self.next = end;
        Some(start)
    }
    fn reset(&mut self) { self.next = 0; }
}

fn main() {
    let mut b = Bump { size: 64, next: 0 };
    println!("{:?}", b.alloc(Layout::new::<u8>()));
    println!("{:?} (aligned to 8)", b.alloc(Layout::new::<u64>()));
    println!("{:?}", b.alloc(Layout::new::<[u8; 60]>()));
    b.reset();
    println!("{:?}", b.alloc(Layout::new::<[u8; 60]>()));
}
```

**To free single blocks** you need to remember the holes. The usual trick: the free memory itself stores the list. Each free block contains its size and a pointer to the next one. Two dangers come with it:

- **Fragmentation.** A thousand free bytes in ten pieces can't satisfy a request for 200. The remedy is to **merge** neighbours when they're freed.
- **Search time.** Real allocators keep separate lists for common sizes, and a small stock per thread.

:::quiz single
A program allocates and frees blocks of different sizes for hours. In the end, 40 % of the memory is free, but a request for 1 KB fails. What's the likely cause?
- [ ] A memory leak
- [x] Fragmentation: the free memory is in pieces smaller than 1 KB
- [ ] A wrong alignment
- [ ] The stack has grown into the heap
> Nothing is lost, but nothing is in one piece either. Merging helps; so do fixed block sizes (a *pool*).
:::

:::exercise A pool of fixed blocks
Many embedded programs avoid a general heap and use a **pool**: N blocks of one size. Taking and returning take constant time, and there's no fragmentation. Finish `Pool`: `take` returns the number of a free block, and `give` returns it. Giving back a block that isn't taken, or doesn't exist, must panic.
```rust starter
struct Pool<const N: usize> { free: [usize; N], count: usize, taken: [bool; N] }

impl<const N: usize> Pool<N> {
    fn new() -> Self { Pool { free: core::array::from_fn(|i| N - 1 - i), count: N, taken: [false; N] } }
    fn take(&mut self) -> Option<usize> {
        self.count -= 1;
        Some(self.free[self.count])
    }
    fn give(&mut self, i: usize) {
        self.free[self.count] = i;
        self.count += 1;
        self.taken[i] = false;
    }
}
```
```rust solution
struct Pool<const N: usize> { free: [usize; N], count: usize, taken: [bool; N] }

impl<const N: usize> Pool<N> {
    fn new() -> Self { Pool { free: core::array::from_fn(|i| N - 1 - i), count: N, taken: [false; N] } }
    fn take(&mut self) -> Option<usize> {
        self.count = self.count.checked_sub(1)?;
        let i = self.free[self.count];
        self.taken[i] = true;
        Some(i)
    }
    fn give(&mut self, i: usize) {
        assert!(self.taken[i], "block {i} isn't in use");
        self.taken[i] = false;
        self.free[self.count] = i;
        self.count += 1;
    }
}
```
```rust tests
fn main() {
    let mut p = Pool::<3>::new();
    check_eq!((p.take(), p.take(), p.take(), p.take()), (Some(0), Some(1), Some(2), None));
    p.give(1);
    check_eq!((p.take(), p.take()), (Some(1), None));
    p.give(2);
    check_panics!(p.give(2));
    check_panics!(p.give(7));
    cm::done();
}
```
- **L6** Empty: `checked_sub` gives `None`. The starter would have panicked.
- **L8** Remember who's out, so that a double return can be noticed.
- **L12** A block returned twice would later be handed to two owners at once. For real memory, that's one of the most dangerous bugs there are. An index beyond N panics by itself.
:::

## 34.5 Interrupts

A device doesn't wait to be asked. It **interrupts**: the processor stops what it's doing, runs a handler function, and goes back. It's like a signal (Module 33), but from hardware. The consequence is the same: the handler can run *between any two instructions* of the main program, even on a chip with a single core.

So data shared between the main program and a handler needs protection, but a mutex would be fatal: the handler would wait for a lock whose owner it has just interrupted. The solution on small chips is a **critical section**: switch interrupts off for a moment, and put them back afterwards.

```rust
use std::cell::{Cell, RefCell};

thread_local!(static INTERRUPTS_ON: Cell<bool> = const { Cell::new(true) });       // pretend hardware

struct Token(());                                    // proof: "interrupts are off"

fn critical<R>(f: impl FnOnce(&Token) -> R) -> R {
    let before = INTERRUPTS_ON.replace(false);
    let result = f(&Token(()));
    INTERRUPTS_ON.set(before);                       // restore, don't just switch on: sections can be nested
    result
}

struct Shared<T>(RefCell<T>);
impl<T> Shared<T> {
    fn with<R>(&self, _proof: &Token, f: impl FnOnce(&mut T) -> R) -> R { f(&mut self.0.borrow_mut()) }
}

fn main() {
    let queue = Shared(RefCell::new(Vec::new()));
    critical(|t| queue.with(t, |q| q.push(7)));
    let n = critical(|t| { critical(|t| queue.with(t, |q| q.push(8))); println!("still off: {}", !INTERRUPTS_ON.get()); queue.with(t, |q| q.len()) });
    println!("{n} items, interrupts on: {}", INTERRUPTS_ON.get());
}
```

The `Token` is the Rust part of the idea: you can't reach the data without a proof that interrupts are off, and only `critical` hands out such proofs. The crate `critical-section` works like this on real chips.

**Rules for handlers:** be short, never wait, and pass the work on (set a flag, or put the byte into a ring buffer as in Module 30).

:::quiz single
Why does `critical` restore the *previous* state instead of simply switching interrupts on?
- [ ] It's quicker
- [x] Otherwise the end of an inner section would switch them on while the outer one still relies on them being off
- [ ] Some chips can't switch them on
- [ ] To save power
> Nested sections happen as soon as a function with a critical section is called from inside another one.
:::

## This module on one page

- `core` needs nothing, `alloc` needs an allocator, `std` needs an operating system.
- Without a system you supply the entry point and the panic handler.
- Hardware registers need volatile access. Volatile is not for threads.
- A bump allocator is the simplest and fastest. A free list can give back single blocks.
- Data shared with an interrupt handler belongs in a critical section.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| A plain write to a device register | `write_volatile` |
| Setting a field with `\|=` only | clear it first |
| A mutex in an interrupt handler | a critical section, or an atomic |

## Module project: a heap of your own

**Goal.** Write a general-purpose allocator on a fixed block of 128 KB: first fit, a free list inside the free memory itself, splitting blocks that are too large, and merging neighbours when they're freed. Protect it with a spin lock, make it the **global allocator**, and run an ordinary program with strings, vectors and maps on it. At the end, prove that everything was returned.

:::answer Full solution with line-by-line explanation
```rust
use std::alloc::{GlobalAlloc, Layout};
use std::cell::UnsafeCell;
use std::collections::BTreeMap;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};

const SIZE: usize = 128 * 1024;
const UNIT: usize = 16;

#[repr(C, align(16))]
struct Arena([u8; SIZE]);

struct Free { size: usize, next: *mut Free }

struct State { first: *mut Free, ready: bool, used: usize, peak: usize, calls: usize }

struct Kernel { lock: AtomicBool, arena: UnsafeCell<Arena>, state: UnsafeCell<State> }

// SAFETY: the state is only reached through with(), which holds the spin lock.
unsafe impl Sync for Kernel {}

impl Kernel {
    const fn new() -> Kernel {
        let state = State { first: ptr::null_mut(), ready: false, used: 0, peak: 0, calls: 0 };
        Kernel { lock: AtomicBool::new(false), arena: UnsafeCell::new(Arena([0; SIZE])), state: UnsafeCell::new(state) }
    }

    fn with<R>(&self, f: impl FnOnce(&mut State) -> R) -> R {
        while self.lock.compare_exchange_weak(false, true, Ordering::Acquire, Ordering::Relaxed).is_err() {
            std::hint::spin_loop();
        }
        // SAFETY: we hold the lock, so nobody else has a reference.
        let result = f(unsafe { &mut *self.state.get() });
        self.lock.store(false, Ordering::Release);
        result
    }
}

fn rounded(l: Layout) -> usize {
    l.size().max(UNIT).next_multiple_of(UNIT)
}

impl State {
    fn take(&mut self, arena: *mut Free, need: usize) -> *mut u8 {
        if !self.ready {
            self.ready = true;
            self.first = arena;
            // SAFETY: the arena is aligned to 16 and large enough for one header.
            unsafe { self.first.write(Free { size: SIZE, next: ptr::null_mut() }) };
        }
        let mut link: *mut *mut Free = &mut self.first;
        // SAFETY: every pointer in the list was written by this allocator and lies in the arena.
        unsafe {
            while !(*link).is_null() {
                let block = *link;
                let Free { size, next } = block.read();
                if size >= need {
                    *link = if size > need {
                        let rest = block.byte_add(need);
                        rest.write(Free { size: size - need, next });
                        rest
                    } else {
                        next
                    };
                    self.used += need;
                    self.peak = self.peak.max(self.used);
                    self.calls += 1;
                    return block.cast();
                }
                link = &raw mut (*block).next;
            }
        }
        ptr::null_mut()
    }

    fn give(&mut self, p: *mut u8, size: usize) {
        self.used -= size;
        let block: *mut Free = p.cast();
        let mut before: *mut Free = ptr::null_mut();
        let mut after = self.first;
        // SAFETY: as above; `p` came from take() with the same size.
        unsafe {
            while !after.is_null() && after < block {
                before = after;
                after = (*after).next;
            }
            block.write(Free { size, next: after });
            if !after.is_null() && block.byte_add(size) == after {
                (*block).size += (*after).size;
                (*block).next = (*after).next;
            }
            if before.is_null() {
                self.first = block;
            } else if before.byte_add((*before).size) == block {
                (*before).size += (*block).size;
                (*before).next = (*block).next;
            } else {
                (*before).next = block;
            }
        }
    }

    fn free_blocks(&self) -> usize {
        let (mut count, mut at) = (0, self.first);
        while !at.is_null() {
            count += 1;
            // SAFETY: `at` is in the free list.
            at = unsafe { (*at).next };
        }
        count
    }
}

// SAFETY: blocks don't overlap, are aligned to 16 and hold at least layout.size() bytes.
unsafe impl GlobalAlloc for Kernel {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if l.align() > UNIT { return ptr::null_mut(); }
        self.with(|s| s.take(self.arena.get().cast(), rounded(l)))
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        self.with(|s| s.give(p, rounded(l)))
    }
}

#[global_allocator]
static HEAP: Kernel = Kernel::new();

fn stats(label: &str) {
    let (used, peak, calls) = HEAP.with(|s| (s.used, s.peak, s.calls));
    println!("{label:<18} used {used:>6}  peak {peak:>6}  allocations {calls:>4}");
}

fn main() {
    println!("start");
    let base = HEAP.with(|s| s.used);
    {
        let mut squares: BTreeMap<String, Vec<u32>> = BTreeMap::new();
        for i in 1..=60u32 {
            squares.entry(format!("group {}", i % 7)).or_default().push(i * i);
        }
        stats("map is alive");
        println!("group 3 sums to {}", squares["group 3"].iter().sum::<u32>());
    }
    stats("map is gone");
    println!("everything returned: {}", HEAP.with(|s| s.used) == base);

    let mut blocks: Vec<Option<Box<[u8; 1024]>>> = (0..6).map(|_| Some(Box::new([0; 1024]))).collect();
    for i in [0, 2, 4] { blocks[i] = None; }
    let holes = HEAP.with(|s| s.free_blocks());
    drop(blocks);
    let merged = HEAP.with(|s| s.free_blocks());
    println!("free blocks with holes: {holes}, after freeing all: {merged}");
}
```

Output (the exact numbers depend on the version of the standard library):

```text
start
map is alive       used   2592  peak   2624  allocations   82
group 3 sums to 11589
map is gone        used   1584  peak   2624  allocations   82
everything returned: true
free blocks with holes: 4, after freeing all: 1
```

- **L7–L11** The whole memory, aligned to 16. Every block is a multiple of 16 bytes, so all blocks stay aligned, and each is large enough for the header of a free one.
- **L13** The header of a free block. It lies *in* the free memory and costs nothing.
- **L28–L36** The spin lock of Module 30. It has to be a spin lock: a `Mutex` could itself need memory.
- **L39–L41** Round up to whole units.
- **L45–L50** The first call turns the arena into one large free block. A constant initialiser can't contain a pointer into itself.
- **L51** `link` points at the *pointer* that leads to the current block. So removing a block is one assignment, whether it's the first or in the middle.
- **L57–L64** First fit. What's left of a larger block becomes a new free block in the same place in the list.
- **L73** Nothing fits: a null pointer. `Vec` then ends the program with "memory allocation failed".
- **L83–L86** The list is sorted by address. Find the place for the returned block.
- **L87–L91** If the next free block follows immediately, merge with it.
- **L92–L99** The same with the previous one. Without these lines, the memory would crumble into small pieces.
- **L117** Larger alignments aren't supported. Returning null is honest; a wrong address would be undefined behaviour.
- **L125–L126** From this line on, *every* allocation of the program goes through our code, including those of `println!`.
- **L147–L152** Three of six neighbouring blocks are freed, which leaves holes. After the rest has gone too, everything is a single block again.

**Extensions.** Try *best fit* instead of first fit, and count the holes. Support larger alignments. Then compare the speed with the system's allocator: ours has to search a list, and you'll see why professional ones don't.
:::

## Twenty books, one chapter

:::merge
all: Rust needs very little below it. What it needs, you can write yourself.
rustaceans | has the chapter on life without the standard library: `core` and `alloc`, panic handlers, allocators, low-level access and safe abstractions over hardware.
inaction | builds a small kernel in five steps: it starts, prints, saves power, survives exceptions and reports its own panics.
atomics | supplies the lock, and shows how the system calls below the standard library work.
progrust | gives the rules for raw pointers and unsafe traits that every allocator depends on.
embedded | takes you to real hardware: a board, its peripherals as types, and interrupts.
nomicon | `no_std`, panic handlers and minimal programs *(Beneath std)*
effective | Making library code `no_std` compatible *(Item 33)*
differ: Tools for bare metal change quickly, and commands from a printed book often need an update. Take the ideas from the books, and the exact commands from the *Embedded Rust Book* and *Writing an OS in Rust*, both free online.
:::
