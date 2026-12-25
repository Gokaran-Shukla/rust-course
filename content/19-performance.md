---
title: Performance Engineering
part: Part III · Abstraction and Real Programs
focus: ★★☆ Advanced
time: 12 h
summary: Making Rust programs fast, methodically. Measuring correctly - release builds, benchmark statistics, black_box and profilers; the memory hierarchy, cache lines and data layout (array-of-structs versus struct-of-arrays); avoiding allocations by reusing buffers, borrowing and pre-sizing; helping the compiler - bounds-check elision, inlining, auto-vectorisation, target features, LTO and PGO; and Amdahl's law and when to parallelise. Project: four matrix-multiplication kernels, benchmarked from naive to cache-blocked.
tag: Measure first. Then fix the one thing that matters.
first: 1,2,3
---

Rust gives you C-level performance, but only if you measure and understand what the machine does. The rule of performance work is: **measure first, change one thing, measure again.** Most of a program's time is spent in a small fraction of its code; optimising anything else is wasted effort.

:::start
plain: If a trip takes ten hours and you spend nine at one border, buying a faster car won't help. Performance work means finding the border first.
can: measure a program honestly
can: find out where the time and the memory go
can: apply the changes that usually pay off
words: profiler, benchmark, allocation, cache line, inlining, SIMD, Amdahl's law, zero-cost abstraction
:::

## 19.1 Measuring

- **Always measure release builds** (`cargo build --release`, or `cargo run --release`). Debug builds skip optimisation and add overflow checks; they're often 10–50× slower, and in different places.
- **Repeat and use statistics.** Timings vary with CPU frequency, caches and other programs. Report the median (robust to outliers) and the spread, not one run.
- **Stop the optimiser cheating.** Results that are never used may be computed at compile time or deleted; pass inputs and outputs through `std::hint::black_box`.
- **Use a harness**: `criterion` handles warm-up, sampling, outlier detection and comparison with the previous run, and draws plots.
- **Profile to find where the time goes**: `perf record` / `perf report` on Linux, `cargo flamegraph` for flame graphs, Instruments on macOS, VTune or `samply` cross-platform. Set `debug = 1` in `[profile.release]` so profiles show function names and lines.

```rust
use std::hint::black_box;
use std::time::{Duration, Instant};

fn bench<F: FnMut()>(name: &str, runs: usize, mut f: F) {
    for _ in 0..3 { f(); }                                   // warm-up: caches, branch predictors
    let mut samples: Vec<Duration> = (0..runs).map(|_| {
        let t = Instant::now();
        f();
        t.elapsed()
    }).collect();
    samples.sort();
    println!("{name:<12} median {:>10?}  min {:>10?}  max {:>10?}", samples[runs / 2], samples[0], samples[runs - 1]);
}

fn main() {
    let data: Vec<u64> = (0..100_000).collect();
    bench("iter sum", 21, || { black_box(black_box(&data).iter().sum::<u64>()); });
    bench("index sum", 21, || {
        let d = black_box(&data);
        let mut s = 0;
        for i in 0..d.len() { s += d[i]; }
        black_box(s);
    });
}
```

:::quiz single
Why do benchmarks report the median rather than the mean?
- [ ] It's easier to compute
- [x] It's robust to occasional slow outliers (interrupts, other processes, page faults)
- [ ] The mean is always too small
- [ ] Rust can't compute means of durations
> Report the spread too: a fast median with a long tail may matter for latency-sensitive code.
:::

:::quiz multi
Which practices make performance measurements trustworthy?
- [x] Measuring release builds
- [x] Warming up before timing
- [x] Using `black_box` so the work can't be optimised away
- [ ] Timing a single run with `println!` inside the loop
> Printing inside the timed region measures the terminal, not your code.
:::

:::exercise Benchmark statistics
Write `fn summarize(samples: &[Duration]) -> Option<(Duration, Duration, Duration)>` returning the minimum, the **median** and the **90th percentile** of the samples (`None` for no samples). Sort a copy; the median of an odd count is the middle element, of an even count the mean of the two middle ones; the 90th percentile is the element at index `ceil(0.9 × n) − 1`.
```rust starter
use std::time::Duration;

fn summarize(samples: &[Duration]) -> Option<(Duration, Duration, Duration)> {
    let n = samples.len();
    let min = *samples.iter().min()?;
    let median = samples[n / 2];
    let p90 = samples[n * 9 / 10];
    Some((min, median, p90))
}
```
```rust solution
use std::time::Duration;

fn summarize(samples: &[Duration]) -> Option<(Duration, Duration, Duration)> {
    if samples.is_empty() {
        return None;
    }
    let mut s = samples.to_vec();
    s.sort_unstable();
    let n = s.len();
    let median = if n % 2 == 1 { s[n / 2] } else { (s[n / 2 - 1] + s[n / 2]) / 2 };
    let p90 = s[(n * 9).div_ceil(10) - 1];
    Some((s[0], median, p90))
}
```
```rust tests
fn ms(v: &[u64]) -> Vec<Duration> { v.iter().map(|&x| Duration::from_millis(x)).collect() }

fn main() {
    let d = |x| Duration::from_millis(x);
    check_eq!(summarize(&ms(&[30, 10, 20])), Some((d(10), d(20), d(30))));
    check_eq!(summarize(&ms(&[40, 10, 30, 20])), Some((d(10), d(25), d(40))));
    check_eq!(summarize(&ms(&[9, 1, 8, 2, 7, 3, 6, 4, 5, 10])), Some((d(1), Duration::from_micros(5500), d(9))));
    check_eq!(summarize(&[]), None);
    cm::done();
}
```
- **L4–L6** No samples, no statistics; the starter **panicked** indexing an empty slice (after `min` returned `None` it would have returned early, but only by luck of ordering).
- **L7–L8** Sort a copy: percentiles are defined on ordered data. The starter indexed the **unsorted** samples, so its "median" was just whichever sample happened to be in the middle.
- **L10** `Duration` supports `+` and division by an integer.
- **L11** `div_ceil` rounds the division up: for 10 samples, index ⌈9⌉ − 1 = 8, the 9th smallest.
:::

## 19.2 The memory hierarchy and data layout

A modern CPU can do several arithmetic operations per nanosecond, but fetching data from main memory takes about **100 ns**. Caches bridge the gap:

| Level | Typical size | Latency |
|---|---|---|
| registers | ~1 KB | 0 cycles |
| L1 cache | 32–64 KB per core | ~4 cycles (~1 ns) |
| L2 cache | 0.5–2 MB per core | ~12 cycles |
| L3 cache | 8–64 MB shared | ~40 cycles |
| main memory (DRAM) | GBs | ~200–300 cycles (~100 ns) |

Memory moves between levels in **64-byte cache lines**, and the hardware **prefetcher** fetches the next lines ahead of time when it detects a sequential pattern. So:

- **Sequential access is fast**: a `Vec<f64>` walked in order uses every byte of every line fetched, and the prefetcher hides the latency.
- **Pointer chasing is slow**: a linked list or a `Vec<Box<T>>` jumps to unpredictable addresses; each hop can be a cache miss.
- **Stride matters**: walking a 2D array column by column touches one value per cache line.

Experiment with a small cache:

:::widget cachesim
:::

**Array of structs vs struct of arrays.** If a loop uses only some fields of a struct, storing each field in its own vector (SoA) means every byte loaded is useful, and the data is laid out for SIMD:

:::figure Array of structs (AoS) interleaves fields; struct of arrays (SoA) stores each field contiguously. A loop over x only touches 1/4 of the AoS bytes it loads
<svg class="dg" viewBox="0 0 680 150" width="680" role="img">
<g class="mono sm">
<text x="20" y="22" class="b">AoS: Vec&lt;Particle { x, y, vx, vy }&gt;</text>
<rect class="boxa" x="20" y="34" width="40" height="28"/><text x="40" y="53" text-anchor="middle">x0</text>
<rect class="box" x="60" y="34" width="40" height="28"/><text x="80" y="53" text-anchor="middle">y0</text>
<rect class="box" x="100" y="34" width="40" height="28"/><text x="120" y="53" text-anchor="middle">vx0</text>
<rect class="box" x="140" y="34" width="40" height="28"/><text x="160" y="53" text-anchor="middle">vy0</text>
<rect class="boxa" x="180" y="34" width="40" height="28"/><text x="200" y="53" text-anchor="middle">x1</text>
<rect class="box" x="220" y="34" width="40" height="28"/><text x="240" y="53" text-anchor="middle">y1</text>
<rect class="box" x="260" y="34" width="40" height="28"/><text x="280" y="53" text-anchor="middle">vx1</text>
<rect class="box" x="300" y="34" width="40" height="28"/><text x="320" y="53" text-anchor="middle">vy1</text>
<text x="350" y="53">…</text>
<text x="20" y="96" class="b">SoA: Particles { x: Vec, y: Vec, vx: Vec, vy: Vec }</text>
<rect class="boxa" x="20" y="108" width="40" height="28"/><text x="40" y="127" text-anchor="middle">x0</text>
<rect class="boxa" x="60" y="108" width="40" height="28"/><text x="80" y="127" text-anchor="middle">x1</text>
<rect class="boxa" x="100" y="108" width="40" height="28"/><text x="120" y="127" text-anchor="middle">x2</text>
<rect class="boxa" x="140" y="108" width="40" height="28"/><text x="160" y="127" text-anchor="middle">x3</text>
<rect class="boxa" x="180" y="108" width="40" height="28"/><text x="200" y="127" text-anchor="middle">x4</text>
<rect class="boxa" x="220" y="108" width="40" height="28"/><text x="240" y="127" text-anchor="middle">x5</text>
<rect class="boxa" x="260" y="108" width="40" height="28"/><text x="280" y="127" text-anchor="middle">x6</text>
<rect class="boxa" x="300" y="108" width="40" height="28"/><text x="320" y="127" text-anchor="middle">x7</text>
<text x="350" y="127">…</text>
</g>
<text x="420" y="53" class="sm t-mut">a loop over x uses 4 of every 16 bytes</text>
<text x="420" y="127" class="sm t-mut">every byte loaded is used; SIMD-friendly</text>
</svg>
:::

```rust
use std::time::Instant;

fn main() {
    let n = 2_000;
    let grid: Vec<f64> = (0..n * n).map(|i| (i % 7) as f64).collect();
    let t = Instant::now();
    let mut s1 = 0.0;
    for r in 0..n { for c in 0..n { s1 += grid[r * n + c]; } }      // row by row: sequential
    let rows = t.elapsed();
    let t = Instant::now();
    let mut s2 = 0.0;
    for c in 0..n { for r in 0..n { s2 += grid[r * n + c]; } }      // column by column: stride n
    let cols = t.elapsed();
    println!("same sum: {}; row-major {rows:?}, column-major {cols:?}", s1 == s2);
}
```

:::quiz single
How many bytes does a CPU typically load from memory when you read one `u8`?
- [ ] 1
- [ ] 8
- [x] 64: a whole cache line
- [ ] 4096
> That's why using the neighbouring bytes too (sequential access) is almost free.
:::

:::quiz multi
Which access patterns are cache-friendly?
- [x] Iterating a `Vec<f32>` from start to end
- [ ] Following the `next` pointers of a long linked list
- [x] Processing a 2D row-major array row by row
- [ ] Accessing random indices of a 1 GB array
> Random access defeats both the cache and the prefetcher.
:::

:::exercise From array of structs to struct of arrays
Convert particles stored as `[(x, y, vx, vy)]` tuples into `struct Particles { x: Vec<f32>, y: Vec<f32>, vx: Vec<f32>, vy: Vec<f32> }` with `fn from_aos(p: &[(f32, f32, f32, f32)]) -> Self`, `fn step(&mut self, dt: f32)` (move every particle: `x += vx · dt`, `y += vy · dt`) and `fn kinetic(&self) -> f32` (the sum of `0.5 · (vx² + vy²)`, unit mass). Write `step` with `zip`, so there are no bounds checks in the loop.
```rust starter
struct Particles { x: Vec<f32>, y: Vec<f32>, vx: Vec<f32>, vy: Vec<f32> }

impl Particles {
    fn from_aos(p: &[(f32, f32, f32, f32)]) -> Self {
        Particles {
            x: p.iter().map(|t| t.0).collect(),
            y: p.iter().map(|t| t.1).collect(),
            vx: p.iter().map(|t| t.2).collect(),
            vy: p.iter().map(|t| t.2).collect(),
        }
    }
    fn step(&mut self, dt: f32) {
        for (x, vx) in self.x.iter_mut().zip(&self.vx) { *x += vx * dt; }
    }
    fn kinetic(&self) -> f32 {
        self.vx.iter().zip(&self.vy).map(|(a, b)| 0.5 * (a * a + b * b)).sum()
    }
}
```
```rust solution
struct Particles { x: Vec<f32>, y: Vec<f32>, vx: Vec<f32>, vy: Vec<f32> }

impl Particles {
    fn from_aos(p: &[(f32, f32, f32, f32)]) -> Self {
        Particles {
            x: p.iter().map(|t| t.0).collect(),
            y: p.iter().map(|t| t.1).collect(),
            vx: p.iter().map(|t| t.2).collect(),
            vy: p.iter().map(|t| t.3).collect(),
        }
    }
    fn step(&mut self, dt: f32) {
        for (x, vx) in self.x.iter_mut().zip(&self.vx) {
            *x += vx * dt;
        }
        for (y, vy) in self.y.iter_mut().zip(&self.vy) {
            *y += vy * dt;
        }
    }
    fn kinetic(&self) -> f32 {
        self.vx.iter().zip(&self.vy).map(|(a, b)| 0.5 * (a * a + b * b)).sum()
    }
}
```
```rust tests
fn main() {
    let mut p = Particles::from_aos(&[(0.0, 0.0, 1.0, 2.0), (5.0, 5.0, -1.0, 0.0)]);
    check_eq!(p.vy, vec![2.0, 0.0]);
    p.step(0.5);
    check_eq!(p.x, vec![0.5, 4.5]);
    check_eq!(p.y, vec![1.0, 5.0]);
    check_approx!(p.kinetic(), 3.0, 1e-6);
    cm::done();
}
```
- **L9** Each field becomes its own contiguous vector. The starter copied `vx` into `vy` (`t.2` instead of `t.3`) — a classic copy-and-paste bug.
- **L12–L18** One tight loop per coordinate. `self.x.iter_mut().zip(&self.vx)` borrows two **different fields**, one mutably and one immutably, which the borrow checker allows; `zip` stops at the shorter one, so the compiler can drop all bounds checks and vectorise the loop. The starter never moved the particles vertically.
- **L19–L21** The kinetic energy touches only the velocity vectors — exactly the case where SoA loads nothing it doesn't need.
:::

## 19.3 Fewer allocations

Heap allocation costs tens of nanoseconds and touches shared allocator state; in a hot loop, it dominates. Common fixes:

| Instead of | Do |
|---|---|
| building a new `String`/`Vec` per iteration | `clear()` and reuse one buffer (capacity is kept) |
| `fn f(s: String)` when you only read | `fn f(s: &str)` |
| `.clone()` to satisfy the borrow checker | restructure borrows, or share with `Rc`/`Arc` |
| `format!` for building output | `write!` into an existing `String` |
| growing from empty when the size is known | `Vec::with_capacity(n)`, `String::with_capacity(n)` |
| `Vec<Box<T>>` | `Vec<T>` (one allocation, contiguous) |
| always allocating a modified copy | `Cow<str>`: borrow when unchanged, own only when changed |

```rust
use std::borrow::Cow;
use std::fmt::Write;

fn escape_html(s: &str) -> Cow<'_, str> {              // allocates only when something changes
    if !s.contains(['<', '>', '&']) {
        return Cow::Borrowed(s);
    }
    let mut out = String::with_capacity(s.len() + 16);
    for c in s.chars() {
        match c {
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '&' => out.push_str("&amp;"),
            _ => out.push(c),
        }
    }
    Cow::Owned(out)
}

fn main() {
    let lines = ["plain text", "a < b && c", "no specials here"];
    let mut buf = String::new();                       // one buffer for all lines
    for (i, line) in lines.iter().enumerate() {
        buf.clear();
        let escaped = escape_html(line);
        write!(buf, "{i}: {escaped}").unwrap();         // no temporary String from format!
        let kind = if matches!(escaped, Cow::Borrowed(_)) { "borrowed" } else { "owned" };
        println!("{buf}   ({kind}, buffer capacity {})", buf.capacity());
    }
}
```

:::quiz single
What does `Cow<'a, str>` let a function do?
- [ ] Copy every string it receives
- [x] Return the input borrowed when nothing needs changing, and an owned `String` only when it does
- [ ] Share a string between threads
- [ ] Compress strings
> "Clone on write": the common unchanged case costs no allocation.
:::

:::quiz multi
Which changes typically reduce allocations?
- [x] Reusing a `String` with `clear()` inside a loop
- [x] Taking `&str` instead of `String` for read-only parameters
- [x] Using `Vec::with_capacity` when the final size is known
- [ ] Replacing `Vec<T>` with `Vec<Box<T>>`
> Boxing each element adds an allocation per element and destroys locality.
:::

:::exercise Normalise into a reused buffer
Write `fn normalize_into(src: &str, out: &mut String)` that writes the words of `src` into `out`: lower-cased, keeping only alphanumeric characters, words separated by single spaces. It must **replace** any previous contents of `out` and reuse its allocation (no new `String`s: push characters with `extend(c.to_lowercase())`). The tests call it repeatedly with the same buffer and check its address.
```rust starter
fn normalize_into(src: &str, out: &mut String) {
    for word in src.split_whitespace() {
        let w: String = word.chars().filter(|c| c.is_alphanumeric()).collect();
        out.push_str(&w.to_lowercase());
        out.push(' ');
    }
}
```
```rust solution
fn normalize_into(src: &str, out: &mut String) {
    out.clear();
    for word in src.split_whitespace() {
        let mut chars = word.chars().filter(|c| c.is_alphanumeric()).peekable();
        if chars.peek().is_none() {
            continue;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        for c in chars {
            out.extend(c.to_lowercase());
        }
    }
}
```
```rust tests
fn main() {
    let mut buf = String::with_capacity(64);
    let p = buf.as_ptr();
    normalize_into("Hello, World!  It's  ME", &mut buf);
    check_eq!(buf, "hello world its me");
    normalize_into("Ünïcode -- test", &mut buf);
    check_eq!(buf, "ünïcode test");
    check!(buf.as_ptr() == p);
    normalize_into("", &mut buf);
    check_eq!(buf, "");
    cm::done();
}
```
- **L2** Clear first: the buffer keeps its capacity but loses its old contents. The starter appended to whatever was already there.
- **L4** A lazy filter over the word's characters; `peekable` lets us check whether anything is left without allocating.
- **L5–L7** Words made only of punctuation (like `--`) produce nothing; the starter added an empty word and a stray space for them.
- **L8–L10** Separators go **between** words (no trailing space).
- **L11–L13** Lower-casing per character writes straight into the buffer; the starter built two temporary `String`s per word. Since the buffer starts with enough capacity, its address never changes.
:::

## 19.4 Helping the compiler

Rust's optimiser (LLVM) is very good, and most "manual" optimisations are unnecessary. A few things help it:

- **Iterators and slices over indices.** `for x in &v` or `zip` need no bounds checks; `v[i]` in a loop does, unless the compiler can prove `i` is in range. A common trick: `let v = &v[..n];` once, then index up to `n`.
- **Independent work.** A loop like `sum += x` creates a chain of dependent additions; floats can't be reordered (it would change rounding), so the compiler won't vectorise it. Several independent accumulators break the chain and let the CPU work in parallel.
- **Inlining.** Small functions across crates may need `#[inline]`; `#[inline(always)]` and `#[cold]` are occasional fine-tuning.
- **Target features.** By default, code runs on any x86-64 CPU from 2003. `RUSTFLAGS="-C target-cpu=native"` lets LLVM use AVX2 and friends on your machine (the binary may not run elsewhere).
- **Whole-program optimisation.** `lto = "fat"` or `"thin"` and `codegen-units = 1` let LLVM optimise across crates; **PGO** (profile-guided optimisation) uses a recorded run to lay out hot code.
- **Look at the assembly** when it matters: `cargo asm` or Compiler Explorer (godbolt.org) show exactly what a function compiles to.

:::quiz single
Why might `for i in 0..n { s += a[i]; }` be slower than `for x in &a[..n] { s += x; }`?
- [ ] Ranges are slow
- [x] The indexed version may need a bounds check on every access; slicing once proves the range up front
- [ ] The second version runs in parallel
- [ ] There's no difference ever
> Often the optimiser removes the checks anyway; slicing first makes sure.
:::

:::quiz multi
Which settings can make a release build faster?
- [x] `lto = "thin"` or `"fat"`
- [x] `codegen-units = 1`
- [x] `-C target-cpu=native`
- [ ] `opt-level = 0`
> `opt-level = 0` turns optimisation off.
:::

:::exercise Sum with independent accumulators
Write `fn fast_sum(v: &[f64]) -> f64` using **four independent accumulators**: walk `v.chunks_exact(4)`, adding element k of each chunk to accumulator k, then add the accumulators together and finally the elements of `chunks.remainder()` (the last `len % 4` elements). This lets the CPU run four additions in parallel and lets LLVM use SIMD. (The result can differ from a plain left-to-right sum in the last bits, so the tests use exact values that every order sums identically.)
```rust starter
fn fast_sum(v: &[f64]) -> f64 {
    let mut acc = [0.0; 4];
    for c in v.chunks_exact(4) {
        for k in 0..4 {
            acc[k] += c[k];
        }
    }
    acc.iter().sum()
}
```
```rust solution
fn fast_sum(v: &[f64]) -> f64 {
    let chunks = v.chunks_exact(4);
    let rest = chunks.remainder();
    let mut acc = [0.0; 4];
    for c in chunks {
        for k in 0..4 {
            acc[k] += c[k];
        }
    }
    (acc[0] + acc[1]) + (acc[2] + acc[3]) + rest.iter().sum::<f64>()
}
```
```rust tests
fn main() {
    let v: Vec<f64> = (1..=10).map(|x| x as f64).collect();
    check_eq!(fast_sum(&v), 55.0);
    check_eq!(fast_sum(&[]), 0.0);
    check_eq!(fast_sum(&[1.5, 2.5, 3.0]), 7.0);
    let big: Vec<f64> = (0..100_001).map(|x| (x % 100) as f64).collect();
    check_eq!(fast_sum(&big), big.iter().sum::<f64>());
    cm::done();
}
```
- **L2–L3** `chunks_exact` yields only full chunks of 4 and remembers the leftover elements; get the remainder before the loop consumes the iterator.
- **L5–L9** Each accumulator depends only on its own previous value, so the four additions per chunk can proceed in parallel. Because every chunk has exactly 4 elements, `c[k]` needs no bounds check.
- **L10** Combine pairwise, then add the leftovers. The starter forgot the remainder, so for 10 values it dropped 9 and 10 and returned 36.
:::

## 19.5 Amdahl's law and parallelism

If a fraction **p** of a program's work can be parallelised across **n** cores, the best possible speed-up is

**S(n) = 1 / ((1 − p) + p / n)**

The serial part limits everything: with p = 0.9, even infinitely many cores give at most 10×. Explore it:

:::widget amdahl
:::

In Rust, data parallelism is often a one-word change with the `rayon` crate — `.iter()` becomes `.par_iter()` — and the type system guarantees it's free of data races (Module 20):

```rust norun
use rayon::prelude::*;
let total: f64 = data.par_iter().map(|x| expensive(x)).sum();
```

A complete example you can run. It finds the longest Collatz chain, serially and then with rayon (the Playground's machines have only a few cores, and debug builds are slow, so the speed-up you see will be modest):

```rust crates
use rayon::prelude::*;
use std::time::Instant;

fn collatz_len(mut n: u64) -> u32 {
    let mut steps = 0;
    while n != 1 {
        n = if n % 2 == 0 { n / 2 } else { 3 * n + 1 };
        steps += 1;
    }
    steps
}

fn main() {
    let limit = 300_000u64;
    let t = Instant::now();
    let serial = (1..limit).map(|n| (collatz_len(n), n)).max().unwrap();
    let t_serial = t.elapsed();

    let t = Instant::now();
    let parallel = (1..limit).into_par_iter().map(|n| (collatz_len(n), n)).max().unwrap();
    let t_parallel = t.elapsed();

    assert_eq!(serial, parallel);
    println!("longest Collatz chain below {limit}: n = {} ({} steps)", parallel.1, parallel.0);
    println!("threads available: {}", rayon::current_num_threads());
    println!("serial {:.0} ms, parallel {:.0} ms", t_serial.as_secs_f64() * 1e3, t_parallel.as_secs_f64() * 1e3);
}
```

Parallelise only after the single-threaded code is efficient, and only work large enough to outweigh the cost of distributing it (thread hand-off costs microseconds).

:::quiz single
With 95% of the work parallelisable, what's the maximum speed-up on unlimited cores?
- [ ] 95×
- [x] 20×
- [ ] 100×
- [ ] Unlimited
> 1 / (1 − 0.95) = 20.
:::

:::quiz multi
Which statements are true?
- [x] The serial fraction bounds the speed-up regardless of core count
- [x] Parallelising tiny tasks can make a program slower
- [ ] Doubling the cores always halves the run time
- [x] `rayon` can parallelise many iterator chains with `par_iter`
> Gustafson's law gives the more optimistic view: with more cores, people solve bigger problems.
:::

:::exercise Amdahl's law
Write `fn speedup(p: f64, n: u32) -> f64` implementing Amdahl's law, and `fn fraction_needed(target: f64, n: u32) -> Option<f64>` returning the parallel fraction p needed to reach a speed-up of `target` on `n` cores, or `None` if it's impossible (the target exceeds `n`, or is below 1). Solve S = 1 / ((1 − p) + p / n) for p: **p = (1 − 1/S) / (1 − 1/n)**.
```rust starter
fn speedup(p: f64, n: u32) -> f64 {
    1.0 / (1.0 - p + p * n as f64)
}

fn fraction_needed(target: f64, n: u32) -> Option<f64> {
    Some((1.0 - 1.0 / target) / (1.0 - 1.0 / n as f64))
}
```
```rust solution
fn speedup(p: f64, n: u32) -> f64 {
    1.0 / ((1.0 - p) + p / n as f64)
}

fn fraction_needed(target: f64, n: u32) -> Option<f64> {
    if n <= 1 || target < 1.0 || target > n as f64 {
        return None;
    }
    Some((1.0 - 1.0 / target) / (1.0 - 1.0 / n as f64))
}
```
```rust tests
fn main() {
    check_approx!(speedup(0.9, 10), 1.0 / 0.19, 1e-12);
    check_approx!(speedup(1.0, 8), 8.0, 1e-12);
    check_approx!(speedup(0.0, 64), 1.0, 1e-12);
    check_approx!(fraction_needed(4.0, 8).unwrap(), 6.0 / 7.0, 1e-12);
    check_approx!(speedup(fraction_needed(10.0, 32).unwrap(), 32), 10.0, 1e-9);
    check_eq!(fraction_needed(10.0, 8), None);
    check_eq!(fraction_needed(0.5, 8), None);
    cm::done();
}
```
- **L2** The parallel part is **divided** by the core count. The starter multiplied, computing a "speed-up" below 1.
- **L6–L8** With one core there's nothing to parallelise (and the formula divides by zero); a target above n cores is impossible even with p = 1; below 1 would be a slowdown.
- **L9** The rearranged formula; the test checks the round trip through `speedup`.
:::

## 19.6 Counting allocations

After a poor algorithm, needless heap allocation is the most common reason for a slow Rust program. An allocation costs tens of nanoseconds, plus a cache miss when you touch the new memory. In a hot loop, that adds up.

You can count them. Rust lets you replace the global allocator, and a replacement that counts and passes the work on takes fifteen lines. (It needs `unsafe`, because an allocator makes promises the compiler can't check. Module 34 explains them.)

```rust
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering};

struct Counting;
static COUNT: AtomicUsize = AtomicUsize::new(0);

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        COUNT.fetch_add(1, Ordering::Relaxed);
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) { unsafe { System.dealloc(p, l) } }
}

#[global_allocator]
static A: Counting = Counting;

fn count<T>(label: &str, f: impl FnOnce() -> T) {
    let before = COUNT.load(Ordering::Relaxed);
    let value = f();
    let n = COUNT.load(Ordering::Relaxed) - before;
    println!("{label:<34}{n:>5} allocations");
    drop(value);
}

fn main() {
    let words: Vec<String> = (0..1000).map(|i| format!("word{i}")).collect();
    count("push without a capacity", || { let mut v = Vec::new(); for i in 0..1000 { v.push(i); } v });
    count("push with a capacity", || { let mut v = Vec::with_capacity(1000); for i in 0..1000 { v.push(i); } v });
    count("collect from a range", || (0..1000).collect::<Vec<i32>>());
    count("clone 1000 strings", || words.clone());
    count("borrow 1000 strings", || words.iter().map(|s| s.as_str()).collect::<Vec<&str>>());
    count("sum of lengths", || words.iter().map(|s| s.len()).sum::<usize>());
}
```

Run it and compare. The usual repairs follow directly from the numbers:

- **Say the size when you know it:** `with_capacity`, or `collect` from an iterator that knows its length.
- **Reuse a buffer:** `clear()` empties a `Vec` or `String` but keeps its memory. For lines, `read_line` into the same `String` beats `lines()`.
- **Borrow instead of cloning,** and return `Cow<str>` when most inputs don't change.
- **Don't `collect` in the middle of a chain.**

:::quiz single
A `Vec` grows by doubling, starting at 4. About how many allocations do 1000 pushes need without a capacity?
- [ ] 1000
- [x] 9
- [ ] 500
- [ ] 1
> 4, 8, 16, …, 1024: nine sizes. Each growth is a `realloc`, which the default implementation of `GlobalAlloc` turns into one new allocation and a copy.
:::

:::exercise A line processor that doesn't allocate
Write `fn shout(line: &str, out: &mut String)`. It should replace the contents of `out` by the upper-case ASCII version of `line`, without its trailing newline, **reusing the buffer's memory**. The tests check that the buffer hasn't moved.
```rust starter
fn shout(line: &str, out: &mut String) {
    *out = line.trim_end_matches('\n').to_ascii_uppercase();
}
```
```rust solution
fn shout(line: &str, out: &mut String) {
    out.clear();
    out.push_str(line.trim_end_matches('\n'));
    out.make_ascii_uppercase();
}
```
```rust tests
fn main() {
    let mut buf = String::with_capacity(64);
    let home = buf.as_ptr();
    shout("hello\n", &mut buf);
    check_eq!(buf, "HELLO");
    shout("né 1", &mut buf);
    check_eq!(buf, "Né 1");
    shout("", &mut buf);
    check_eq!(buf, "");
    check!(std::ptr::eq(home, buf.as_ptr()));
    check_eq!(buf.capacity(), 64);
    cm::done();
}
```
- **L2** `clear` sets the length to 0. The capacity stays.
- **L3** Copy the text into the memory that's already there.
- **L4** Convert in place. The starter built a new `String` for every line and threw the old one away.
:::

## This module on one page

- Always measure in release mode, and measure again after each change.
- Order of attack: algorithm, allocations, memory layout, parallelism, micro-optimisation.
- Data that lies together is fast. Pointers that jump around are slow.
- Iterators usually remove bounds checks for you.
- Amdahl: the serial part limits every speed-up.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| The benchmark's result is never used, so the work is removed | `std::hint::black_box` |
| Optimising by feeling | a profiler: `perf`, `samply`, a flame graph |
| `HashMap` for ten entries | a sorted or plain `Vec` |

## Module project: from naive to cache-blocked matrix multiplication

**Goal.** Multiply two 256 × 256 matrices four ways and measure each with a small benchmark harness: (1) the textbook **i-j-k** loop, whose inner loop strides down a column of B; (2) the **i-k-j** order, whose inner loop walks rows of both B and C sequentially; (3) **transposing B** first so the inner loop is a dot product of two contiguous rows; and (4) **cache blocking**, which processes 32 × 32 tiles that fit in L1. All four must produce the same result. The program prints each kernel's median time and speed-up.

:::answer Full solution with line-by-line explanation
```rust
use std::hint::black_box;
use std::time::{Duration, Instant};

const N: usize = 256;
const BLOCK: usize = 32;

fn ijk(a: &[f64], b: &[f64], c: &mut [f64]) {
    for i in 0..N {
        for j in 0..N {
            let mut s = 0.0;
            for k in 0..N {
                s += a[i * N + k] * b[k * N + j];
            }
            c[i * N + j] = s;
        }
    }
}

fn ikj(a: &[f64], b: &[f64], c: &mut [f64]) {
    c.fill(0.0);
    for i in 0..N {
        let c_row = &mut c[i * N..(i + 1) * N];
        for k in 0..N {
            let aik = a[i * N + k];
            let b_row = &b[k * N..(k + 1) * N];
            for (cv, bv) in c_row.iter_mut().zip(b_row) {
                *cv += aik * bv;
            }
        }
    }
}

fn transposed(a: &[f64], b: &[f64], c: &mut [f64]) {
    let mut bt = vec![0.0; N * N];
    for r in 0..N {
        for col in 0..N {
            bt[col * N + r] = b[r * N + col];
        }
    }
    for i in 0..N {
        let a_row = &a[i * N..(i + 1) * N];
        for j in 0..N {
            let bt_row = &bt[j * N..(j + 1) * N];
            c[i * N + j] = a_row.iter().zip(bt_row).map(|(x, y)| x * y).sum();
        }
    }
}

fn blocked(a: &[f64], b: &[f64], c: &mut [f64]) {
    c.fill(0.0);
    for ii in (0..N).step_by(BLOCK) {
        for kk in (0..N).step_by(BLOCK) {
            for jj in (0..N).step_by(BLOCK) {
                for i in ii..ii + BLOCK {
                    for k in kk..kk + BLOCK {
                        let aik = a[i * N + k];
                        let c_part = &mut c[i * N + jj..i * N + jj + BLOCK];
                        let b_part = &b[k * N + jj..k * N + jj + BLOCK];
                        for (cv, bv) in c_part.iter_mut().zip(b_part) {
                            *cv += aik * bv;
                        }
                    }
                }
            }
        }
    }
}

fn median_time(f: fn(&[f64], &[f64], &mut [f64]), a: &[f64], b: &[f64], c: &mut [f64]) -> Duration {
    let mut times: Vec<Duration> = (0..5).map(|_| {
        let t = Instant::now();
        f(black_box(a), black_box(b), black_box(&mut *c));
        t.elapsed()
    }).collect();
    times.sort();
    times[2]
}

fn main() {
    let a: Vec<f64> = (0..N * N).map(|i| ((i * 7) % 13) as f64 - 6.0).collect();
    let b: Vec<f64> = (0..N * N).map(|i| ((i * 5) % 11) as f64 - 5.0).collect();
    let mut reference = vec![0.0; N * N];
    ijk(&a, &b, &mut reference);

    let kernels: [(&str, fn(&[f64], &[f64], &mut [f64])); 4] =
        [("i-j-k", ijk), ("i-k-j", ikj), ("transposed", transposed), ("blocked", blocked)];
    let mut base = None;
    for (name, f) in kernels {
        let mut c = vec![0.0; N * N];
        let t = median_time(f, &a, &b, &mut c);
        assert_eq!(c, reference, "{name} computed a different result");
        let base_t = *base.get_or_insert(t);
        println!("{name:<11} {:>9.2} ms   {:>5.2}× vs i-j-k", t.as_secs_f64() * 1e3, base_t.as_secs_f64() / t.as_secs_f64());
    }
    println!("checksum {}", reference.iter().sum::<f64>());
}
```
- **L4–L5** The matrix size and the tile size. A 32 × 32 tile of `f64` is 8 KB, so three tiles fit comfortably in a 32 KB L1 cache.
- **L7–L17** The textbook order. The inner loop reads `b[k * N + j]` with stride N: each access is in a different cache line, so for large N nearly every read misses.
- **L19–L31** Swapping the two inner loops turns the innermost loop into "add a multiple of row k of B into row i of C" — both walked sequentially. Taking the rows as slices first and using `zip` removes all bounds checks from the inner loop and lets it vectorise.
- **L33–L47** Transposing B (an O(n²) cost) turns every inner loop into a dot product of two contiguous rows.
- **L49–L67** Blocking: the same arithmetic as i-k-j, but restricted to tiles, so the parts of A, B and C in use stay in cache while they're reused 32 times.
- **L69–L77** Five runs, the median kept. A function-pointer parameter lets one harness time every kernel.
- **L80–L83** Integer-valued inputs make every kernel's result **exact** (no rounding differences), so the results can be compared with `assert_eq!`.
- **L85–L95** Time each kernel, verify it against the reference and report its speed-up.

Output of a debug build (timings vary from machine to machine and run to run):

```text
i-j-k          195.57 ms    1.00× vs i-j-k
i-k-j          136.72 ms    1.43× vs i-j-k
transposed     268.12 ms    0.73× vs i-j-k
blocked        131.89 ms    1.48× vs i-j-k
checksum 239
```

The same program compiled with optimisations (`rustc -O`, like `cargo run --release`):

```text
i-j-k           22.95 ms    1.00× vs i-j-k
i-k-j            8.05 ms    2.85× vs i-j-k
transposed      11.90 ms    1.93× vs i-j-k
blocked          4.68 ms    4.91× vs i-j-k
checksum 239
```

Two lessons. First, the release build is 8–30× faster than the debug build, and the **ranking changes**: in debug mode the transposed kernel was the slowest (its iterator chain isn't inlined), in release mode it beats the naive loop — measuring debug builds misleads. Second, with the same arithmetic in every kernel, memory access order alone makes a factor of five, and blocking wins once data reuse in the cache is organised. With larger N, as the matrices outgrow the caches, the gaps grow further.
:::

## Five books, one chapter

:::merge
all: Rust makes fast code possible, but only measuring tells you where speed is missing.
trpl | compares a loop with an iterator and finds no difference worth mentioning.
progrust | explains the cost of each abstraction where it introduces it.
inaction | explains why dynamic allocation costs time, and what page tables have to do with it.
rustaceans | shows how to benchmark without fooling yourself.
atomics | explains caches and cache lines, the reason why shared counters are slow (Module 29 here).
differ: Advice about `HashMap` speed or `inline` ages quickly. Trust the principle, and check each number on your own machine and compiler.
:::

**Further reading on this topic**

:::books
perfbook | the whole book | Free, short and practical
effective | Item 20 | Avoiding the temptation to over-optimise
:::
