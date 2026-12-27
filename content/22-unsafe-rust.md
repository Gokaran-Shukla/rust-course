---
title: ★ Unsafe Rust
part: Part IV · Systems and Expert
focus: ★★★ Expert
time: 14 h
summary: What the compiler can't check, and how to take responsibility for it. The five unsafe superpowers and what undefined behaviour is; raw pointers, pointer arithmetic, alignment and provenance; building safe abstractions over unsafe code, SAFETY comments and unsafe fn contracts; working with raw memory - std::alloc, Layout, MaybeUninit, ptr::read/write and ManuallyDrop; and the catalogue of undefined behaviour with Miri, the interpreter that detects it. Project: Vec<T> reimplemented from raw allocations, verified with drop counting.
tag: Five extra powers, and the promises you make when you use them.
first: 1,2,3
---

Safe Rust's guarantees come from rules the compiler can check. Some correct programs break those rules in ways the compiler can't verify: the implementation of `Vec` writes to uninitialised memory; `split_at_mut` creates two mutable references into one slice; calling C code involves pointers the compiler knows nothing about. **`unsafe`** marks those places. It doesn't turn off the borrow checker or type checking; it unlocks five specific operations, and transfers the responsibility for their correctness from the compiler to you.

The goal is always the same: **small, well-understood unsafe code wrapped in a safe interface**, so that no use of the safe interface can cause undefined behaviour.

:::start
plain: Safe Rust is driving with a co-pilot who grabs the wheel before an accident. `unsafe` sends the co-pilot out of the car for one short stretch. The road rules still apply, but now you alone make sure that they're kept.
can: name the things only unsafe code can do
can: write a safety comment that means something
can: wrap unsafe code in a safe interface, and test it with Miri
words: unsafe, raw pointer, undefined behaviour, invariant, safety comment, Miri, aliasing, transmute
:::

## 22.1 What unsafe allows, and what undefined behaviour is

Inside an `unsafe { }` block (or an `unsafe fn`), you may:

1. dereference a **raw pointer** (`*const T`, `*mut T`);
2. call an **`unsafe fn`** (including foreign functions, Module 23);
3. access or modify a **mutable static**;
4. implement an **`unsafe trait`** (such as `Send` and `Sync`);
5. access the fields of a **`union`**.

That's all. Everything else — types, borrows of references, bounds-checked indexing — is still checked.

**Undefined behaviour (UB)** is what happens when code breaks a rule the compiler relies on. The compiler assumes UB never happens and optimises accordingly, so a program with UB can do *anything*: work in debug and fail in release, corrupt unrelated data, or misbehave only on Tuesdays. The main sources of UB:

| Undefined behaviour | Example |
|---|---|
| dereferencing a dangling, null or misaligned pointer | reading through a pointer to freed memory |
| reading uninitialised memory as a value | `MaybeUninit::<i32>::uninit().assume_init()` |
| producing an invalid value | a `bool` that is 2, a `char` that's a surrogate, a null reference |
| breaking the aliasing rules | two `&mut` to the same data live at once, or writing through `&T` |
| data races | unsynchronised concurrent writes |
| calling a function with the wrong ABI or arguments | mismatched FFI signatures |

```rust
fn main() {
    let x = 42;
    let p = &x as *const i32;        // creating a raw pointer is safe
    let q = 0x1234usize as *const i32;   // so is making one from an arbitrary address
    let v = unsafe { *p };           // dereferencing needs `unsafe`
    println!("{v} {:?} {:?}", p.is_null(), q);
    // unsafe { *q }                 // would be UB: 0x1234 is not a valid i32 address
}
```

:::quiz single
Which of these requires an `unsafe` block?
- [ ] Creating a raw pointer with `&x as *const i32`
- [x] Reading through a raw pointer with `*p`
- [ ] Comparing two raw pointers
- [ ] Printing a raw pointer with `{:p}`
> Raw pointers are just numbers until you dereference them.
:::

:::quiz multi
Which statements about `unsafe` are true?
- [x] The borrow checker still checks references inside `unsafe` blocks
- [x] It allows calling `unsafe fn`s and dereferencing raw pointers
- [x] UB in unsafe code can cause failures far away from the unsafe block
- [ ] Code inside `unsafe` is not type-checked
> `unsafe` is a narrow unlock, not an "anything goes" switch.
:::

:::exercise Sum through a raw pointer
Write `fn sum_raw(p: *const i32, len: usize) -> i64` that sums `len` consecutive `i32`s starting at `p`, reading each with `unsafe { *p.add(i) }`. The caller guarantees that `p` points to `len` valid, initialised values. Document that requirement in a `// SAFETY:` comment at the unsafe block.
```rust starter
fn sum_raw(p: *const i32, len: usize) -> i64 {
    let mut total = 0i64;
    for i in 1..len {
        total += unsafe { *p.add(i) } as i64;
    }
    total
}
```
```rust solution
fn sum_raw(p: *const i32, len: usize) -> i64 {
    let mut total = 0i64;
    for i in 0..len {
        // SAFETY: the caller guarantees that p points to `len` initialised i32s,
        // so p.add(i) for i < len stays inside that allocation.
        total += unsafe { *p.add(i) } as i64;
    }
    total
}
```
```rust tests
fn main() {
    let v = vec![1, 2, 3, 4];
    check_eq!(sum_raw(v.as_ptr(), v.len()), 10);
    check_eq!(sum_raw(v.as_ptr(), 2), 3);
    let a = [i32::MAX, i32::MAX];
    check_eq!(sum_raw(a.as_ptr(), 2), 2 * i32::MAX as i64);
    check_eq!(sum_raw(std::ptr::null(), 0), 0);
    cm::done();
}
```
- **L3** Indices from 0 to `len − 1`. The starter skipped element 0. (Starting at 0 but going to `..=len` would read one past the end: UB, perhaps silently returning garbage.)
- **L4–L6** `p.add(i)` moves the pointer by `i` *elements* (4 bytes each), like `&v[i]` without the bounds check. The SAFETY comment states which caller promise makes the dereference valid — a convention the standard library and Clippy (`undocumented_unsafe_blocks`) enforce.
- Tests: with `len = 0`, the loop never dereferences, so even a null pointer is fine.
:::

## 22.2 Raw pointers

Raw pointers are like C pointers: they can be null, dangling or misaligned, they don't own anything, and they ignore borrowing rules. Methods do the arithmetic, in units of the pointee type:

| Operation | Meaning |
|---|---|
| `p.add(n)`, `p.sub(n)`, `p.offset(n)` | move by `n` elements (must stay within the same allocation, or one past its end) |
| `p.wrapping_add(n)` | move without the in-bounds requirement (but dereferencing still needs a valid address) |
| `p.byte_add(n)` | move by bytes |
| `p.read()`, `p.write(v)` | read / write a value (`*p` sugar) without dropping the old one |
| `p.read_unaligned()` | read from a possibly misaligned address |
| `p.is_null()`, `p.is_aligned()`, `p.cast::<U>()` | inspection, type change |
| `std::ptr::null()`, `NonNull<T>` | a null pointer / a pointer that is never null (niche-optimised) |

:::widget ptrarith type=i32
:::

A pointer is more than an address: it carries **provenance**, which allocation it was derived from. Only pointers derived from an allocation may access it, which is why turning integers back into pointers (`addr as *const T`) is discouraged and why pointer arithmetic must stay in bounds.

**Miri** is an interpreter for Rust's intermediate representation that checks every operation for undefined behaviour: out-of-bounds pointers, use-after-free, invalid values, aliasing violations, data races, memory leaks. Run it with `cargo +nightly miri run` or `cargo miri test`. Each example below compiles and may even appear to work when run normally; tick **🔬 Miri** to see the UB reported:

```rust miri
fn main() {
    let v = vec![10, 20, 30];
    let p = v.as_ptr();
    let past_end = unsafe { *p.add(3) };      // reads one element past the end: UB
    println!("{past_end}");
}
```

```rust miri
fn main() {
    let p: *const String;
    {
        let s = String::from("temporary");
        p = &s;
    }                                          // s is dropped here
    let len = unsafe { (&*p).len() };          // use after free: UB
    println!("{len}");
}
```

:::quiz single
What does `p.add(3)` do for `p: *const u64`?
- [ ] Adds 3 bytes
- [x] Moves the pointer 3 elements forward, i.e. 24 bytes
- [ ] Reads the third element
- [ ] Panics if out of bounds
> Like C pointer arithmetic, it's measured in elements. It's `unsafe` because going outside the allocation is UB even without dereferencing.
:::

:::quiz multi
Which statements about Miri are true?
- [x] It detects use-after-free and out-of-bounds accesses in executed code
- [x] It detects violations of Rust's aliasing rules
- [x] It runs the program much more slowly than native execution
- [ ] It proves the absence of UB for all possible inputs
> Like sanitizers, Miri checks the paths actually executed, so good test coverage matters.
:::

:::exercise Implement split_at_mut
Implement `fn my_split_at_mut(s: &mut [i32], mid: usize) -> (&mut [i32], &mut [i32])`, the standard library's classic unsafe function. It must panic if `mid > s.len()`; otherwise it builds the two halves with `std::slice::from_raw_parts_mut(ptr, len)` from the slice's base pointer (`s.as_mut_ptr()`). The halves don't overlap, which is what makes returning two `&mut` sound.
```rust starter
fn my_split_at_mut(s: &mut [i32], mid: usize) -> (&mut [i32], &mut [i32]) {
    let len = s.len();
    assert!(mid <= len, "mid out of range");
    let p = s.as_mut_ptr();
    unsafe {
        (std::slice::from_raw_parts_mut(p, mid), std::slice::from_raw_parts_mut(p.add(mid), len - mid - (mid < len) as usize))
    }
}
```
```rust solution
fn my_split_at_mut(s: &mut [i32], mid: usize) -> (&mut [i32], &mut [i32]) {
    let len = s.len();
    assert!(mid <= len, "mid out of range");
    let p = s.as_mut_ptr();
    // SAFETY: mid <= len, so [p, p+mid) and [p+mid, p+len) are in bounds and
    // don't overlap; both borrow from `s`, which outlives them (the elided lifetime).
    unsafe {
        (
            std::slice::from_raw_parts_mut(p, mid),
            std::slice::from_raw_parts_mut(p.add(mid), len - mid),
        )
    }
}
```
```rust tests
fn main() {
    let mut v = [1, 2, 3, 4, 5];
    let (a, b) = my_split_at_mut(&mut v, 2);
    a[0] = 10;
    b[2] = 50;
    check_eq!((a.len(), b.len()), (2, 3));
    check_eq!(v, [10, 2, 3, 4, 50]);
    let mut w = [7, 8];
    let (x, y) = my_split_at_mut(&mut w, 2);
    check_eq!((x.len(), y.len()), (2, 0));
    let mut z = [1];
    check_panics!(my_split_at_mut(&mut z, 2));
    cm::done();
}
```
- **L3** The bounds check is what makes the function safe to call with any `mid`: without it, `len − mid` would underflow and the slices would point outside the array.
- **L4** One raw pointer to the start. Two `&mut` derived from the same `&mut [i32]` would be rejected by the borrow checker; raw pointers aren't tracked.
- **L5–L12** Two slices: `mid` elements from the start, and `len − mid` from `p + mid`. The starter shortened the second half by one, dropping the last element (which is why `b[2] = 50` landed in the wrong place). The returned slices borrow from `s` because of the signature, so the caller can't use `s` while they live — the borrow checker still protects the *callers*.
:::

Ownership can be handed to a raw pointer and taken back, which is how Rust values cross into C code and back (Module 23). Step through who owns the block at each moment:

:::mem Box::into_raw hands ownership to a raw pointer; Box::from_raw takes it back
```rust
fn main() {
    let b = Box::new(42_u64);
    let p: *mut u64 = Box::into_raw(b);
    unsafe { *p += 1; }
    let back = unsafe { Box::from_raw(p) };
    drop(back);
}
```
@ 2 | the Box owns an 8-byte heap block; when b goes out of scope, the block will be freed
stack main
  b : Box<u64> -> #h *
heap
  #h : u64 = 42 *
@ 3 | into_raw consumes the Box without freeing anything: now nothing owns the block, and forgetting p would leak it
stack main
  b : Box<u64> = moved *
  p : *mut u64 -> #h *
heap
  #h : u64 = 42
@ 4 | writing through a raw pointer is unsafe: the compiler can no longer prove the block is alive or unaliased
stack main
  b : Box<u64> = moved
  p : *mut u64 -> #h
heap
  #h : u64 = 43 *
@ 5 | from_raw rebuilds an owning Box from the pointer. It must be called exactly once per into_raw: twice would free twice
stack main
  b : Box<u64> = moved
  p : *mut u64 -> #h
  back : Box<u64> -> #h *
heap
  #h : u64 = 43
@ 6 | dropping the Box frees the block. p still holds the old address: it is dangling, and using it now is undefined behaviour (Miri would report it)
stack main
  b : Box<u64> = moved
  p : *mut u64 -> !#h *
  back : Box<u64> = moved *
heap
  #h (freed) : u64 = ?
:::

## 22.3 Safe abstractions and contracts

Unsafe code is acceptable when it's **encapsulated**: the module containing it maintains invariants that make every possible use of its public API safe. Two tools express the contract:

- **`unsafe fn`**: a function with preconditions the compiler can't check. Its documentation has a `# Safety` section listing them; callers must write `unsafe { … }` and justify it.
- **`// SAFETY:` comments** on every `unsafe` block, explaining why its requirements hold at that point.

```rust
/// Returns the element at `i` without bounds checking.
///
/// # Safety
/// `i` must be less than `v.len()`.
unsafe fn get_fast(v: &[u64], i: usize) -> u64 {
    // SAFETY: guaranteed by the caller (see `# Safety`).
    unsafe { *v.get_unchecked(i) }
}

/// Sums the elements at `indices`, returning None if any index is out of range.
fn sum_at(v: &[u64], indices: &[usize]) -> Option<u64> {
    if indices.iter().any(|&i| i >= v.len()) {
        return None;                                  // validate once…
    }
    // SAFETY: every index was checked to be < v.len() just above.
    Some(indices.iter().map(|&i| unsafe { get_fast(v, i) }).sum())   // …then skip the checks
}

fn main() {
    let v = [10, 20, 30, 40];
    println!("{:?} {:?}", sum_at(&v, &[0, 3, 3]), sum_at(&v, &[1, 9]));
}
```

**Soundness** is the property that matters: an API is *sound* if no safe code can use it to cause UB. A single unsound safe function poisons everything built on top of it. The usual mistakes: forgetting a case in validation (empty input, overflow in `len * size`), trusting a trait implementation the user controls (a malicious `Ord` that isn't a total order must not cause UB in your sort), and panics in the middle of an operation that leave data half-initialised.

Unsafe **traits** encode promises the compiler can't check: implementing `Send` or `Sync` by hand (`unsafe impl Send for MyType {}`) asserts that sharing or sending the type is actually safe — needed for types containing raw pointers.

:::quiz single
What makes a safe function wrapping unsafe code *sound*?
- [ ] It has a SAFETY comment
- [x] No call to it from safe code, with any arguments, can cause undefined behaviour
- [ ] It's marked `#[inline]`
- [ ] It's tested once
> Comments document the reasoning; soundness is a property of all possible uses.
:::

:::quiz multi
Which statements are true?
- [x] Calling an `unsafe fn` requires an `unsafe` block at the call site
- [x] A `# Safety` doc section lists what callers must guarantee
- [x] `unsafe impl Send for T {}` is a promise the compiler can't verify
- [ ] Wrapping unsafe code in a safe function automatically makes it safe
> The wrapper must actually enforce every precondition.
:::

:::exercise Swap through raw pointers
Write `fn swap_raw<T>(a: &mut T, b: &mut T)` using `std::ptr::read` and `std::ptr::write` (not `std::mem::swap`): read both values out, then write each into the other's place. Because `read` makes a bitwise copy without "moving out", the old values must be written back exactly once each, or a type like `String` would be dropped twice.
```rust starter
fn swap_raw<T>(a: &mut T, b: &mut T) {
    unsafe {
        let pa: *mut T = a;
        let pb: *mut T = b;
        std::ptr::write(pa, std::ptr::read(pb));
        std::ptr::write(pb, std::ptr::read(pa));
    }
}
```
```rust solution
fn swap_raw<T>(a: &mut T, b: &mut T) {
    let pa: *mut T = a;
    let pb: *mut T = b;
    // SAFETY: pa and pb come from two distinct &mut, so they're valid, aligned and
    // don't overlap. Each value is read once and written back once, so no value is
    // duplicated or lost (and none is dropped twice).
    unsafe {
        let va = std::ptr::read(pa);
        let vb = std::ptr::read(pb);
        std::ptr::write(pa, vb);
        std::ptr::write(pb, va);
    }
}
```
```rust tests
fn main() {
    let (mut x, mut y) = (1, 2);
    swap_raw(&mut x, &mut y);
    check_eq!((x, y), (2, 1));
    let (mut p, mut q) = ([1u8; 3], [9u8; 3]);
    swap_raw(&mut p, &mut q);
    check_eq!((p, q), ([9; 3], [1; 3]));
    let (mut s, mut t) = (String::from("left"), String::from("right"));
    swap_raw(&mut s, &mut t);
    check_eq!((s.as_str(), t.as_str()), ("right", "left"));
    cm::done();
}
```
- **L2–L3** Two `&mut` parameters can never alias, which is exactly the non-overlap that the reads and writes need.
- **L8–L9** Take bitwise copies of both values first. At this moment each value exists twice (in its slot and in the local), so nothing may drop either copy until they're rebalanced.
- **L10–L11** Write each value into the other slot. `ptr::write` doesn't drop the old contents, which is right: those contents now live in `va`/`vb` and are moved into the other slot. The starter wrote `b` into `a` and then read `a` **again** — getting `b`'s value — so both ended up equal. For integers that's merely wrong; for `String`s it would mean two owners of one buffer and a double free when both are dropped. (The tests only run the starter's bug on integers.)
:::

## 22.4 Raw memory: alloc, Layout, MaybeUninit

Collections are built on a few primitives:

- **`std::alloc::{alloc, dealloc, realloc}`** with a **`Layout`** (size and alignment): raw heap allocation. `Layout::array::<T>(n)` computes the layout of `n` `T`s, failing on overflow.
- **`MaybeUninit<T>`**: memory that may not hold a valid `T` yet. Write it, then `assume_init` once it's initialised. Reading uninitialised memory as a `T` is UB.
- **`ptr::read` / `ptr::write` / `ptr::copy` / `ptr::drop_in_place`**: move values in and out of raw memory without implicit drops.
- **`ManuallyDrop<T>`**: suppresses a value's destructor so you control exactly when (or whether) it runs.

```rust
use std::mem::MaybeUninit;

fn squares<const N: usize>() -> [u64; N] {
    let mut arr: [MaybeUninit<u64>; N] = [const { MaybeUninit::uninit() }; N];
    for (i, slot) in arr.iter_mut().enumerate() {
        slot.write((i * i) as u64);                       // initialise every element
    }
    // SAFETY: all N elements were initialised by the loop above.
    arr.map(|slot| unsafe { slot.assume_init() })
}

fn as_bytes(v: &[u32]) -> &[u8] {
    // SAFETY: u32 has no padding and any bytes are valid u8s; the length in bytes
    // is v.len() * 4, and the new slice borrows from v, so it can't outlive it.
    unsafe { std::slice::from_raw_parts(v.as_ptr().cast::<u8>(), std::mem::size_of_val(v)) }
}

fn main() {
    println!("{:?}", squares::<6>());
    println!("{:?}", as_bytes(&[1, 0x01020304]));
    println!("{:?}", std::array::from_fn::<u64, 6, _>(|i| (i * i) as u64));   // the safe way to do squares()
}
```

In practice, prefer safe alternatives when they exist — `std::array::from_fn`, `Vec::with_capacity` plus `push`, `bytemuck::cast_slice` for byte views — and reserve raw memory for implementing data structures.

:::quiz single
Why is `MaybeUninit` needed instead of just declaring an uninitialised `u64`?
- [ ] Rust zero-initialises all memory anyway
- [x] Rust doesn't allow using uninitialised variables, and treating uninitialised memory as a `u64` is UB; `MaybeUninit` explicitly represents "not yet valid"
- [ ] It's faster
- [ ] It's required for arrays only
> Even for integers, reading uninitialised memory is UB in Rust: the optimiser may assume the value can be anything, including different things on each read.
:::

:::quiz multi
Which statements about raw memory are true?
- [x] `ptr::write` doesn't drop the previous contents of the destination
- [x] `Layout::array::<T>(n)` returns an error if the size overflows
- [x] `ManuallyDrop` prevents a value's destructor from running automatically
- [ ] `dealloc` runs the destructors of the elements in the block
> Freeing memory and dropping values are separate steps; collections call `drop_in_place` on their elements before `dealloc`.
:::

:::exercise A byte view of integers
Write `fn as_bytes(v: &[u32]) -> &[u8]` returning the raw little-endian bytes of the slice **without copying**, using `std::slice::from_raw_parts` on `v.as_ptr().cast::<u8>()`. Get the byte length right: it's the number of elements times the size of a `u32`.
```rust starter
fn as_bytes(v: &[u32]) -> &[u8] {
    unsafe { std::slice::from_raw_parts(v.as_ptr().cast::<u8>(), v.len()) }
}
```
```rust solution
fn as_bytes(v: &[u32]) -> &[u8] {
    let len = v.len() * std::mem::size_of::<u32>();
    // SAFETY: the pointer and length describe exactly the memory of `v`, which is
    // initialised; u8 has alignment 1 and every byte is a valid u8; the result
    // borrows from `v` (elided lifetime), so it can't outlive the data.
    unsafe { std::slice::from_raw_parts(v.as_ptr().cast::<u8>(), len) }
}
```
```rust tests
fn main() {
    let v = [1u32, 0x0A0B0C0D];
    check_eq!(as_bytes(&v), &[1, 0, 0, 0, 0x0D, 0x0C, 0x0B, 0x0A]);
    check_eq!(as_bytes(&[]).len(), 0);
    check!(std::ptr::eq(as_bytes(&v).as_ptr(), v.as_ptr().cast::<u8>()));
    check_eq!(as_bytes(&[u32::MAX; 3]).len(), 12);
    cm::done();
}
```
- **L2** Four bytes per element. The starter used the element count as a byte count, exposing only a quarter of the data. (Getting it wrong in the other direction — too *many* bytes — would be UB.)
- **L6** A cast pointer, the byte length and a lifetime borrowed from `v`. The bytes come out in the machine's byte order; on little-endian machines (almost all), `0x0A0B0C0D` is stored as `0D 0C 0B 0A`. Portable code converts with `to_le_bytes` instead.
:::

## 22.5 The aliasing rules, invalid values and unsafe Send/Sync

The most subtle UB comes from Rust's **aliasing model**: a `&mut T` must be the *only* way to access that `T` while it's in use, and data behind a `&T` must not change (except inside `UnsafeCell`, which is what `Cell`, `RefCell` and `Mutex` are built on). The compiler optimises using these facts, so breaking them through raw pointers is UB even if no "crash" occurs. Miri checks them with its **Stacked Borrows** / **Tree Borrows** models.

```rust miri
fn main() {
    let mut x = 10;
    let p = &mut x as *mut i32;
    let r = &mut x;              // a new &mut: the raw pointer p is invalidated
    unsafe { *p += 1 };          // using p again while r is live: UB under the aliasing model
    *r += 1;
    println!("{x}");
}
```

**Invalid values** are UB the moment they exist, even if never used: a `bool` other than 0 or 1, a `char` outside the Unicode scalar values, an enum with an unknown discriminant, a null reference or `Box`, a `&str` with invalid UTF-8. Convert raw data with checked functions (`char::from_u32`, `str::from_utf8`, `TryFrom`) instead of `transmute`:

```rust miri
fn main() {
    let byte: u8 = 2;
    let b: bool = unsafe { std::mem::transmute(byte) };   // a bool must be 0 or 1: UB
    println!("{}", if b { "true" } else { "false" });
}
```

:::quiz single
Why is `let b: bool = unsafe { transmute(2u8) };` UB even if `b` is never used?
- [ ] It isn't
- [x] Producing a value outside a type's valid range is UB in itself; the compiler may rely on `bool` being 0 or 1 everywhere
- [ ] `transmute` is always UB
- [ ] Because `bool` is 4 bytes
> The optimiser uses those "niche" values for other purposes, e.g. `Option<bool>` stores `None` as 2.
:::

:::quiz multi
Which are undefined behaviour?
- [x] Mutating data through a raw pointer derived from a `&T` (not via `UnsafeCell`)
- [x] Creating a `char` from the value `0xD800`
- [x] Having two `&mut` to the same value in use at the same time
- [ ] Leaking memory with `Box::leak`
> Leaks are safe — wasteful, but defined.
:::

:::exercise Checked conversions instead of transmute
Write `fn decode_flags(bytes: &[u8]) -> Option<Vec<bool>>`, which turns each byte into a `bool` — 0 → `false`, 1 → `true` — and returns `None` if any byte is something else, and `fn decode_chars(codes: &[u32]) -> Option<String>`, which turns each code into a `char` with `char::from_u32` (returning `None` for invalid code points). Never `transmute`: invalid values would be UB.
```rust starter
fn decode_flags(bytes: &[u8]) -> Option<Vec<bool>> {
    Some(bytes.iter().map(|&b| b != 0).collect())
}

fn decode_chars(codes: &[u32]) -> Option<String> {
    Some(codes.iter().filter_map(|&c| char::from_u32(c)).collect())
}
```
```rust solution
fn decode_flags(bytes: &[u8]) -> Option<Vec<bool>> {
    bytes
        .iter()
        .map(|&b| match b {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        })
        .collect()
}

fn decode_chars(codes: &[u32]) -> Option<String> {
    codes.iter().map(|&c| char::from_u32(c)).collect()
}
```
```rust tests
fn main() {
    check_eq!(decode_flags(&[1, 0, 1]), Some(vec![true, false, true]));
    check_eq!(decode_flags(&[1, 2]), None);
    check_eq!(decode_flags(&[]), Some(vec![]));
    check_eq!(decode_chars(&[0x52, 0x75, 0x73, 0x74, 0x1F980]), Some("Rust🦀".to_string()));
    check_eq!(decode_chars(&[0x41, 0xD800]), None);
    check_eq!(decode_chars(&[0x110000]), None);
    cm::done();
}
```
- **L2–L10** Each byte maps to `Option<bool>`; collecting an iterator of `Option`s into `Option<Vec<_>>` stops at the first `None`. The starter treated every non-zero byte as `true`, silently accepting corrupt data — the safe analogue of the UB a `transmute` would cause.
- **L13** `char::from_u32` rejects surrogates and values above U+10FFFF. The starter's `filter_map` **dropped** invalid characters instead of reporting the error.
:::

## 22.6 Unions, and who must keep which promise

A `union` stores one of several types in the same bytes, like a C union. Unlike an enum it has no tag: nobody records which one is there. Writing a field is safe. **Reading is unsafe**, because the bytes may not be valid for the type you ask for.

```rust miri
#[repr(C)]
union Word { int: u32, float: f32, bytes: [u8; 4] }

fn main() {
    let w = Word { float: 1.0 };
    // SAFETY: all four bytes are initialised, and every bit pattern is a valid u32 and [u8; 4].
    unsafe { println!("{:#010x} {:?}", w.int, w.bytes); }
}
```

You'll meet unions mostly at the border with C. Inside Rust, an enum does the same job safely, and `f32::to_bits` does this particular one.

**Validity: some bit patterns are forbidden.** Merely producing such a value is undefined behaviour, even if you never look at it:

| Type | Not allowed |
|---|---|
| `bool` | anything except 0 and 1 |
| `char` | above 0x10FFFF, or 0xD800–0xDFFF |
| `&T`, `Box<T>` | null, misaligned, or dangling |
| enum | a tag without a variant |
| any integer or float | uninitialised memory |

**`unsafe fn` and `unsafe { }` are two halves of a contract.** They look alike and mean opposite things:

- `unsafe fn f()` says: *"I have conditions. You, the caller, must meet them."* Write them under `# Safety` in the documentation.
- `unsafe { f() }` says: *"I've read the conditions, and I meet them."* Write the reason in a `// SAFETY:` comment.

In the 2024 edition, the body of an `unsafe fn` isn't an unsafe block by itself. Each risky step inside needs its own block and its own reason.

:::quiz multi
Which of these need `unsafe`?
- [x] Reading a field of a union
- [ ] Creating a raw pointer
- [x] Dereferencing a raw pointer
- [ ] Leaking memory with `mem::forget`
> Making a pointer is harmless, following it isn't. A leak is a nuisance, but it isn't undefined behaviour.
:::

:::exercise A stack without an allocation
`Small` stores up to 4 values in place, in an array of `MaybeUninit<T>`. Finish `pop` and `Drop`. `pop` must hand the value out exactly once, and `Drop` must drop every value that's still inside, exactly once.
:::hint Hint
`assume_init_read()` copies a value out of its slot. After that, the slot must count as empty.
:::
```rust starter
use std::mem::MaybeUninit;

struct Small<T> { slots: [MaybeUninit<T>; 4], len: usize }

impl<T> Small<T> {
    fn new() -> Self { Small { slots: [const { MaybeUninit::uninit() }; 4], len: 0 } }
    fn push(&mut self, x: T) -> Result<(), T> {
        if self.len == 4 { return Err(x); }
        self.slots[self.len].write(x);
        self.len += 1;
        Ok(())
    }
    fn pop(&mut self) -> Option<T> {
        None
    }
}
```
```rust solution
use std::mem::MaybeUninit;

struct Small<T> { slots: [MaybeUninit<T>; 4], len: usize }

impl<T> Small<T> {
    fn new() -> Self { Small { slots: [const { MaybeUninit::uninit() }; 4], len: 0 } }
    fn push(&mut self, x: T) -> Result<(), T> {
        if self.len == 4 { return Err(x); }
        self.slots[self.len].write(x);
        self.len += 1;
        Ok(())
    }
    fn pop(&mut self) -> Option<T> {
        self.len = self.len.checked_sub(1)?;
        // SAFETY: slots below the old len were written by push; lowering len first means
        // that this one is never read again before the next push.
        Some(unsafe { self.slots[self.len].assume_init_read() })
    }
}

impl<T> Drop for Small<T> {
    fn drop(&mut self) {
        while self.pop().is_some() {}
    }
}
```
```rust tests
use std::rc::Rc;
fn main() {
    let mark = Rc::new(());
    {
        let mut s = Small::new();
        for _ in 0..4 { check!(s.push(mark.clone()).is_ok()); }
        check!(s.push(mark.clone()).is_err());
        check_eq!(Rc::strong_count(&mark), 5);
        drop(s.pop());
        check_eq!(Rc::strong_count(&mark), 4);
    }
    check_eq!(Rc::strong_count(&mark), 1);
    let mut s = Small::new();
    let _ = s.push("a".to_string());
    let _ = s.push("b".to_string());
    check_eq!(s.pop(), Some("b".to_string()));
    check_eq!(s.pop(), Some("a".to_string()));
    check_eq!(s.pop(), None);
    cm::done();
}
```
- **L14** Empty: `checked_sub` gives `None`, and `?` returns it. Otherwise the slot leaves the stack before we read it.
- **L17** Move the value out bit by bit. From here on, the caller owns it.
- **L21–L25** `MaybeUninit` never drops its content by itself, so the struct has to. `pop` already does the hard part.
:::

## This module on one page

- `unsafe` allows five things: raw pointer reads and writes, unsafe calls, mutable statics, unsafe traits, union reads.
- It doesn't switch off the borrow checker or the type checks.
- Every `unsafe` block deserves a `// SAFETY:` comment with the reason.
- Keep unsafe code small, in one module, behind a safe interface.
- Run the tests under Miri.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `unsafe` to get past the borrow checker | change the design; there's nearly always a safe way |
| `mem::zeroed()` for a type with references | `MaybeUninit` |
| "It worked in my test" | undefined behaviour often does, until the next compiler |

## Module project: Vec<T> from raw allocations

**Goal.** Reimplement the core of `Vec<T>` using only raw allocation: `MyVec<T>` with `new`, `with_capacity`, `push` (doubling growth with `realloc`), `pop`, `insert`, `remove`, `get`, `Deref<Target = [T]>` so all slice methods work, an owning `IntoIterator` that yields elements and frees the buffer, and `Drop`. Test it with a type that **counts its drops**, to prove that every element is dropped exactly once — no leaks, no double frees — including after a panic-free series of inserts and removes, and when an iterator is dropped half-way.

:::answer Full solution with line-by-line explanation
```rust
use std::alloc::{self, Layout};
use std::cell::Cell;
use std::ops::{Deref, DerefMut};
use std::ptr::{self, NonNull};

pub struct MyVec<T> {
    ptr: NonNull<T>,
    cap: usize,
    len: usize,
}

impl<T> MyVec<T> {
    pub fn new() -> Self {
        assert!(std::mem::size_of::<T>() != 0, "zero-sized types are not supported");
        MyVec { ptr: NonNull::dangling(), cap: 0, len: 0 }
    }

    pub fn with_capacity(cap: usize) -> Self {
        let mut v = Self::new();
        if cap > 0 {
            v.grow_to(cap);
        }
        v
    }

    fn grow_to(&mut self, new_cap: usize) {
        let new_layout = Layout::array::<T>(new_cap).expect("capacity overflow");
        let new_ptr = if self.cap == 0 {
            // SAFETY: new_layout has a non-zero size (T is not zero-sized, new_cap > 0).
            unsafe { alloc::alloc(new_layout) }
        } else {
            let old_layout = Layout::array::<T>(self.cap).unwrap();
            // SAFETY: ptr was allocated with old_layout by this allocator.
            unsafe { alloc::realloc(self.ptr.as_ptr().cast(), old_layout, new_layout.size()) }
        };
        self.ptr = NonNull::new(new_ptr.cast::<T>()).unwrap_or_else(|| alloc::handle_alloc_error(new_layout));
        self.cap = new_cap;
    }

    pub fn push(&mut self, value: T) {
        if self.len == self.cap {
            self.grow_to(if self.cap == 0 { 4 } else { self.cap * 2 });
        }
        // SAFETY: len < cap, so the slot is inside the allocation and currently uninitialised.
        unsafe { self.ptr.as_ptr().add(self.len).write(value) };
        self.len += 1;
    }

    pub fn pop(&mut self) -> Option<T> {
        if self.len == 0 {
            return None;
        }
        self.len -= 1;
        // SAFETY: the slot at the old last index is initialised; after len -= 1
        // it's no longer considered part of the vector, so it won't be dropped again.
        Some(unsafe { self.ptr.as_ptr().add(self.len).read() })
    }

    pub fn insert(&mut self, index: usize, value: T) {
        assert!(index <= self.len, "insert index out of bounds");
        if self.len == self.cap {
            self.grow_to(if self.cap == 0 { 4 } else { self.cap * 2 });
        }
        // SAFETY: there's room for one more element; elements [index, len) shift right
        // by one (ptr::copy handles the overlap), then the gap is filled.
        unsafe {
            let p = self.ptr.as_ptr().add(index);
            ptr::copy(p, p.add(1), self.len - index);
            p.write(value);
        }
        self.len += 1;
    }

    pub fn remove(&mut self, index: usize) -> T {
        assert!(index < self.len, "remove index out of bounds");
        // SAFETY: index < len; the value is read out, then the tail shifts left over it.
        unsafe {
            self.len -= 1;
            let p = self.ptr.as_ptr().add(index);
            let value = p.read();
            ptr::copy(p.add(1), p, self.len - index);
            value
        }
    }
}

impl<T> Deref for MyVec<T> {
    type Target = [T];
    fn deref(&self) -> &[T] {
        // SAFETY: the first len elements are initialised; ptr is non-null and aligned
        // (dangling-but-aligned when cap == 0, which is valid for an empty slice).
        unsafe { std::slice::from_raw_parts(self.ptr.as_ptr(), self.len) }
    }
}

impl<T> DerefMut for MyVec<T> {
    fn deref_mut(&mut self) -> &mut [T] {
        // SAFETY: as above, and &mut self guarantees exclusive access.
        unsafe { std::slice::from_raw_parts_mut(self.ptr.as_ptr(), self.len) }
    }
}

impl<T> Drop for MyVec<T> {
    fn drop(&mut self) {
        // SAFETY: drop the initialised elements, then free the buffer with its layout.
        unsafe {
            ptr::drop_in_place(std::ptr::slice_from_raw_parts_mut(self.ptr.as_ptr(), self.len));
            if self.cap > 0 {
                alloc::dealloc(self.ptr.as_ptr().cast(), Layout::array::<T>(self.cap).unwrap());
            }
        }
    }
}

pub struct IntoIter<T> {
    buf: NonNull<T>,
    cap: usize,
    start: usize,
    end: usize,
}

impl<T> IntoIterator for MyVec<T> {
    type Item = T;
    type IntoIter = IntoIter<T>;
    fn into_iter(self) -> IntoIter<T> {
        let me = std::mem::ManuallyDrop::new(self);
        IntoIter { buf: me.ptr, cap: me.cap, start: 0, end: me.len }
    }
}

impl<T> Iterator for IntoIter<T> {
    type Item = T;
    fn next(&mut self) -> Option<T> {
        if self.start == self.end {
            return None;
        }
        // SAFETY: elements in [start, end) are initialised and not yet yielded.
        let v = unsafe { self.buf.as_ptr().add(self.start).read() };
        self.start += 1;
        Some(v)
    }
}

impl<T> Drop for IntoIter<T> {
    fn drop(&mut self) {
        for _ in &mut *self {}
        if self.cap > 0 {
            // SAFETY: the buffer was allocated by MyVec with this layout.
            unsafe { alloc::dealloc(self.buf.as_ptr().cast(), Layout::array::<T>(self.cap).unwrap()) };
        }
    }
}

thread_local! { static DROPS: Cell<usize> = const { Cell::new(0) }; }

#[derive(Debug, PartialEq)]
struct Tracked(String);
impl Drop for Tracked {
    fn drop(&mut self) {
        DROPS.with(|d| d.set(d.get() + 1));
    }
}
fn drops() -> usize { DROPS.with(|d| d.get()) }

fn main() {
    let mut v: MyVec<u32> = MyVec::new();
    for i in 0..10 { v.push(i * i); }
    v.insert(0, 999);
    let removed = v.remove(5);
    println!("len {} cap {} removed {removed}: {:?}", v.len(), v.cap, &v[..]);
    v.sort_unstable();
    println!("sorted via Deref: {:?}, max {:?}, contains 81? {}", &v[..], v.iter().max(), v.contains(&81));

    {
        let mut t = MyVec::with_capacity(2);
        for w in ["a", "b", "c", "d", "e"] { t.push(Tracked(w.to_string())); }
        t.insert(2, Tracked("X".into()));
        let r = t.remove(0);
        let p = t.pop();
        println!("removed {:?}, popped {:?}, left {:?}", r.0, p.as_ref().map(|x| &x.0), t.iter().map(|x| x.0.as_str()).collect::<Vec<_>>());
        drop(r);
        drop(p);
        println!("drops so far: {}", drops());
    }
    println!("after the vector is dropped: {} drops for 6 values", drops());

    let mut it = {
        let mut t = MyVec::new();
        for w in ["p", "q", "r", "s"] { t.push(Tracked(w.to_string())); }
        t.into_iter()
    };
    let first = it.next().unwrap();
    println!("iterator yielded {:?}", first.0);
    drop(first);
    drop(it);
    println!("after dropping a half-used iterator: {} drops in total for 10 values", drops());
}
```
- **L6–L10** A pointer that's never null (`NonNull`, so `Option<MyVec<T>>` costs nothing extra), a capacity and a length. Elements `[0, len)` are initialised; `[len, cap)` aren't.
- **L13–L16** An empty vector doesn't allocate: a dangling, well-aligned pointer is fine as long as it's never dereferenced. Zero-sized types would need special handling (they never allocate), so they're rejected here.
- **L26–L38** Growing: allocate the first block, or `realloc` the existing one, which may move it. `Layout::array` refuses capacities whose byte size overflows, and allocation failure calls the standard handler instead of continuing with null.
- **L40–L47** `push` writes into the first uninitialised slot with `write`, which doesn't try to drop the garbage that's there.
- **L49–L57** `pop` shortens the length **first**, then reads the value out: from then on, the slot counts as uninitialised, so the value has exactly one owner — the caller.
- **L59–L72** `insert` shifts the tail right with `ptr::copy` (a `memmove`, correct for overlapping ranges) and writes into the gap. The values are moved, not cloned or dropped.
- **L74–L84** `remove` reads the value out and shifts the tail left over its slot.
- **L87–L101** `Deref`/`DerefMut` expose the initialised part as a slice: every slice method — sorting, searching, iteration, indexing with bounds checks — now works on `MyVec`.
- **L103–L113** `Drop` first drops the elements (`drop_in_place` on the initialised slice), then frees the memory with the same layout it was allocated with. Freeing memory doesn't drop values; both steps are needed.
- **L115–L129** Converting into an iterator must stop `MyVec`'s own `Drop` from running (the iterator now owns the buffer): `ManuallyDrop` does exactly that.
- **L131–L142** The iterator reads elements out one by one.
- **L144–L152** Dropping a partly consumed iterator drops the remaining elements (by exhausting itself) and frees the buffer.
- **L154–L163** A test type that counts how many times any `Tracked` is dropped.
- **L166–L172** Integer operations, and slice methods through `Deref`.
- **L174–L185** Six `Tracked` values pushed, inserted, removed and popped: the counts confirm each is dropped exactly once.
- **L187–L196** Four more values moved into an iterator, one consumed and dropped, the iterator dropped with three still inside: the total reaches exactly 10.

Output:

```text
len 10 cap 16 removed 16: [999, 0, 1, 4, 9, 25, 36, 49, 64, 81]
sorted via Deref: [0, 1, 4, 9, 25, 36, 49, 64, 81, 999], max Some(999), contains 81? true
removed "a", popped Some("e"), left ["b", "X", "c", "d"]
drops so far: 2
after the vector is dropped: 6 drops for 6 values
iterator yielded "p"
after dropping a half-used iterator: 10 drops in total for 10 values
```

The drop counts check ownership, but not every rule of unsafe code. Run the program under Miri (tick 🔬 Miri, or `cargo +nightly miri run` locally) to have every pointer operation checked for undefined behaviour and the program checked for leaks.
:::

## Twenty books, one chapter

:::merge
all: Unsafe code is a promise. Make it small, write down why it holds, and give everybody else a safe function.
trpl | needs one section: five powers, each with one example.
progrust | gives the contracts of unsafe functions and builds a gap buffer, the structure inside many text editors.
rustaceans | is the deepest: validity, panics in the wrong place, casting, drop check, and how to live with it all (section 22.6 here).
inaction | uses raw pointers early, to look around in its own memory.
atomics | uses unsafe on every second page, always with a reason, and is a good place to see the habit.
lists | rewrites the same queue with raw pointers, and explains the aliasing rules when Miri complains.
nomicon | The official guide to unsafe Rust, free *(the whole book)*
effective | Avoid writing unsafe code *(Item 16)*
differ: The older books write unsafe operations directly inside an `unsafe fn`. The 2024 edition wants a separate block for each of them, and warns otherwise.
:::
