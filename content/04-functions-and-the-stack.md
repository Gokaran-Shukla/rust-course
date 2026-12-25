---
title: Functions and the Call Stack
part: Part I · Foundations
focus: ★★☆ Core
time: 10 h
summary: Defining functions, parameters and return values; early return, the unit type and the never type for functions that don't return; what a stack frame holds and how the call stack grows and shrinks; recursion, its cost and stack overflow; passing values versus passing &mut references so a function can change the caller's variables; and functions as values (function pointers). Project: a backtracking Sudoku solver.
tag: Functions split a program into pieces, and the stack is where each piece keeps its notes.
first: 1,2,4
---

Functions are how programs are built from small, testable pieces. This module also explains what happens in memory when one function calls another — the **call stack** — because Rust's ownership rules (Part II) are, at heart, rules about how long values live in those stack frames and on the heap.

:::start
plain: Calling a function is like putting a fresh sheet of paper on a pile. The function writes its variables there. When it returns, the sheet is thrown away and the one below is on top again.
can: write functions with parameters and results
can: draw the stack while a program runs
can: recognise when recursion is a good fit
words: parameter, argument, stack, stack frame, recursion, base case, heap, stack overflow
:::

## 4.1 Defining functions

```rust
fn add(a: i32, b: i32) -> i32 {          // parameters MUST have types
    a + b                                // the final expression is returned
}

fn describe(n: i32) -> &'static str {    // a string literal lives for the whole program
    if n < 0 {
        return "negative";               // `return` leaves early
    }
    if n == 0 { "zero" } else { "positive" }
}

fn greet(name: &str) {                   // no `->`: returns (), the unit value
    println!("hello, {name}");
}

fn fail(msg: &str) -> ! {                // `!`, the never type: this function never returns
    panic!("fatal: {msg}");
}

fn main() {
    greet("Ferris");
    println!("{} {}", add(2, 3), describe(-4));
    let x: u32 = if add(1, 1) == 2 { 7 } else { fail("arithmetic is broken") };
    println!("{x}");
}
```

- **Parameter and return types are mandatory.** Inside a function, types are inferred; at function boundaries they're spelled out, so each function can be type-checked on its own and its signature documents it.
- **`-> T`** declares the return type. Omitting it means `-> ()`.
- **`return expr;`** returns early. At the end of the body, idiomatic Rust uses the final expression instead.
- **`-> !`** marks a function that never returns: it panics, loops forever or exits the process. Because `!` can stand in for any type, `fail(…)` can appear in the `else` branch of an `if` that otherwise produces a `u32`.
- Functions can be declared in any order; there are no forward declarations as in C.

:::quiz single
What does a function without a `->` return type return?
- [ ] Nothing at all
- [x] `()`, the unit value
- [ ] `0`
- [ ] Whatever its last expression is
> A function with no return type that ends with an expression like `5` won't compile: `5` isn't `()`.
:::

:::quiz multi
Which statements about Rust functions are true?
- [x] Parameter types must always be written explicitly
- [x] `return` is mainly used to leave a function early
- [x] A function returning `!` can be used where any type is expected
- [ ] Functions must be declared before they are called
> `panic!`, `std::process::exit` and `loop {}` without `break` all have type `!`.
:::

:::exercise Classify a triangle
Write `fn classify(a: u32, b: u32, c: u32) -> &'static str` returning `"invalid"` if the three lengths can't form a triangle (a side is 0, or the longest side is at least the sum of the other two), otherwise `"equilateral"`, `"isosceles"` or `"scalene"`. Use early `return`s for the invalid cases. Beware of overflow: the sides can be up to `u32::MAX`.
```rust starter
fn classify(a: u32, b: u32, c: u32) -> &'static str {
    if a == b && b == c {
        "equilateral"
    } else if a == b || b == c || a == c {
        "isosceles"
    } else {
        "scalene"
    }
}
```
```rust solution
fn classify(a: u32, b: u32, c: u32) -> &'static str {
    if a == 0 || b == 0 || c == 0 {
        return "invalid";
    }
    let (a, b, c) = (a as u64, b as u64, c as u64);
    let longest = a.max(b).max(c);
    if longest * 2 >= a + b + c {
        return "invalid";
    }
    if a == b && b == c {
        "equilateral"
    } else if a == b || b == c || a == c {
        "isosceles"
    } else {
        "scalene"
    }
}
```
```rust tests
fn main() {
    check_eq!(classify(3, 3, 3), "equilateral");
    check_eq!(classify(3, 3, 5), "isosceles");
    check_eq!(classify(3, 4, 5), "scalene");
    check_eq!(classify(1, 2, 3), "invalid");
    check_eq!(classify(0, 0, 0), "invalid");
    check_eq!(classify(1, 1, 10), "invalid");
    check_eq!(classify(u32::MAX, u32::MAX, u32::MAX), "equilateral");
    cm::done();
}
```
- **L2–L4** Zero-length sides: leave immediately.
- **L5** Widen to `u64` by shadowing, so the sums below can't overflow even for three `u32::MAX` sides (the sum of three of them needs 34 bits).
- **L6–L9** The triangle inequality: the longest side must be shorter than the other two together, i.e. `longest < (a + b + c) − longest`, rearranged to avoid subtraction. The starter never checked validity, so it called `(1, 2, 3)`, a flat line, "scalene".
- **L10–L16** The classification itself, the function's final expression.
:::

## 4.2 The call stack

Each call creates a **stack frame**: a block of memory holding the function's parameters, its local variables, and the address to return to. Frames are pushed when a function is called and popped when it returns, so the stack always describes the chain of active calls. Allocating a frame is just moving the stack pointer, which is why stack allocation is essentially free.

:::mem Calls push frames; returns pop them. Locals of a finished call are gone
```rust
fn square(x: i32) -> i32 {
    let y = x * x;
    y
}

fn sum_of_squares(a: i32, b: i32) -> i32 {
    let s = square(a) + square(b);
    s
}

fn main() {
    let r = sum_of_squares(3, 4);
    println!("{r}");
}
```
@ 12 | main starts: its frame holds r, not yet initialised
stack main
  r : i32 = ?
@ 7 | calling sum_of_squares(3, 4) pushes a new frame with copies of the arguments
stack main
  r : i32 = ?
stack sum_of_squares
  a : i32 = 3 *
  b : i32 = 4 *
  s : i32 = ?
@ 2 | square(a) pushes a third frame
stack main
  r : i32 = ?
stack sum_of_squares
  a : i32 = 3
  b : i32 = 4
  s : i32 = ?
stack square
  x : i32 = 3 *
  y : i32 = 9 *
@ 7 | square returned 9 and its frame is gone; the second call reuses the same stack space
stack main
  r : i32 = ?
stack sum_of_squares
  a : i32 = 3
  b : i32 = 4
  s : i32 = ?
stack square
  x : i32 = 4 *
  y : i32 = 16 *
@ 8 | both calls returned: s = 9 + 16
stack main
  r : i32 = ?
stack sum_of_squares
  a : i32 = 3
  b : i32 = 4
  s : i32 = 25 *
@ 13 | sum_of_squares returned 25 into r; only main's frame is left
stack main
  r : i32 = 25 *
:::

Important facts:

- The stack is **small and fixed**: 8 MiB for the main thread on Linux (`ulimit -s`), 2 MiB by default for threads you spawn. Big data — large arrays, long strings, growing collections — goes on the **heap** (Module 5).
- A value on the stack lives **exactly as long as its frame**. Returning a reference to a local variable would leave the caller pointing into a dead frame; in C that compiles and corrupts memory, in Rust the borrow checker rejects it (Module 6).
- Exceeding the stack's size is a **stack overflow**. Rust detects it with a guard page and aborts the program with a clear message, rather than corrupting memory.

```rust panic
fn depth(n: u64) -> u64 {
    let padding = [n; 128];           // 1 KiB of locals in every frame
    if padding[0] == u64::MAX { return 0; }
    1 + depth(n + 1)                  // no base case that is ever reached
}

fn main() {
    println!("{}", depth(0));         // thread 'main' has overflowed its stack
}
```

:::quiz single
What happens to a function's local variables when it returns?
- [ ] They stay in memory until the program ends
- [ ] The garbage collector frees them later
- [x] Its stack frame is popped, so they cease to exist (values that own heap memory free it first)
- [ ] They are copied to the heap
> Freeing heap memory owned by locals happens automatically at that point: Rust calls their destructors (Module 5).
:::

:::quiz multi
Which statements about the call stack are true?
- [x] Each active call has its own frame with its own copies of its parameters
- [x] Pushing and popping a frame is very cheap
- [ ] The stack can grow as large as the computer's RAM
- [x] A stack overflow in Rust stops the program with an error message instead of silently corrupting memory
> Threads you create can be given a bigger stack with `std::thread::Builder::stack_size`.
:::

:::exercise Count the calls
The naive recursive Fibonacci function calls itself twice per call. Write `fn fib_counted(n: u32, calls: &mut u64) -> u64` that returns the `n`th Fibonacci number (fib(0) = 0, fib(1) = 1) the naive way, and adds 1 to `*calls` every time it's called. `calls: &mut u64` is a **mutable reference**: it lets the function change a variable that belongs to its caller (§4.4); `*calls += 1` increments the caller's counter.
```rust starter
fn fib_counted(n: u32, calls: &mut u64) -> u64 {
    if n < 2 {
        return n as u64;
    }
    *calls += 1;
    fib_counted(n - 1, calls) + fib_counted(n - 2, calls)
}
```
```rust solution
fn fib_counted(n: u32, calls: &mut u64) -> u64 {
    *calls += 1;
    if n < 2 {
        return n as u64;
    }
    fib_counted(n - 1, calls) + fib_counted(n - 2, calls)
}
```
```rust tests
fn main() {
    let mut c = 0;
    check_eq!(fib_counted(0, &mut c), 0);
    check_eq!(c, 1);
    let mut c = 0;
    check_eq!(fib_counted(10, &mut c), 55);
    check_eq!(c, 177);
    let mut c = 0;
    check_eq!(fib_counted(25, &mut c), 75025);
    check_eq!(c, 242785);
    cm::done();
}
```
- **L2** Count **every** call, including the base cases. The starter counted only after the early return, missing all the calls that hit the base case: more than half of them.
- **L3–L5** Base cases: fib(0) = 0 and fib(1) = 1.
- **L6** The same mutable reference is passed on to both recursive calls; each call increments the one counter that lives in the test's frame. The count grows like the Fibonacci numbers themselves — 242 785 calls for n = 25 — which is why naive recursion is hopeless for large n (Module 18 fixes it with dynamic programming).
:::

## 4.3 Recursion

A recursive function calls itself on a smaller problem until it reaches a **base case**. Many problems are naturally recursive: trees, nested structures, divide and conquer, backtracking search.

```rust
fn factorial(n: u64) -> u64 {
    if n == 0 { 1 } else { n * factorial(n - 1) }
}

fn power(base: u64, exp: u32) -> u64 {
    // fast exponentiation: O(log exp) calls instead of O(exp)
    match exp {
        0 => 1,
        e if e % 2 == 0 => {
            let half = power(base, e / 2);
            half * half
        }
        e => base * power(base, e - 1),
    }
}

fn main() {
    println!("10! = {}", factorial(10));
    println!("3^40 = {}", power(3, 40));
}
```

:::figure Recursion unrolls into a stack of frames: factorial(4) is four frames deep before the first one returns
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<defs><marker id="ah41" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="box" x="30" y="150" width="200" height="30" rx="4"/><text x="130" y="170" text-anchor="middle">factorial(4) = 4 × …</text>
<rect class="box" x="30" y="116" width="200" height="30" rx="4"/><text x="130" y="136" text-anchor="middle">factorial(3) = 3 × …</text>
<rect class="box" x="30" y="82" width="200" height="30" rx="4"/><text x="130" y="102" text-anchor="middle">factorial(2) = 2 × …</text>
<rect class="box" x="30" y="48" width="200" height="30" rx="4"/><text x="130" y="68" text-anchor="middle">factorial(1) = 1 × …</text>
<rect class="boxg" x="30" y="14" width="200" height="30" rx="4"/><text x="130" y="34" text-anchor="middle">factorial(0) = 1  (base)</text>
<text x="400" y="34">returns 1</text>
<text x="400" y="68">returns 1 × 1 = 1</text>
<text x="400" y="102">returns 2 × 1 = 2</text>
<text x="400" y="136">returns 3 × 2 = 6</text>
<text x="400" y="170">returns 4 × 6 = 24</text>
</g>
<line class="lnA" x1="240" y1="170" x2="240" y2="30" marker-end="url(#ah41)"/><text x="250" y="100" class="sm t-acc">calls push</text>
<line class="lnA" x1="380" y1="30" x2="380" y2="170" marker-end="url(#ah41)"/><text x="300" y="130" class="sm t-acc">returns pop</text>
</svg>
:::

Rust does **not** guarantee tail-call optimisation, so a recursion that goes a million levels deep will overflow the stack even if the recursive call is the last thing the function does. Recursion depth proportional to the input size (walking a long linked list, say) should be written as a loop; recursion depth proportional to the logarithm of the size (balanced trees, divide and conquer) is fine.

:::quiz single
Why might `fn sum(n: u64) -> u64 { if n == 0 { 0 } else { n + sum(n - 1) } }` crash for `n = 10_000_000`?
- [ ] The result overflows
- [x] It needs ten million stack frames, which overflows the stack
- [ ] Recursion isn't allowed for `u64`
- [ ] It doesn't compile
> Rust has no guaranteed tail-call elimination. A loop, or the formula n(n+1)/2, uses constant stack space.
:::

:::quiz multi
Which recursive algorithms have a depth proportional to log n, and so can't realistically overflow the stack?
- [x] Binary search over a sorted array
- [x] Fast exponentiation by squaring
- [ ] Summing a linked list of n nodes recursively
- [x] Merge sort's recursion
> A linked-list walk recurses once per node: depth n.
:::

:::exercise Towers of Hanoi
Move `n` disks from peg `from` to peg `to` using peg `via`, never placing a larger disk on a smaller one. Write `fn hanoi(n: u32, from: u8, to: u8, via: u8, moves: &mut Vec<(u8, u8)>)` that pushes each move `(from_peg, to_peg)` onto `moves` with `moves.push((a, b))`. The recursive idea: move `n − 1` disks out of the way onto `via`, move the largest disk, then move the `n − 1` disks on top of it.
```rust starter
fn hanoi(n: u32, from: u8, to: u8, via: u8, moves: &mut Vec<(u8, u8)>) {
    if n == 0 {
        return;
    }
    hanoi(n - 1, from, to, via, moves);
    moves.push((from, to));
    hanoi(n - 1, from, to, via, moves);
}
```
```rust solution
fn hanoi(n: u32, from: u8, to: u8, via: u8, moves: &mut Vec<(u8, u8)>) {
    if n == 0 {
        return;
    }
    hanoi(n - 1, from, via, to, moves);
    moves.push((from, to));
    hanoi(n - 1, via, to, from, moves);
}
```
```rust tests
fn valid(n: u32, moves: &[(u8, u8)]) -> bool {
    let mut pegs: Vec<Vec<u32>> = vec![(1..=n).rev().collect(), vec![], vec![]];
    for &(a, b) in moves {
        let Some(d) = pegs[a as usize].pop() else { return false };
        if let Some(&top) = pegs[b as usize].last() { if top < d { return false; } }
        pegs[b as usize].push(d);
    }
    pegs[2].len() == n as usize
}

fn main() {
    let mut m = Vec::new();
    hanoi(1, 0, 2, 1, &mut m);
    check_eq!(m, vec![(0, 2)]);
    let mut m = Vec::new();
    hanoi(3, 0, 2, 1, &mut m);
    check_eq!(m.len(), 7);
    check!(valid(3, &m));
    let mut m = Vec::new();
    hanoi(10, 0, 2, 1, &mut m);
    check_eq!(m.len(), 1023);
    check!(valid(10, &m));
    cm::done();
}
```
- **L2–L4** Base case: no disks, nothing to do.
- **L5** Move the top `n − 1` disks from `from` to `via`, using `to` as the spare. The roles of the pegs rotate: that's the whole trick. The starter kept the same roles, so it put small disks on the target first and the moves were illegal.
- **L6** The largest disk is now alone on `from`; move it to `to`.
- **L7** Move the `n − 1` disks from `via` onto it, using `from` as the spare. The total is 2ⁿ − 1 moves, while the recursion is only `n` frames deep.
:::

## 4.4 Passing values and passing references

Arguments are passed **by value**: the callee gets its own copy (or, for types like `String`, takes ownership — Module 5). Changing a parameter changes only the callee's copy. To let a function modify the caller's variable, pass a **mutable reference**, `&mut x`; the function then writes through it with `*`:

```rust
fn reset_copy(mut x: i32) {          // its own copy, mutable inside the function
    x -= x;
    println!("inside: {x}");
}

fn reset(x: &mut i32) {              // a reference to the caller's variable
    *x = 0;                          // `*` follows the reference
}

fn main() {
    let mut score = 42;
    reset_copy(score);
    println!("after reset_copy: {score}");   // still 42
    reset(&mut score);
    println!("after reset: {score}");        // 0
}
```

:::mem A &mut parameter points into the caller's frame
```rust
fn reset(x: &mut i32) {
    *x = 0;
}

fn main() {
    let mut score = 42;
    reset(&mut score);
}
```
@ 6 | score lives in main's frame
stack main
  score : i32 = 42 *
@ 2 | reset's parameter x is a reference: an address pointing at main's score
stack main
  score : i32 = 42
stack reset
  x : &mut i32 -> main.score *
@ 2 | writing through *x changes main's variable
stack main
  score : i32 = 0 *
stack reset
  x : &mut i32 -> main.score
@ 8 | reset returned; score keeps the new value
stack main
  score : i32 = 0
:::

Unlike a C pointer, a reference can never be null and can never outlive the variable it points to; Module 6 explains the rules that guarantee this, including the central one: while a `&mut` reference exists, nothing else may read or write the variable.

:::quiz single
After `fn f(mut v: i32) { v += 1; }` and `let mut a = 5; f(a);`, what is `a`?
- [x] 5
- [ ] 6
- [ ] 0
- [ ] It doesn't compile
> `f` received a copy. `mut v` only makes the copy changeable inside `f`.
:::

:::quiz multi
Which statements about `&mut` parameters are true?
- [x] The caller must write `&mut x` at the call site, so the mutation is visible when reading the call
- [x] The callee uses `*x` to read or write the value
- [ ] The caller's variable can be declared without `mut`
- [x] A reference can never be null
> You can only take `&mut` of a variable declared `mut`.
:::

:::exercise Sort three values in place
Write `fn sort3(a: &mut i32, b: &mut i32, c: &mut i32)` that rearranges the three caller variables so that `*a <= *b <= *c`. Use `std::mem::swap(x, y)`, which swaps the values behind two mutable references.
```rust starter
fn sort3(a: &mut i32, b: &mut i32, c: &mut i32) {
    if *a > *b {
        std::mem::swap(a, b);
    }
    if *b > *c {
        std::mem::swap(b, c);
    }
}
```
```rust solution
fn sort3(a: &mut i32, b: &mut i32, c: &mut i32) {
    if *a > *b {
        std::mem::swap(a, b);
    }
    if *b > *c {
        std::mem::swap(b, c);
    }
    if *a > *b {
        std::mem::swap(a, b);
    }
}
```
```rust tests
fn sorted(mut x: i32, mut y: i32, mut z: i32) -> (i32, i32, i32) {
    sort3(&mut x, &mut y, &mut z);
    (x, y, z)
}

fn main() {
    check_eq!(sorted(1, 2, 3), (1, 2, 3));
    check_eq!(sorted(3, 2, 1), (1, 2, 3));
    check_eq!(sorted(2, 3, 1), (1, 2, 3));
    check_eq!(sorted(3, 1, 2), (1, 2, 3));
    check_eq!(sorted(5, 5, -1), (-1, 5, 5));
    cm::done();
}
```
- **L2–L7** Two compare-and-swap steps move the largest value to `c`, like one pass of bubble sort.
- **L8–L10** But the smallest value may now sit in `b`: for `(2, 3, 1)` the first two steps give `(2, 1, 3)`. A third comparison fixes the first pair. The starter stopped after two. Three compare-and-swaps is the minimum *sorting network* for three elements.
:::

## 4.5 Functions as values

A function's name can be used as a value of a **function-pointer type**, written like `fn(f64) -> f64`. That lets you pass behaviour into other functions. (Closures, functions that capture variables, come in Module 14.)

```rust
fn double(x: i64) -> i64 { x * 2 }
fn square(x: i64) -> i64 { x * x }

fn apply_twice(f: fn(i64) -> i64, x: i64) -> i64 {
    f(f(x))
}

fn main() {
    let ops: [(&str, fn(i64) -> i64); 2] = [("double", double), ("square", square)];
    for (name, op) in ops {
        println!("{name} twice of 3 = {}", apply_twice(op, 3));
    }
    println!("{}", std::mem::size_of::<fn(i64) -> i64>());   // a function pointer is one address
}
```

Functions can also be nested inside other functions (visible only there), and a **`const fn`** can be evaluated at compile time to initialise constants:

```rust
const fn kib(n: usize) -> usize { n * 1024 }
const BUFFER: usize = kib(64);       // computed by the compiler

fn main() {
    fn helper(x: usize) -> usize { x / 2 }   // a nested function
    println!("{BUFFER} {}", helper(BUFFER));
}
```

:::quiz single
What is the type of `square` in `fn square(x: i64) -> i64`, when used as a value?
- [ ] `i64`
- [x] It can be used as `fn(i64) -> i64`, a function pointer
- [ ] `&str`
- [ ] Functions can't be values
> Strictly, each function has its own unique zero-sized type, which converts automatically to the function-pointer type.
:::

:::quiz multi
Which statements are true?
- [x] Functions can be stored in arrays and passed as arguments
- [x] A `const fn` can be called to initialise a `const`
- [x] Functions can be defined inside other functions
- [ ] A function pointer can capture local variables
> Capturing requires a closure (Module 14).
:::

:::exercise Numerical integration
Write `fn integrate(f: fn(f64) -> f64, a: f64, b: f64, n: u32) -> f64` using the **trapezoidal rule**: split `[a, b]` into `n` equal slices of width `h = (b − a) / n` and add up the trapezoids, `h × (f(x_i) + f(x_{i+1})) / 2`. Compute each `x_i` as `a + i × h` (not by repeated addition, which accumulates rounding error).
```rust starter
fn integrate(f: fn(f64) -> f64, a: f64, b: f64, n: u32) -> f64 {
    let h = (b - a) / n as f64;
    let mut total = 0.0;
    for i in 0..n {
        total += h * f(a + i as f64 * h);
    }
    total
}
```
```rust solution
fn integrate(f: fn(f64) -> f64, a: f64, b: f64, n: u32) -> f64 {
    let h = (b - a) / n as f64;
    let mut total = 0.0;
    for i in 0..n {
        let x0 = a + i as f64 * h;
        let x1 = a + (i + 1) as f64 * h;
        total += h * (f(x0) + f(x1)) / 2.0;
    }
    total
}
```
```rust tests
fn line(x: f64) -> f64 { 2.0 * x + 1.0 }
fn parabola(x: f64) -> f64 { x * x }

fn main() {
    check_approx!(integrate(line, 0.0, 1.0, 1), 2.0, 1e-12);
    check_approx!(integrate(parabola, 0.0, 3.0, 1000), 9.0, 1e-4);
    check_approx!(integrate(f64::sin, 0.0, std::f64::consts::PI, 1000), 2.0, 1e-5);
    check_approx!(integrate(f64::exp, 0.0, 1.0, 100), std::f64::consts::E - 1.0, 1e-4);
    cm::done();
}
```
- **L2** The width of each slice. The `n as f64` conversion is required: Rust won't divide an `f64` by a `u32`.
- **L5–L6** Compute both ends of slice `i` from `a` directly, so rounding errors don't accumulate over thousands of steps.
- **L7** The area of one trapezoid. The starter used only the left end (`h × f(x_i)`), the less accurate *rectangle rule*: it got 1.0 instead of 2.0 for the line with one slice, and its error shrinks only like 1/n instead of 1/n².
- Tests: `f64::sin` and `f64::exp` are ordinary functions too, so they can be passed directly as `fn(f64) -> f64`.
:::

## 4.6 The rest of memory: code, constants, heap and pages

The stack is only one region of a program's memory. Here is the whole picture for a typical 64-bit Linux program:

| Region | What lives there | Lifetime |
|---|---|---|
| Code | the machine instructions of your functions | whole program |
| Constants and statics | string literals, `static` items | whole program |
| Heap | `String`, `Vec` and `Box` contents | until the owner is dropped |
| Stack | parameters and local variables | until the function returns |

Print some addresses and you can see the regions, each in its own neighbourhood. The numbers change on every run, because the system places the regions at random for security:

```rust
static GREETING: &str = "hello";

fn main() {
    let local = 7;
    let boxed = Box::new(7);
    println!("code     {:p}", main as *const ());
    println!("constant {:p}", GREETING.as_ptr());
    println!("heap     {:p}", &*boxed);
    println!("stack    {:p}", &local);
}
```

**These addresses aren't real hardware addresses.** Each program sees its own private range, called **virtual memory**. The processor translates every address with a table that the operating system maintains. It works in **pages**, usually of 4096 bytes: the lower 12 bits of the address (the offset inside the page) stay as they are, and the rest (the page number) is looked up.

This has practical consequences:

- Two programs can use the same address without touching each other's data.
- A page that isn't in the table causes a **segmentation fault**. Safe Rust never gets there, except that a stack overflow hits a deliberately missing "guard page" and Rust reports it.
- Memory you've allocated but never touched may cost nothing yet: the system supplies the page at the first write.

:::quiz multi
Which of these live on the heap?
- [x] The characters of a `String` you built with `push_str`
- [ ] The string literal `"hello"`
- [ ] The pointer, length and capacity of a local `String`
- [x] The elements of a `Vec`
> A literal is stored with the program. The three-word handle of a `String` is a local variable, so it's on the stack.
:::

:::exercise Translate an address
Be the processor. Write `fn translate(table: &[Option<u64>], addr: u64) -> Option<u64>`. The page size is 4096. `table[p]` holds the physical frame number of page `p`, or `None` if it isn't mapped. Return the physical address, or `None` for a page fault (including a page beyond the table).
```rust starter
fn translate(table: &[Option<u64>], addr: u64) -> Option<u64> {
    table[0].map(|frame| frame * 4096 + addr)
}
```
```rust solution
fn translate(table: &[Option<u64>], addr: u64) -> Option<u64> {
    let page = (addr / 4096) as usize;
    let offset = addr % 4096;
    let frame = (*table.get(page)?)?;
    Some(frame * 4096 + offset)
}
```
```rust tests
fn main() {
    let table = [Some(5), None, Some(1)];
    check_eq!(translate(&table, 0), Some(20480));
    check_eq!(translate(&table, 4095), Some(24575));
    check_eq!(translate(&table, 4096), None);
    check_eq!(translate(&table, 8200), Some(4104));
    check_eq!(translate(&table, 1 << 40), None);
    cm::done();
}
```
- **L2–L3** Split the address. Because 4096 is 2¹², hardware does this by just separating the bits.
- **L4** Two things can fail: the page is beyond the table (`get` gives `None`), or the entry is empty. Each `?` returns early for one of them.
- **L5** The offset travels unchanged into the new frame.
:::

## This module on one page

- Parameters and results need types. The body's last expression is the result.
- Each call gets a stack frame, and the frame disappears on return.
- Stack values need a size known at compile time.
- Recursion needs a base case, and each level costs a frame.
- Function parameters are copies or moves: changing them doesn't change the caller's variable.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Deep recursion on big input | a loop, or your own `Vec` as a stack |
| A huge local array | `vec![0; n]` on the heap |
| Returning a reference to a local | return the value itself |

## Module project: a backtracking Sudoku solver

**Goal.** Solve Sudoku puzzles with **recursive backtracking**: find an empty cell, try each digit that doesn't conflict with its row, column or 3 × 3 box, recurse, and undo the choice if the recursion fails. The board is a `[[u8; 9]; 9]` (0 = empty) passed by `&mut` reference so every level of the recursion works on the same board. Count the guesses to see how much work the search does, and print the board before and after.

:::answer Full solution with line-by-line explanation
```rust
type Board = [[u8; 9]; 9];

fn can_place(b: &Board, r: usize, c: usize, d: u8) -> bool {
    for i in 0..9 {
        if b[r][i] == d || b[i][c] == d {
            return false;
        }
    }
    let (br, bc) = (r / 3 * 3, c / 3 * 3);
    for rr in br..br + 3 {
        for cc in bc..bc + 3 {
            if b[rr][cc] == d {
                return false;
            }
        }
    }
    true
}

fn find_empty(b: &Board) -> Option<(usize, usize)> {
    for r in 0..9 {
        for c in 0..9 {
            if b[r][c] == 0 {
                return Some((r, c));
            }
        }
    }
    None
}

fn solve(b: &mut Board, guesses: &mut u64) -> bool {
    let Some((r, c)) = find_empty(b) else {
        return true;
    };
    for d in 1..=9 {
        if can_place(b, r, c, d) {
            b[r][c] = d;
            *guesses += 1;
            if solve(b, guesses) {
                return true;
            }
            b[r][c] = 0;
        }
    }
    false
}

fn show(b: &Board) {
    for (r, row) in b.iter().enumerate() {
        if r % 3 == 0 {
            println!("+-------+-------+-------+");
        }
        let mut line = String::new();
        for (c, &d) in row.iter().enumerate() {
            if c % 3 == 0 {
                line.push_str("| ");
            }
            line.push(if d == 0 { '.' } else { (b'0' + d) as char });
            line.push(' ');
        }
        println!("{line}|");
    }
    println!("+-------+-------+-------+");
}

fn parse(rows: [&str; 9]) -> Board {
    let mut b = [[0u8; 9]; 9];
    for (r, text) in rows.iter().enumerate() {
        for (c, ch) in text.chars().enumerate() {
            b[r][c] = ch.to_digit(10).unwrap_or(0) as u8;
        }
    }
    b
}

fn main() {
    let mut board = parse([
        "53..7....", "6..195...", ".98....6.",
        "8...6...3", "4..8.3..1", "7...2...6",
        ".6....28.", "...419..5", "....8..79",
    ]);
    show(&board);
    let mut guesses = 0;
    if solve(&mut board, &mut guesses) {
        println!("solved with {guesses} placements:");
        show(&board);
    } else {
        println!("no solution");
    }
}
```
- **L1** A type alias keeps the signatures readable.
- **L3–L18** A digit is allowed if it's not already in the row, the column or the 3 × 3 box. `r / 3 * 3` rounds down to the box's first row (integer division truncates).
- **L20–L29** The first empty cell, or `None` if the board is full. Returning from inside nested loops is the simplest way out of both.
- **L31–L34** `let … else` (Module 9): if there is no empty cell, the board is complete — the base case of the recursion.
- **L35–L44** Try each digit. A legal digit is written into the shared board and the rest of the puzzle is solved recursively. If that fails, the digit is **undone** (`b[r][c] = 0`) before trying the next one. This undo is what makes backtracking work with a single board: every level restores what it changed.
- **L45** No digit works: report failure so the caller backtracks.
- **L48–L64** Printing with box separators. `(b'0' + d) as char` turns the digit 7 into the character `'7'`. `String::new()`, `push` and `push_str` build a line of text (Module 7).
- **L66–L74** Parsing nine rows of text; `to_digit(10)` returns `None` for `.`, which `unwrap_or(0)` turns into an empty cell.
- **L77–L81** A classic puzzle (from Wikipedia's Sudoku article).
- **L83–L89** The recursion is at most 81 frames deep (one per empty cell), so the stack is never at risk, while the search itself may try thousands of placements.

Output:

```text
+-------+-------+-------+
| 5 3 . | . 7 . | . . . |
| 6 . . | 1 9 5 | . . . |
| . 9 8 | . . . | . 6 . |
+-------+-------+-------+
| 8 . . | . 6 . | . . 3 |
| 4 . . | 8 . 3 | . . 1 |
| 7 . . | . 2 . | . . 6 |
+-------+-------+-------+
| . 6 . | . . . | 2 8 . |
| . . . | 4 1 9 | . . 5 |
| . . . | . 8 . | . 7 9 |
+-------+-------+-------+
solved with 4208 placements:
+-------+-------+-------+
| 5 3 4 | 6 7 8 | 9 1 2 |
| 6 7 2 | 1 9 5 | 3 4 8 |
| 1 9 8 | 3 4 2 | 5 6 7 |
+-------+-------+-------+
| 8 5 9 | 7 6 1 | 4 2 3 |
| 4 2 6 | 8 5 3 | 7 9 1 |
| 7 1 3 | 9 2 4 | 8 5 6 |
+-------+-------+-------+
| 9 6 1 | 5 3 7 | 2 8 4 |
| 2 8 7 | 4 1 9 | 6 3 5 |
| 3 4 5 | 2 8 6 | 1 7 9 |
+-------+-------+-------+
```

**Extensions.** Choose the empty cell with the fewest legal digits first (the "minimum remaining values" heuristic) and watch the guess count drop; count all solutions instead of stopping at the first.
:::

## Five books, one chapter

:::merge
all: A call pushes a frame, a return pops it. Ownership (the next module) is built on that picture.
trpl | teaches the syntax of functions, and meets the stack when it explains ownership.
progrust | treats calls as one more kind of expression.
inaction | devotes a chapter to memory: stack, heap, and the operating system's virtual addresses (section 4.6 here).
differ: Only *Rust in Action* looks below the language at how the system provides memory. If you like that view, read its sixth chapter now.
:::

**Further reading on this topic**

:::books
rbe | Functions | Methods, closures and functions as parameters
perfbook | Heap Allocations | Why the heap costs more than the stack
:::
