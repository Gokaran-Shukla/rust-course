---
title: FFI and Interoperability
part: Part IV · Systems and Expert
focus: ★★★ Expert
time: 10 h
summary: Talking to code written in other languages. The C ABI, extern blocks (unsafe extern and safe items in edition 2024) and calling C functions including callbacks; data across the boundary - repr(C) types, C strings with CString and CStr, and who frees what; exposing Rust to C with #[unsafe(no_mangle)] extern "C" functions, opaque handles via Box::into_raw, error codes and out-parameters, and panics at the boundary; and the wider ecosystem - bindgen, cbindgen, cxx, PyO3 for Python and wasm-bindgen for WebAssembly. Project: a C-compatible statistics library, called through its C API and combined with the C library's qsort.
tag: Talk to C, and through C to everybody else.
first: 1,2,3
---

Rust rarely lives alone. Operating systems, databases, graphics drivers, numerical libraries and decades of existing code expose **C interfaces**, and almost every language — Python, Ruby, Java, Go, Swift — can call C. The **foreign function interface (FFI)** lets Rust call C and be called as if it were C. Everything crossing the boundary is unchecked by the compiler, so FFI code is `unsafe` by nature; the craft is to keep it thin and wrap it in safe Rust.

:::start
plain: Two people without a common mother tongue often talk in simple English. For programming languages, that common tongue is C. It has no polite forms: no ownership, no lengths, no errors. You have to agree on those separately.
can: call a C function from Rust
can: offer Rust functions to C and Python
can: decide who frees what
words: foreign function interface, ABI, linker, null-terminated string, opaque pointer, callback, unwinding
:::

## 23.1 Calling C

The **C ABI** (application binary interface) fixes how arguments are passed, how values are returned and how structs are laid out. Rust functions use their own, unspecified ABI by default; `extern "C"` selects the C one. Declare foreign functions in an `unsafe extern "C"` block (required in edition 2024): the compiler can't check that the declarations match the real C signatures, and a mismatch is undefined behaviour.

```rust
use std::ffi::{c_char, c_int, c_void, CString};

unsafe extern "C" {
    safe fn abs(x: c_int) -> c_int;                     // `safe`: callable without an unsafe block
    fn strlen(s: *const c_char) -> usize;               // unsafe to call: needs a valid C string
    fn qsort(base: *mut c_void, n: usize, size: usize,
             compar: extern "C" fn(*const c_void, *const c_void) -> c_int);
}

extern "C" fn by_value(a: *const c_void, b: *const c_void) -> c_int {   // a Rust callback for C
    // SAFETY: qsort passes pointers to two elements of the i32 array we gave it.
    let (a, b) = unsafe { (*a.cast::<i32>(), *b.cast::<i32>()) };
    a.cmp(&b) as c_int
}

fn main() {
    println!("abs(-7) = {}", abs(-7));
    let s = CString::new("hello, C").unwrap();
    // SAFETY: s is a valid NUL-terminated string that outlives the call.
    println!("strlen = {}", unsafe { strlen(s.as_ptr()) });
    let mut v = [42, -3, 17, 0, 8];
    // SAFETY: base/len/size describe `v` exactly, and the comparator matches the element type.
    unsafe { qsort(v.as_mut_ptr().cast(), v.len(), std::mem::size_of::<i32>(), by_value) };
    println!("sorted by C's qsort: {v:?}");
}
```

Use the C-compatible type aliases in `std::ffi` (`c_int`, `c_long`, `c_char`, `c_double`, `c_void`): C's `int` and `long` have platform-dependent sizes. The `libc` crate declares the whole C standard library and POSIX for you; **bindgen** generates declarations automatically from C header files.

:::quiz single
Why are `extern` blocks `unsafe` in edition 2024?
- [ ] C code always contains bugs
- [x] The compiler can't verify that the declared signatures match the real foreign functions, and a mismatch is undefined behaviour
- [ ] Extern functions run on another thread
- [ ] For performance
> Writing `unsafe extern` makes the programmer's responsibility for the declarations explicit; individual items can then be marked `safe` or left unsafe to call.
:::

:::quiz multi
Which statements about Rust FFI are true?
- [x] `extern "C" fn` gives a Rust function the C calling convention, so C can call it
- [x] `c_int` may differ in size between platforms
- [x] A Rust function can be passed to C as a callback
- [ ] Rust structs have the C layout by default
> You need `#[repr(C)]` for a struct whose layout C relies on.
:::

:::exercise Length of a C string
Write `fn c_len(s: &str) -> Option<usize>` that converts `s` into a C string with `CString::new` (which fails if `s` contains an interior NUL byte, because C would stop reading there) and returns the length C's `strlen` reports for it. Return `None` for strings with interior NULs. The tests declare `strlen` in an `unsafe extern "C"` block.
```rust starter
use std::ffi::CString;

fn c_len(s: &str) -> Option<usize> {
    let c = CString::new(s.replace('\0', "")).ok()?;
    Some(unsafe { strlen(c.as_ptr()) })
}
```
```rust solution
use std::ffi::CString;

fn c_len(s: &str) -> Option<usize> {
    let c = CString::new(s).ok()?;
    // SAFETY: c is a valid NUL-terminated string, alive for the whole call.
    Some(unsafe { strlen(c.as_ptr()) })
}
```
```rust tests
unsafe extern "C" { fn strlen(s: *const std::ffi::c_char) -> usize; }

fn main() {
    check_eq!(c_len("hello"), Some(5));
    check_eq!(c_len(""), Some(0));
    check_eq!(c_len("héllo"), Some(6));
    check_eq!(c_len("bad\0string"), None);
    cm::done();
}
```
- **L4** `CString::new` copies the bytes and appends a terminating NUL; it returns an error if the input contains a NUL, which would make C see a shorter string than Rust. The starter silently deleted the NUL, turning malformed input into a different string instead of reporting it.
- **L6** `strlen` counts **bytes** up to the NUL: `"héllo"` is 6 bytes. `c` lives until the end of the statement, so the pointer stays valid during the call. (`strlen(CString::new(s)?.as_ptr())` in one expression is fine too, because temporaries live until the end of the statement.)
:::

## 23.2 Data across the boundary

**Structs** shared with C must be `#[repr(C)]`, and contain only C-compatible types: integers, floats, raw pointers, other `#[repr(C)]` structs, and `Option<&T>` / `Option<extern "C" fn>` (the null-pointer optimisation is guaranteed for these). Never pass `String`, `Vec`, `&str` or trait objects to C directly: their layouts aren't part of any C ABI.

**Strings** need conversion in both directions:

| Rust type | Meaning | Use |
|---|---|---|
| `CString` | owned, NUL-terminated, no interior NUL | building a string to pass **to** C |
| `&CStr` | borrowed C string | reading a string **from** C (`CStr::from_ptr`) or a literal `c"text"` |
| `*const c_char` | the raw pointer C functions take | `cstring.as_ptr()` |

**Ownership must be agreed explicitly.** Memory must be freed by the same allocator that allocated it: something `malloc`ed in C is freed with C's `free`; something Rust allocated (a `Box`, a `CString`) is handed back to Rust to free (`Box::from_raw`, `CString::from_raw`). Libraries therefore provide paired functions: `thing_new` / `thing_free`.

```rust
use std::ffi::{c_char, CStr, CString};

#[repr(C)]
#[derive(Debug, Clone, Copy)]
struct Point { x: f64, y: f64 }

extern "C" fn centroid(points: *const Point, n: usize) -> Point {       // a C-callable function
    if points.is_null() || n == 0 { return Point { x: 0.0, y: 0.0 }; }
    // SAFETY: the caller promises `points` points to `n` valid Points.
    let pts = unsafe { std::slice::from_raw_parts(points, n) };
    let (sx, sy) = pts.iter().fold((0.0, 0.0), |(a, b), p| (a + p.x, b + p.y));
    Point { x: sx / n as f64, y: sy / n as f64 }
}

extern "C" fn greeting(name: *const c_char) -> *mut c_char {            // returns a string C must give back
    let name = if name.is_null() { "stranger".into() } else { unsafe { CStr::from_ptr(name) }.to_string_lossy() };
    CString::new(format!("hello, {name}")).unwrap().into_raw()          // ownership passes to the caller…
}

extern "C" fn greeting_free(s: *mut c_char) {
    if !s.is_null() {
        // SAFETY: s came from greeting() (CString::into_raw) and is freed only once.
        drop(unsafe { CString::from_raw(s) });                          // …and comes back here to be freed
    }
}

fn main() {
    let pts = [Point { x: 0.0, y: 0.0 }, Point { x: 4.0, y: 0.0 }, Point { x: 2.0, y: 3.0 }];
    println!("{:?}", centroid(pts.as_ptr(), pts.len()));
    let raw = greeting(c"Ferris".as_ptr());
    println!("{}", unsafe { CStr::from_ptr(raw) }.to_str().unwrap());
    greeting_free(raw);
}
```

:::quiz single
A C library returns a `char*` allocated with `malloc`. How should Rust free it?
- [ ] Let it drop automatically
- [ ] `CString::from_raw(p)`
- [x] Call the library's free function (or C's `free`), since it came from C's allocator
- [ ] It never needs freeing
> `CString::from_raw` may only be used on pointers that came from `CString::into_raw`.
:::

:::quiz multi
Which types are safe to put in a `#[repr(C)]` struct shared with C?
- [x] `i32`, `f64`
- [x] `*const c_char`
- [x] `Option<extern "C" fn(i32) -> i32>`
- [ ] `String`
> `Option` of a function pointer is guaranteed to be a nullable function pointer.
:::

:::exercise Sort descending through C's qsort
Write the comparator `extern "C" fn desc(a: *const c_void, b: *const c_void) -> c_int` that makes C's `qsort` sort `f64` values in **descending** order (returning a negative number if `a` should come first), and `fn sort_desc(v: &mut [f64])` that calls `qsort` with it. Compare floats with `total_cmp` so NaN can't break the sort. The tests declare `qsort`.
```rust starter
use std::ffi::{c_int, c_void};

extern "C" fn desc(a: *const c_void, b: *const c_void) -> c_int {
    let (a, b) = unsafe { (*a.cast::<f64>(), *b.cast::<f64>()) };
    a.total_cmp(&b) as c_int
}

fn sort_desc(v: &mut [f64]) {
    unsafe { qsort(v.as_mut_ptr().cast(), v.len(), std::mem::size_of::<f64>(), desc) };
}
```
```rust solution
use std::ffi::{c_int, c_void};

extern "C" fn desc(a: *const c_void, b: *const c_void) -> c_int {
    // SAFETY: qsort calls this with pointers to elements of the f64 slice passed to sort_desc.
    let (a, b) = unsafe { (*a.cast::<f64>(), *b.cast::<f64>()) };
    b.total_cmp(&a) as c_int
}

fn sort_desc(v: &mut [f64]) {
    // SAFETY: base, count and element size describe `v`, and `desc` expects f64 elements.
    unsafe { qsort(v.as_mut_ptr().cast(), v.len(), std::mem::size_of::<f64>(), desc) };
}
```
```rust tests
unsafe extern "C" {
    fn qsort(base: *mut c_void, n: usize, size: usize, cmp: extern "C" fn(*const c_void, *const c_void) -> c_int);
}

fn main() {
    let mut v = [2.5, -1.0, 9.0, 3.25, 0.0];
    sort_desc(&mut v);
    check_eq!(v, [9.0, 3.25, 2.5, 0.0, -1.0]);
    let mut e: [f64; 0] = [];
    sort_desc(&mut e);
    check_eq!(e.len(), 0);
    let mut big: Vec<f64> = (0..200).map(|i| ((i * 37) % 101) as f64).collect();
    sort_desc(&mut big);
    check!(big.windows(2).all(|w| w[0] >= w[1]));
    cm::done();
}
```
- **L3** A Rust function with the C calling convention, so its address can be handed to C.
- **L4–L6** Reinterpret the opaque pointers as `f64` and compare in **reverse** (`b` against `a`) for descending order. `Ordering` is `-1`, `0` or `1` as an integer, which is exactly what `qsort` expects. The starter compared `a` with `b`, sorting ascending.
- **L9–L12** `qsort` sees only raw memory: the element size and the comparator must match the element type. A comparator that panics would try to unwind into C code; since Rust 1.81, a panic escaping an `extern "C"` function aborts the process instead.
:::

## 23.3 Exposing Rust to C

To let C (or anything that speaks C) call Rust:

1. Write `pub extern "C" fn` functions with C-compatible signatures.
2. Mark them `#[unsafe(no_mangle)]` (edition 2024 syntax) so their symbol names stay exactly as written.
3. Build a C-compatible library: `crate-type = ["cdylib"]` (a `.so`/`.dll`/`.dylib`) or `["staticlib"]` (a `.a`/`.lib`) in `Cargo.toml`.
4. Generate a header with **cbindgen**.

```rust norun
// lib.rs of a crate with crate-type = ["cdylib"]
#[unsafe(no_mangle)]
pub extern "C" fn checksum(data: *const u8, len: usize) -> u32 {
    if data.is_null() { return 0; }
    let bytes = unsafe { std::slice::from_raw_parts(data, len) };
    bytes.iter().fold(0u32, |h, &b| h.rotate_left(5) ^ b as u32)
}
```

```c
/* generated by cbindgen */
#include <stdint.h>
#include <stddef.h>
uint32_t checksum(const uint8_t *data, size_t len);
```

**Opaque handles.** For anything more complex than numbers, give C a pointer it can't look inside: `Box::into_raw(Box::new(state))` hands ownership to C as a `*mut State`; every API call converts it back to a reference; the `_free` function reclaims it with `Box::from_raw`. C sees only `typedef struct State State;`.

**Errors** become return codes, with results written through out-parameters; **panics** must not cross the boundary: wrap bodies in `std::panic::catch_unwind` and convert a panic into an error code (or accept that, since Rust 1.81, an escaping panic aborts the process).

:::quiz single
What does `#[unsafe(no_mangle)]` do?
- [ ] Disables the borrow checker for the function
- [x] Keeps the function's symbol name exactly as written, so C code can link to it
- [ ] Makes the function safe to call from C
- [ ] Inlines the function
> Rust normally mangles names to encode crate and module paths; C needs a plain symbol.
:::

:::quiz multi
Which practices make a Rust library pleasant and safe to use from C?
- [x] Opaque handles created with `Box::into_raw` and released by a matching `_free` function
- [x] Returning error codes and writing results through out-parameters
- [x] Checking every incoming pointer for null
- [ ] Letting panics unwind into the C caller
> Unwinding through C frames is undefined behaviour with `extern "C"`; use `extern "C-unwind"` only when both sides support it.
:::

:::exercise An opaque counter handle
Implement a C-style API around `struct Counter { total: u64, count: u64 }`: `extern "C" fn counter_new() -> *mut Counter` (boxed, ownership to the caller), `extern "C" fn counter_add(c: *mut Counter, v: u64)` (ignore a null handle), `extern "C" fn counter_mean(c: *const Counter) -> f64` (0.0 for null or no values), and `extern "C" fn counter_free(c: *mut Counter)` (null is allowed and does nothing).
```rust starter
struct Counter { total: u64, count: u64 }

extern "C" fn counter_new() -> *mut Counter {
    Box::into_raw(Box::new(Counter { total: 0, count: 0 }))
}
extern "C" fn counter_add(c: *mut Counter, v: u64) {
    if let Some(c) = unsafe { c.as_mut() } { c.total += v; }
}
extern "C" fn counter_mean(c: *const Counter) -> f64 {
    match unsafe { c.as_ref() } {
        Some(c) if c.count > 0 => c.total as f64 / c.count as f64,
        _ => 0.0,
    }
}
extern "C" fn counter_free(c: *mut Counter) {
    if !c.is_null() { drop(unsafe { Box::from_raw(c) }); }
}
```
```rust solution
struct Counter { total: u64, count: u64 }

extern "C" fn counter_new() -> *mut Counter {
    Box::into_raw(Box::new(Counter { total: 0, count: 0 }))
}

extern "C" fn counter_add(c: *mut Counter, v: u64) {
    // SAFETY: a non-null handle came from counter_new and hasn't been freed (API contract).
    if let Some(c) = unsafe { c.as_mut() } {
        c.total += v;
        c.count += 1;
    }
}

extern "C" fn counter_mean(c: *const Counter) -> f64 {
    // SAFETY: as above.
    match unsafe { c.as_ref() } {
        Some(c) if c.count > 0 => c.total as f64 / c.count as f64,
        _ => 0.0,
    }
}

extern "C" fn counter_free(c: *mut Counter) {
    if !c.is_null() {
        // SAFETY: the handle came from Box::into_raw in counter_new and is freed once.
        drop(unsafe { Box::from_raw(c) });
    }
}
```
```rust tests
fn main() {
    let h = counter_new();
    check_eq!(counter_mean(h), 0.0);
    for v in [10, 20, 60] { counter_add(h, v); }
    check_eq!(counter_mean(h), 30.0);
    counter_add(std::ptr::null_mut(), 5);
    check_eq!(counter_mean(std::ptr::null()), 0.0);
    counter_free(h);
    counter_free(std::ptr::null_mut());
    check!(true);
    cm::done();
}
```
- **L3–L5** `Box::into_raw` allocates the state and gives up ownership: Rust won't free it until it's converted back.
- **L7–L13** `as_mut()` turns the raw pointer into `Option<&mut Counter>`, `None` for null, so null handles are ignored instead of crashing. The starter forgot to count the value, so the mean divided by a count of 0 and returned 0.
- **L15–L21** A read-only view of the state, with the same null handling.
- **L23–L28** `Box::from_raw` reclaims ownership, and dropping the box frees it. Calling `counter_free` twice on the same handle would be a double free; that's the C caller's responsibility, documented in the header.
:::

:::exercise Callbacks with a context pointer
C libraries that take callbacks usually pass a `void *` "user data" pointer back to each call, since C has no closures. The tests define such a function, `extern "C" fn visit(data: *const i32, n: usize, cb: extern "C" fn(*mut c_void, i32), ctx: *mut c_void)`, which calls `cb(ctx, x)` for every element. Write `fn collect_evens(data: &[i32]) -> Vec<i32>` that uses `visit` to collect the even elements into a `Vec`: pass a pointer to the `Vec` as `ctx`, and write a **trampoline** `extern "C" fn` that casts `ctx` back to `&mut Vec<i32>` and pushes.
```rust starter
use std::ffi::c_void;

extern "C" fn push_even(_ctx: *mut c_void, x: i32) {
    let _ = x % 2 == 0;
}

fn collect_evens(data: &[i32]) -> Vec<i32> {
    let mut out: Vec<i32> = Vec::new();
    visit(data.as_ptr(), data.len(), push_even, std::ptr::null_mut());
    out
}
```
```rust solution
use std::ffi::c_void;

extern "C" fn push_even(ctx: *mut c_void, x: i32) {
    // SAFETY: ctx is the &mut Vec<i32> passed by collect_evens, alive for the whole visit call.
    let out = unsafe { &mut *ctx.cast::<Vec<i32>>() };
    if x % 2 == 0 {
        out.push(x);
    }
}

fn collect_evens(data: &[i32]) -> Vec<i32> {
    let mut out: Vec<i32> = Vec::new();
    let ctx = (&mut out as *mut Vec<i32>).cast::<c_void>();
    visit(data.as_ptr(), data.len(), push_even, ctx);
    out
}
```
```rust tests
extern "C" fn visit(data: *const i32, n: usize, cb: extern "C" fn(*mut c_void, i32), ctx: *mut c_void) {
    for i in 0..n {
        cb(ctx, unsafe { *data.add(i) });
    }
}

fn main() {
    check_eq!(collect_evens(&[1, 2, 3, 4, 5, 6]), vec![2, 4, 6]);
    check_eq!(collect_evens(&[7, 9]), Vec::<i32>::new());
    check_eq!(collect_evens(&[]), Vec::<i32>::new());
    check_eq!(collect_evens(&[-2, 0, 11, 8]), vec![-2, 0, 8]);
    cm::done();
}
```
- **L3** The trampoline has a C-compatible signature, so its address can be passed to C. It's the bridge from C's world (an opaque pointer) back into Rust's.
- **L4–L5** Cast the opaque pointer back to the type it really points to. This is only sound because we control both ends: `collect_evens` passes exactly a `*mut Vec<i32>`, and the `Vec` outlives the `visit` call.
- **L6–L8** Ordinary Rust from here on. A panic here would try to unwind through C frames; since Rust 1.81 that aborts the process instead, so keep trampolines panic-free.
- **L11–L16** Create the context pointer from a mutable borrow of the local `Vec`, pass it with the trampoline, and return the filled `Vec`. The starter passed a null context and never pushed anything. The same pattern carries a closure through C: make the context a pointer to the closure, and make the trampoline generic over the closure type.
:::

## 23.4 Rust in other ecosystems

| Interop target | Tool | What it does |
|---|---|---|
| C headers → Rust | **bindgen** | generates `extern` declarations and `#[repr(C)]` types from `.h` files |
| Rust → C headers | **cbindgen** | generates a C header for your `extern "C"` API |
| C++ | **cxx** | a safe, checked bridge between Rust and C++ types (`String`, `Vec`, `unique_ptr`…) |
| Python | **PyO3** + **maturin** | write Python modules in Rust; build and publish wheels |
| JavaScript / browsers | **wasm-bindgen**, **wasm-pack** | compile to WebAssembly and generate JS bindings |
| Node.js | **napi-rs** | native Node modules |
| Java / Android | **jni** crate | Java Native Interface bindings |
| Swift / Kotlin | **UniFFI** | generate bindings for several languages from one interface definition |

A Python extension in Rust — often used to speed up the hot loop of a scientific code by 10–100×:

```rust norun
use pyo3::prelude::*;

/// Sum of squares, callable from Python as fastmath.sum_squares([1.0, 2.0])
#[pyfunction]
fn sum_squares(values: Vec<f64>) -> f64 {
    values.iter().map(|x| x * x).sum()
}

#[pymodule]
fn fastmath(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(sum_squares, m)?)?;
    Ok(())
}
```

```bash
$ maturin develop --release     # build and install into the current Python environment
$ python -c "import fastmath; print(fastmath.sum_squares([1.0, 2.0, 3.0]))"
14.0
```

:::quiz single
Which tool generates Rust declarations from an existing C header?
- [x] bindgen
- [ ] cbindgen
- [ ] maturin
- [ ] wasm-pack
> cbindgen goes the other way: from Rust to a C header.
:::

:::quiz multi
Which statements are true?
- [x] PyO3 lets you write Python extension modules in Rust
- [x] wasm-bindgen connects Rust compiled to WebAssembly with JavaScript
- [x] cxx provides a checked bridge for C++ types like `std::string`
- [ ] FFI calls are always slower than ordinary Rust calls
> A call through the C ABI costs about the same as any function call; the cost is in conversions such as building strings.
:::

:::exercise Error codes and out-parameters
Write `extern "C" fn parse_i64(s: *const c_char, out: *mut i64) -> c_int` in the usual C style: it returns `0` and writes the value to `*out` on success; returns `-1` if `s` or `out` is null; `-2` if the text isn't valid UTF-8; and `-3` if it isn't a valid integer (after trimming whitespace). On failure, `*out` must not be touched.
```rust starter
use std::ffi::{c_char, c_int, CStr};

extern "C" fn parse_i64(s: *const c_char, out: *mut i64) -> c_int {
    if s.is_null() || out.is_null() { return -1; }
    let text = unsafe { CStr::from_ptr(s) }.to_string_lossy();
    let v = text.trim().parse::<i64>().unwrap_or(0);
    unsafe { *out = v };
    0
}
```
```rust solution
use std::ffi::{c_char, c_int, CStr};

extern "C" fn parse_i64(s: *const c_char, out: *mut i64) -> c_int {
    if s.is_null() || out.is_null() {
        return -1;
    }
    // SAFETY: the caller passes a valid NUL-terminated string (API contract).
    let Ok(text) = unsafe { CStr::from_ptr(s) }.to_str() else {
        return -2;
    };
    let Ok(v) = text.trim().parse::<i64>() else {
        return -3;
    };
    // SAFETY: out is non-null and, by contract, points to writable memory for an i64.
    unsafe { out.write(v) };
    0
}
```
```rust tests
fn main() {
    let mut out: i64 = 99;
    check_eq!(parse_i64(c" -42 ".as_ptr(), &mut out), 0);
    check_eq!(out, -42);
    out = 99;
    check_eq!(parse_i64(c"12x".as_ptr(), &mut out), -3);
    check_eq!(out, 99);
    check_eq!(parse_i64(std::ptr::null(), &mut out), -1);
    check_eq!(parse_i64(c"1".as_ptr(), std::ptr::null_mut()), -1);
    let bad = [0x31u8, 0xFF, 0];
    check_eq!(parse_i64(bad.as_ptr().cast(), &mut out), -2);
    check_eq!(out, 99);
    cm::done();
}
```
- **L4–L6** Null checks first: C callers can pass anything.
- **L8–L10** `to_str` validates UTF-8 without copying; invalid text is an error, not silently repaired. The starter used `to_string_lossy`, so invalid bytes were accepted.
- **L11–L13** A parse failure returns its own code **without writing** the output. The starter wrote 0 and reported success — the worst possible behaviour for an error path, since the caller can't tell 0 from a failure.
- **L15** Write the result only on success.
:::

## 23.5 Wrapping a C library: raw layer, safe layer

Serious bindings have two layers, often two crates. The first, by custom named `something-sys`, contains only declarations. The second offers a normal Rust interface and holds every safety argument.

**Layer 1 is usually generated.** The tool **bindgen** reads a C header and writes the `extern` block for you, which avoids typing mistakes that no compiler would notice. (In the other direction, **cbindgen** writes a C header for your Rust code.) A `build.rs` runs it and tells the linker what to link:

```rust norun
// build.rs
fn main() {
    println!("cargo::rustc-link-lib=z");                  // link with libz
    println!("cargo::rerun-if-changed=wrapper.h");
    // bindgen::Builder::default().header("wrapper.h").generate()? … writes bindings.rs
}
```

**Layer 2 answers five questions for each function:**

| Question | A safe answer in Rust |
|---|---|
| Who frees the result? | a struct with `Drop` |
| Can a pointer be null? | `Option`, or an error |
| How long must the arguments live? | a lifetime in the wrapper |
| How is failure reported? | `Result`, built from the return code and `errno` |
| May several threads call it? | implement `Send`/`Sync` only if the C documentation says so |

Here is a complete example with the C library that every program already has. `strtol` reports the end of the number through an out-parameter and an overflow through `errno`:

```rust
use std::ffi::{CString, c_char, c_int, c_long};
use std::io;

unsafe extern "C" {
    fn strtol(s: *const c_char, end: *mut *mut c_char, base: c_int) -> c_long;
}

#[derive(Debug, PartialEq)]
enum ParseError { Nul, NoDigits, TooBig }

/// Reads a number at the start of `text`; returns it and the number of bytes used.
fn parse_long(text: &str, base: i32) -> Result<(i64, usize), ParseError> {
    assert!(base == 0 || (2..=36).contains(&base), "unsupported base");
    let c = CString::new(text).map_err(|_| ParseError::Nul)?;
    let mut end = std::ptr::null_mut();
    // SAFETY: `c` is null-terminated and outlives the call; `end` is a valid place to write to.
    let value = unsafe { strtol(c.as_ptr(), &mut end, base) };
    let failed = io::Error::last_os_error().raw_os_error() == Some(34);      // ERANGE on Linux
    // SAFETY: strtol sets `end` to a position inside the same string.
    let used = unsafe { end.offset_from(c.as_ptr()) } as usize;
    if used == 0 { return Err(ParseError::NoDigits); }
    if failed && (value == c_long::MAX || value == c_long::MIN) { return Err(ParseError::TooBig); }
    Ok((value, used))
}

fn main() {
    println!("{:?}", parse_long("42 apples", 10));
    println!("{:?}", parse_long("ff", 16));
    println!("{:?}", parse_long("apples", 10));
    println!("{:?}", parse_long("99999999999999999999999", 10));
}
```

Nothing in the signature of `parse_long` shows that C is involved. That's the goal.

:::quiz single
A C function returns `char *` with the note "the caller must free it with `lib_free`". What should the wrapper return?
- [ ] `CString::from_raw(ptr)`
- [ ] `&'static CStr`
- [x] A `String` copied from it (after calling `lib_free`), or a struct whose `Drop` calls `lib_free`
- [ ] The raw pointer, with a comment
> `CString::from_raw` would free it with Rust's allocator, which didn't allocate it. Memory goes back to where it came from.
:::

:::exercise Close it exactly once
The "C library" below hands out handles that must be closed exactly once. Write the safe layer: `Handle::open` returns `None` for a negative result, `read` calls `c_read`, and dropping a `Handle` closes it. The starter never closes anything.
```rust starter
mod clib {                                 // pretend this is C
    use std::cell::RefCell;
    thread_local! { pub static LOG: RefCell<Vec<String>> = const { RefCell::new(Vec::new()) }; }
    pub unsafe extern "C" fn c_open(id: i32) -> i32 {
        LOG.with(|l| l.borrow_mut().push(format!("open {id}")));
        if id > 9 { -1 } else { id }
    }
    pub unsafe extern "C" fn c_read(h: i32) -> i32 { h * 100 }
    pub unsafe extern "C" fn c_close(h: i32) { LOG.with(|l| l.borrow_mut().push(format!("close {h}"))); }
}

struct Handle(i32);

impl Handle {
    fn open(id: i32) -> Option<Handle> { Some(Handle(unsafe { clib::c_open(id) })) }
    fn read(&self) -> i32 { unsafe { clib::c_read(self.0) } }
}
```
```rust solution
mod clib {                                 // pretend this is C
    use std::cell::RefCell;
    thread_local! { pub static LOG: RefCell<Vec<String>> = const { RefCell::new(Vec::new()) }; }
    pub unsafe extern "C" fn c_open(id: i32) -> i32 {
        LOG.with(|l| l.borrow_mut().push(format!("open {id}")));
        if id > 9 { -1 } else { id }
    }
    pub unsafe extern "C" fn c_read(h: i32) -> i32 { h * 100 }
    pub unsafe extern "C" fn c_close(h: i32) { LOG.with(|l| l.borrow_mut().push(format!("close {h}"))); }
}

struct Handle(i32);

impl Handle {
    fn open(id: i32) -> Option<Handle> {
        // SAFETY: c_open accepts any number.
        let h = unsafe { clib::c_open(id) };
        (h >= 0).then(|| Handle(h))
    }
    fn read(&self) -> i32 {
        // SAFETY: self.0 came from a successful open and is still open.
        unsafe { clib::c_read(self.0) }
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: this is the only close: Handle isn't Clone, and drop runs once.
        unsafe { clib::c_close(self.0) }
    }
}
```
```rust tests
fn log() -> Vec<String> { clib::LOG.with(|l| std::mem::take(&mut *l.borrow_mut())) }
fn main() {
    {
        let a = Handle::open(3).unwrap();
        let b = Handle::open(4).unwrap();
        check_eq!(a.read() + b.read(), 700);
    }
    check_eq!(log(), vec!["open 3", "open 4", "close 4", "close 3"]);
    let bad = Handle::open(10).is_none();
    check!(bad);
    check_eq!(log(), vec!["open 10"]);
    cm::done();
}
```
- **L18** Translate C's "negative means failure" into an `Option`. The closure matters: `then_some(Handle(h))` would build a `Handle(-1)` first and drop it again, which closes a handle that was never opened.
- **L26–L31** The type owns the handle, so `Drop` is the one place that closes it.
:::

## This module on one page

- `extern "C"` fixes the calling convention, `#[repr(C)]` the layout.
- Strings need `CString` (to C) and `CStr` (from C).
- Memory is freed by the side that allocated it.
- A panic must not cross into C: catch it, or let it abort.
- Two layers: raw declarations below, a safe interface above.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `CString::new(s).unwrap().as_ptr()` kept in a variable | bind the `CString` first, or it's freed at once |
| `usize` for a C `int` | the types in `std::ffi`: `c_int`, `c_long`, … |
| Writing the declarations by hand | bindgen |

## Module project: a C-compatible statistics library

**Goal.** Write a small library with a C API — the kind you'd compile as a `cdylib` and call from C, Python or anything else — and then play the role of the C client from Rust, calling it only through its `extern "C"` functions and raw pointers. The library keeps an opaque `Stats` handle, accepts batches of values through pointer-and-length pairs, reports mean, variance and percentiles via out-parameters and error codes, sorts with the C library's `qsort`, and catches panics at the boundary. The C header it would export is shown at the end.

:::answer Full solution with line-by-line explanation
```rust
use std::ffi::{c_char, c_int, c_void, CStr};
use std::panic::{catch_unwind, AssertUnwindSafe};

unsafe extern "C" {
    fn qsort(base: *mut c_void, n: usize, size: usize, cmp: extern "C" fn(*const c_void, *const c_void) -> c_int);
}

pub const STATS_OK: c_int = 0;
pub const STATS_NULL: c_int = -1;
pub const STATS_EMPTY: c_int = -2;
pub const STATS_RANGE: c_int = -3;
pub const STATS_PANIC: c_int = -99;

pub struct Stats {
    name: String,
    values: Vec<f64>,
}

extern "C" fn cmp_f64(a: *const c_void, b: *const c_void) -> c_int {
    let (a, b) = unsafe { (*a.cast::<f64>(), *b.cast::<f64>()) };
    a.total_cmp(&b) as c_int
}

fn guard(f: impl FnOnce() -> c_int) -> c_int {
    catch_unwind(AssertUnwindSafe(f)).unwrap_or(STATS_PANIC)
}

#[unsafe(no_mangle)]
pub extern "C" fn stats_new(name: *const c_char) -> *mut Stats {
    let name = if name.is_null() { "unnamed".to_string() } else { unsafe { CStr::from_ptr(name) }.to_string_lossy().into_owned() };
    Box::into_raw(Box::new(Stats { name, values: Vec::new() }))
}

#[unsafe(no_mangle)]
pub extern "C" fn stats_push(s: *mut Stats, data: *const f64, len: usize) -> c_int {
    guard(|| {
        let Some(s) = (unsafe { s.as_mut() }) else { return STATS_NULL };
        if len == 0 { return STATS_OK; }
        if data.is_null() { return STATS_NULL; }
        let batch = unsafe { std::slice::from_raw_parts(data, len) };
        s.values.extend(batch.iter().copied().filter(|x| x.is_finite()));
        STATS_OK
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stats_summary(s: *const Stats, mean: *mut f64, variance: *mut f64) -> c_int {
    guard(|| {
        let Some(s) = (unsafe { s.as_ref() }) else { return STATS_NULL };
        if mean.is_null() || variance.is_null() { return STATS_NULL; }
        let n = s.values.len();
        if n < 2 { return STATS_EMPTY; }
        let m = s.values.iter().sum::<f64>() / n as f64;
        let var = s.values.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (n - 1) as f64;
        unsafe { mean.write(m); variance.write(var); }
        STATS_OK
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stats_percentile(s: *mut Stats, p: f64, out: *mut f64) -> c_int {
    guard(|| {
        let Some(s) = (unsafe { s.as_mut() }) else { return STATS_NULL };
        if out.is_null() { return STATS_NULL; }
        if !(0.0..=100.0).contains(&p) { return STATS_RANGE; }
        if s.values.is_empty() { return STATS_EMPTY; }
        unsafe { qsort(s.values.as_mut_ptr().cast(), s.values.len(), std::mem::size_of::<f64>(), cmp_f64) };
        let rank = p / 100.0 * (s.values.len() - 1) as f64;
        let (lo, hi) = (rank.floor() as usize, rank.ceil() as usize);
        let v = s.values[lo] + (s.values[hi] - s.values[lo]) * (rank - lo as f64);
        unsafe { out.write(v) };
        STATS_OK
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stats_name(s: *const Stats, buf: *mut c_char, cap: usize) -> c_int {
    guard(|| {
        let Some(s) = (unsafe { s.as_ref() }) else { return STATS_NULL };
        if buf.is_null() || cap == 0 { return STATS_NULL; }
        let bytes = s.name.as_bytes();
        let n = bytes.len().min(cap - 1);
        unsafe {
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), buf.cast::<u8>(), n);
            buf.add(n).write(0);
        }
        n as c_int
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn stats_free(s: *mut Stats) {
    if !s.is_null() {
        drop(unsafe { Box::from_raw(s) });
    }
}

fn main() {
    let h = stats_new(c"sensor-7".as_ptr());
    let batch1 = [21.5, 22.0, 19.75, f64::NAN, 23.25];
    let batch2 = [20.0, 24.5, 18.0];
    println!("push 1 -> {}", stats_push(h, batch1.as_ptr(), batch1.len()));
    println!("push 2 -> {}", stats_push(h, batch2.as_ptr(), batch2.len()));
    println!("push null data -> {}", stats_push(h, std::ptr::null(), 3));

    let mut name_buf = [0 as c_char; 32];
    let n = stats_name(h, name_buf.as_mut_ptr(), name_buf.len());
    let name = unsafe { CStr::from_ptr(name_buf.as_ptr()) }.to_str().unwrap();
    let (mut mean, mut var) = (0.0, 0.0);
    let rc = stats_summary(h, &mut mean, &mut var);
    println!("{name} ({n} bytes): rc {rc}, mean {mean:.3}, std dev {:.3}", var.sqrt());
    for p in [0.0, 50.0, 90.0, 100.0, 150.0] {
        let mut v = f64::NAN;
        let rc = stats_percentile(h, p, &mut v);
        println!("  p{p:<5} -> rc {rc:>2}, value {v:.3}");
    }
    let mut small = [0 as c_char; 5];
    stats_name(h, small.as_mut_ptr(), small.len());
    println!("name truncated to fit 5 bytes: {:?}", unsafe { CStr::from_ptr(small.as_ptr()) });
    println!("summary of a null handle -> {}", stats_summary(std::ptr::null(), &mut mean, &mut var));
    stats_free(h);
    stats_free(std::ptr::null_mut());
}
```
- **L4–L6** The C library's `qsort`, declared in an `unsafe extern` block.
- **L8–L12** Error codes as constants: C callers compare against them.
- **L14–L17** The state behind the opaque handle. C only ever sees `Stats *`.
- **L19–L22** A comparator for `qsort`; `total_cmp` keeps the ordering total.
- **L24–L26** Every entry point runs its body inside `catch_unwind`, turning a panic into an error code instead of letting it reach C.
- **L28–L32** The constructor copies the name into Rust-owned memory (C may free its string right after the call) and hands back a boxed handle.
- **L34–L44** Pointer-and-length input, the C way: null checks, a slice view, and validation (NaN and infinite readings are dropped).
- **L46–L58** Results through out-parameters, written only on success; fewer than two values can't have a sample variance.
- **L60–L74** Percentiles with linear interpolation between the two nearest ranks, after sorting the data in place with C's `qsort`.
- **L76–L89** Copying a string into a caller-provided buffer, the classic C idiom: truncate to `cap − 1` bytes and always NUL-terminate, returning the number of bytes written. (Truncating at an arbitrary byte could split a multi-byte character; the C side treats the name as bytes.)
- **L91–L96** The destructor reclaims the box; null is accepted, like C's `free`.
- **L98–L123** The "C client": every interaction goes through the `extern "C"` functions with raw pointers, buffers and out-parameters, including the error paths.

Output:

```text
push 1 -> 0
push 2 -> 0
push null data -> -1
sensor-7 (8 bytes): rc 0, mean 21.286, std dev 2.219
  p0     -> rc  0, value 18.000
  p50    -> rc  0, value 21.500
  p90    -> rc  0, value 23.750
  p100   -> rc  0, value 24.500
  p150   -> rc -3, value NaN
name truncated to fit 5 bytes: "sens"
summary of a null handle -> -1
```

The header a C programmer would use (what cbindgen generates for this API):

```c
typedef struct Stats Stats;               /* opaque */
#define STATS_OK      0
#define STATS_NULL   -1
#define STATS_EMPTY  -2
#define STATS_RANGE  -3
#define STATS_PANIC -99
Stats *stats_new(const char *name);
int    stats_push(Stats *s, const double *data, size_t len);
int    stats_summary(const Stats *s, double *mean, double *variance);
int    stats_percentile(Stats *s, double p, double *out);
int    stats_name(const Stats *s, char *buf, size_t cap);
void   stats_free(Stats *s);
```
:::

## Twenty books, one chapter

:::merge
all: C is the common language. Match its layout, agree on who frees what, and hide all of it behind a safe interface.
progrust | wraps a real library, libgit2, twice: first raw, then safe (the method of section 23.5 here).
rustaceans | covers linking, symbols, callbacks, and which safety promises can cross the border.
inaction | calls the operating system through `libc` to set the clock and to receive signals.
trpl | shows only the two basic forms, inside its section on unsafe Rust.
refactoring | treats the most common reason for FFI: replacing the slow or fragile part of a C or Python program step by step, with tests that compare old and new.
effective | Controlling what crosses the border, and preferring bindgen *(Items 34 and 35)*
nomicon | Callbacks, nullable pointers, unwinding *(Foreign Function Interface)*
differ: Older texts write `extern "C" { … }` and `#[no_mangle]`. In the 2024 edition these are `unsafe extern "C"` and `#[unsafe(no_mangle)]`.
:::
