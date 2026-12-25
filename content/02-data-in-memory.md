---
title: Data in Memory: Variables, Integers, Floats, Characters, Tuples and Arrays
part: Part I · Foundations
focus: ★★☆ Core
time: 10 h
summary: How Rust stores data. Variables, mutability, shadowing, constants and statics; the integer types, two's complement and Rust's explicit overflow handling (checked, wrapping, saturating); IEEE-754 floating point and its traps; bool, char and Unicode scalar values; conversions with as, From and TryFrom; tuples and arrays and their exact layout in memory. Project: a number inspector that prints the bits and bytes of any value.
tag: Every value is a pattern of bits. Learn which patterns Rust offers and what they cost.
first: 1,2,4,5
---

Every value in a running program is a pattern of bits at some address. Rust lets you choose those patterns precisely: an `i8` is exactly one byte, an array of four `u32`s is exactly sixteen bytes, back to back, with no hidden header. This module covers the **scalar** types (one value each) and the two built-in **compound** types (tuples and arrays). All of them are fixed-size and live wherever their variable lives — usually on the stack.

:::start
plain: Memory is a long row of numbered boxes, one byte each. A type says how many boxes a value fills and how to read them. The same four boxes can hold a whole number, a decimal number or a letter.
can: choose a suitable integer or float type
can: predict overflow, rounding and conversion
can: say how many bytes an array or a tuple takes
words: byte, two's complement, overflow, mantissa, endianness, tuple, array, shadowing
:::

## 2.1 Variables, mutability, shadowing and constants

```rust
const MAX_PLAYERS: u32 = 8;          // compile-time constant, inlined wherever it's used
static GREETING: &str = "welcome";   // a single value at a fixed address for the whole run

fn main() {
    let x = 5;                       // immutable binding
    let mut y = 10;                  // mutable binding
    y += x;

    let spaces = "   ";              // shadowing: a NEW variable with the same name…
    let spaces = spaces.len();       // …which may even have a different type
    {
        let x = x * 100;             // shadows x only inside this block
        println!("inner x = {x}");
    }
    println!("x = {x}, y = {y}, spaces = {spaces}, max = {MAX_PLAYERS}, {GREETING}");
}
```

- **`let`** binds a name to a value. Immutable by default: the compiler rejects any later assignment. Immutability is the default because most variables never change, and code is easier to reason about when you can see at a glance which ones do.
- **`let mut`** allows reassignment and changes in place.
- **Shadowing** declares a *new* variable that hides an old one. Unlike `mut`, the new variable can have a different type, and the old value is untouched (it may still be in use by something that borrowed it). Shadowing is idiomatic for transformations: `let input = input.trim();`.
- **`const`** values are computed at compile time and copied into each use. Names are `SCREAMING_SNAKE_CASE`, and the type is mandatory.
- **`static`** items have one fixed address for the entire run. A `static mut` can only be touched in `unsafe` code, because two threads could otherwise change it at the same time (Module 20).

:::mem Shadowing creates a new variable; mut changes the existing one
```rust
fn main() {
    let x = 5;
    let mut y = 10;
    y += x;
    let x = x * 2;
    let x = "now text";
}
```
@ 2 | x is bound to 5
stack main
  x : i32 = 5 *
@ 3 | y is mutable
stack main
  x : i32 = 5
  y : i32 = 10 *
@ 4 | y changes in place
stack main
  x : i32 = 5
  y : i32 = 15 *
@ 5 | a second variable also named x; the first one still exists but can no longer be named
stack main
  x [hidden] : i32 = 5
  y : i32 = 15
  x : i32 = 10 *
@ 6 | shadowing can even change the type: x is now a string slice
stack main
  x [hidden] : i32 = 5
  y : i32 = 15
  x [hidden] : i32 = 10
  x : &str = "now text" *
:::

:::quiz single
What is the key difference between `let mut x` and shadowing with a second `let x`?
- [ ] There is none
- [x] Shadowing creates a new variable, which may have a different type; `mut` lets the same variable change, keeping its type
- [ ] `mut` creates a new variable
- [ ] Shadowing is only allowed inside loops
> `let mut s = "abc"; s = s.len();` is a type error, while `let s = "abc"; let s = s.len();` is fine.
:::

:::quiz multi
Which statements about `const` and `static` are true?
- [x] A `const` must have an explicit type
- [x] A `static` has a single fixed address for the whole program run
- [x] Modifying a `static mut` requires `unsafe`
- [ ] `const` values are computed when the program starts
> Constants are evaluated by the compiler; the program contains the finished value.
:::

:::exercise Clean up user input with shadowing
Write `fn parse_percent(s: &str) -> u8` that turns user input such as `" 42% "` into a number from 0 to 100: trim surrounding whitespace (`s.trim()`), remove one trailing `%` if present (`s.strip_suffix('%').unwrap_or(s)`), parse as an `i32` (`s.parse::<i32>()`, using 0 if parsing fails: `.unwrap_or(0)`), clamp to 0–100 (`n.clamp(0, 100)`), and return it as a `u8`. Use shadowing so that every step reuses the name `s`.
```rust starter
fn parse_percent(s: &str) -> u8 {
    let n = s.parse::<i32>().unwrap_or(0);
    n as u8
}
```
```rust solution
fn parse_percent(s: &str) -> u8 {
    let s = s.trim();
    let s = s.strip_suffix('%').unwrap_or(s);
    let s = s.parse::<i32>().unwrap_or(0);
    let s = s.clamp(0, 100);
    s as u8
}
```
```rust tests
fn main() {
    check_eq!(parse_percent("42"), 42);
    check_eq!(parse_percent(" 42% "), 42);
    check_eq!(parse_percent("100%"), 100);
    check_eq!(parse_percent("250"), 100);
    check_eq!(parse_percent("-7%"), 0);
    check_eq!(parse_percent("abc"), 0);
    check_eq!(parse_percent("300%"), 100);
    cm::done();
}
```
- **L2** The first shadow removes whitespace. `trim` returns a view into the original text; nothing is copied.
- **L3** `strip_suffix('%')` returns `Some(rest)` if the text ends with `%`, otherwise `None`; `unwrap_or(s)` falls back to the unchanged text.
- **L4** The third `s` has a different type, `i32`. That's legal with shadowing and impossible with `mut`.
- **L5–L6** Clamp to the valid range, so the final `as u8` conversion can't wrap. The starter converted `250` with `as u8` directly, which is fine, but `300` became `44` (300 − 256) and `-7` became `249`: `as` between integer types keeps only the low bits (§2.4).
:::

## 2.2 Integers and overflow

| Bits | Signed | Range | Unsigned | Range |
|---|---|---|---|---|
| 8 | `i8` | −128 … 127 | `u8` | 0 … 255 |
| 16 | `i16` | −32 768 … 32 767 | `u16` | 0 … 65 535 |
| 32 | `i32` (the default) | ≈ ±2.1 × 10⁹ | `u32` | 0 … ≈ 4.3 × 10⁹ |
| 64 | `i64` | ≈ ±9.2 × 10¹⁸ | `u64` | 0 … ≈ 1.8 × 10¹⁹ |
| 128 | `i128` | ≈ ±1.7 × 10³⁸ | `u128` | 0 … ≈ 3.4 × 10³⁸ |
| pointer-sized | `isize` | | `usize` | used for indices and lengths |

Signed integers use **two's complement**: the top bit has a negative weight. Flip bits below to see how one byte reads as both `u8` and `i8`:

:::widget intbits bits=8 value=200
:::

Literals can be written as `1_000_000`, `0xff`, `0o17`, `0b1010_1010`, or `b'A'` (a `u8`), and can carry their type as a suffix: `255u8`, `3_i64`.

### Overflow is never silent by accident

In C, signed overflow is undefined behaviour. In Rust it is always defined, and you choose what you want:

| Method | `250u8 + 10` gives | Use when |
|---|---|---|
| `a + b` | **panic** in debug builds; wraps to 4 in release | overflow would be a bug |
| `a.checked_add(b)` | `None` | overflow is possible and must be handled |
| `a.wrapping_add(b)` | `4` (mod 256) | hashes, checksums, random number generators |
| `a.saturating_add(b)` | `255` (clamped) | audio, colours, counters with a cap |
| `a.overflowing_add(b)` | `(4, true)` | you need both the result and the flag |

```rust panic
fn main() {
    let level: u8 = "250".parse().unwrap();   // a value known only at run time
    println!("checked:    {:?}", level.checked_add(10));
    println!("wrapping:   {}", level.wrapping_add(10));
    println!("saturating: {}", level.saturating_add(10));
    println!("overflowing:{:?}", level.overflowing_add(10));
    let boom = level + 10;           // debug build: panic, "attempt to add with overflow"
    println!("{boom}");
}
```

If the operands are constants, the compiler sees the overflow coming and refuses to compile (`250u8 + 10` is error *this arithmetic operation will overflow*); that's why the example reads the value at run time.

Integer division truncates towards zero (`-7 / 2 == -3`), and `%` takes the sign of the left operand (`-7 % 3 == -1`). For a remainder that is always non-negative — what you want for wrapping indices — use `(-7i32).rem_euclid(3) == 2`. Dividing by zero always panics.

:::quiz single
In a debug build, what happens when `let x: i32 = i32::MAX; let y = x + 1;` runs?
- [ ] `y` becomes `i32::MIN`
- [x] The program panics with "attempt to add with overflow"
- [ ] Undefined behaviour
- [ ] It doesn't compile
> In release builds it wraps to `i32::MIN`. If you *want* wrapping, say so with `wrapping_add`, and the behaviour is the same in every build.
:::

:::quiz multi
Which expressions have the value 255 (as a `u8`)?
- [x] `250u8.saturating_add(10)`
- [x] `u8::MAX`
- [ ] `250u8.wrapping_add(10)`
- [x] `0xFFu8`
> `wrapping_add` gives 4: (250 + 10) mod 256.
:::

:::exercise The average of many bytes
Write `fn average(values: &[u8]) -> u8` that returns the average of the values, rounded down, or 0 for an empty input. `values` is a *slice* of bytes (Module 7); `values.len()` is how many there are and `values[i]` is the i-th one. A sum of many `u8`s doesn't fit in a `u8`: accumulate in a wider type.
```rust starter
fn average(values: &[u8]) -> u8 {
    let mut sum: u8 = 0;
    for i in 0..values.len() {
        sum += values[i];
    }
    sum / values.len() as u8
}
```
```rust solution
fn average(values: &[u8]) -> u8 {
    if values.is_empty() {
        return 0;
    }
    let mut sum: u64 = 0;
    for i in 0..values.len() {
        sum += values[i] as u64;
    }
    (sum / values.len() as u64) as u8
}
```
```rust tests
fn main() {
    check_eq!(average(&[10, 20, 30]), 20);
    check_eq!(average(&[200, 250, 255]), 235);
    check_eq!(average(&[]), 0);
    check_eq!(average(&[255; 1000]), 255);
    check_eq!(average(&[1, 2]), 1);
    cm::done();
}
```
- **L2–L4** An empty slice would mean dividing by zero, which panics; handle it first. `return` exits early.
- **L5** `u64` can hold the sum of more than 72 quadrillion bytes, far more than any input.
- **L6–L8** Each byte is widened with `as u64` before it's added; Rust never mixes integer types implicitly. The starter summed in a `u8`, which panicked as soon as the sum passed 255.
- **L9** The average of `u8` values always fits in a `u8`, so this final `as` can't lose information. The starter's `values.len() as u8` was also wrong: a length of 1000 becomes 232.
:::

## 2.3 Floating point

`f64` (the default) and `f32` follow the IEEE-754 standard: a sign bit, an exponent and a fraction (mantissa), so a float stores values like *1.fraction × 2^exponent*. Type a number and look at its bits:

:::widget floatbits value=0.1
:::

Consequences every programmer must know:

- **Most decimals are inexact.** 0.1 has no finite binary representation, so `0.1 + 0.2 == 0.3` is `false`. Compare with a tolerance, or use integers (cents, millimetres) for exact quantities.
- **Special values.** `1.0 / 0.0` is `inf`, `0.0 / 0.0` is `NaN` ("not a number"). Float division by zero doesn't panic.
- **NaN is not equal to anything, including itself.** That's why `f64` implements `PartialEq` and `PartialOrd`, but not `Eq` and `Ord`: you can't use `sort()` on a `Vec<f64>`, or floats as `HashMap` keys. Use `v.sort_by(|a, b| a.total_cmp(b))`.
- **Precision is relative.** An `f64` has about 15–17 significant decimal digits; an `f32`, about 7. Integers above 2⁵³ can't all be represented in an `f64`.

```rust
fn main() {
    let a: f64 = 0.1 + 0.2;
    println!("0.1 + 0.2 = {a:.20}");
    println!("equal to 0.3? {}", a == 0.3);
    println!("close to 0.3? {}", (a - 0.3).abs() < 1e-12);
    let nan = f64::NAN;
    println!("NaN == NaN? {}   is_nan? {}", nan == nan, nan.is_nan());
    println!("1/0 = {}, -1/0 = {}", 1.0_f64 / 0.0, -1.0_f64 / 0.0);
    let mut v: Vec<f64> = vec![2.5, -1.0, 9.75, 0.0];
    v.sort_by(|x, y| x.total_cmp(y));
    println!("sorted: {v:?}");
    println!("2^53 + 1 as f64 = {}", (2_i64.pow(53) + 1) as f64);
}
```

:::quiz single
Why can't you call `.sort()` on a `Vec<f64>`?
- [ ] Floats can't be compared
- [x] `f64` doesn't implement the total order `Ord`, because NaN isn't comparable to anything
- [ ] Vectors of floats are immutable
- [ ] Sorting floats is too slow
> `total_cmp` defines an order for every float, including NaN and −0.0, following the IEEE-754 "totalOrder" rule.
:::

:::quiz multi
Which statements about `f64` are true?
- [x] `0.0 / 0.0` evaluates to NaN without panicking
- [x] `f64::NAN == f64::NAN` is `false`
- [ ] Every integer from `i64` can be represented exactly
- [x] `0.1 + 0.2 != 0.3`
> Only integers up to 2⁵³ in magnitude are guaranteed to be exact in an `f64`.
:::

:::exercise Take a float apart
Write `fn float_parts(x: f32) -> (u32, i32, u32)` returning the **sign bit**, the **unbiased exponent** and the **23-bit fraction** of an `f32`. Get the raw bits with `x.to_bits()` (a `u32`): bit 31 is the sign, bits 23–30 the exponent field, bits 0–22 the fraction. The unbiased exponent is the exponent field minus 127.
```rust starter
fn float_parts(x: f32) -> (u32, i32, u32) {
    let bits = x.to_bits();
    (bits >> 31, (bits >> 23) as i32, bits)
}
```
```rust solution
fn float_parts(x: f32) -> (u32, i32, u32) {
    let bits = x.to_bits();
    let sign = bits >> 31;
    let exponent = ((bits >> 23) & 0xFF) as i32 - 127;
    let fraction = bits & 0x7F_FFFF;
    (sign, exponent, fraction)
}
```
```rust tests
fn main() {
    check_eq!(float_parts(1.0), (0, 0, 0));
    check_eq!(float_parts(-6.5), (1, 2, 0x50_0000));
    check_eq!(float_parts(0.1), (0, -4, 0x4C_CCCD));
    check_eq!(float_parts(0.0), (0, -127, 0));
    check_eq!(float_parts(f32::MAX), (0, 127, 0x7F_FFFF));
    cm::done();
}
```
- **L2** `to_bits` reinterprets the four bytes of the float as an integer; no conversion of the value happens.
- **L3** Shifting right by 31 leaves only the top bit: 1 for negative numbers.
- **L4** Shift the exponent field down and mask with `0xFF` to drop the sign bit (the starter forgot the mask, so negative numbers got an exponent above 255). Then subtract the bias, 127: −6.5 = −1.625 × 2², so its exponent is 2.
- **L5** The low 23 bits are the fraction: `0x7F_FFFF` is 23 one-bits. For 1.0 the fraction is 0 (the leading 1 is implicit); for 0.1 it's the repeating pattern 1001 1001 1100…, rounded at the last bit.
:::

## 2.4 bool, char and conversions

- **`bool`** is one byte holding `true` or `false`. Conditions must be `bool`: Rust has no "truthy" integers, so `if count { … }` is a compile error.
- **`char`** is a **Unicode scalar value**, 4 bytes, written in single quotes: `'a'`, `'ß'`, `'中'`, `'🦀'`. Any code point from U+0000 to U+10FFFF except the surrogate range is valid. A `char` is *not* a byte: text in a `String` is stored as UTF-8, where one `char` takes 1 to 4 bytes (Module 7).

```rust
fn main() {
    let crab = '🦀';
    println!("{crab} is U+{:X}, {} bytes as a char, {} bytes in UTF-8",
             crab as u32, std::mem::size_of::<char>(), crab.len_utf8());
    for c in ['a', 'Z', '7', ' ', 'é'] {
        println!("{c:?}: alphabetic={} numeric={} uppercase={} -> {}",
                 c.is_alphabetic(), c.is_numeric(), c.is_uppercase(), c.to_ascii_uppercase());
    }
    println!("{:?} {:?}", char::from_u32(0x41), char::from_u32(0xD800));
    println!("'7' as digit: {:?}", '7'.to_digit(10));
}
```

### Converting between types

Rust **never converts numbers implicitly**: `let x: u64 = some_u32;` is an error. You choose how to convert:

| Conversion | Behaviour | Example |
|---|---|---|
| `x as T` between integers | keeps the low bits (truncates or sign-extends) | `300_i32 as u8 == 44`, `-1_i8 as u8 == 255` |
| `x as T` float → integer | rounds toward zero, **saturates** at the limits, NaN → 0 | `3.9_f64 as i32 == 3`, `1e10 as i32 == i32::MAX` |
| `x as T` integer → float | nearest representable value | `u64::MAX as f32` |
| `T::from(x)` / `x.into()` | only **lossless** conversions exist | `u64::from(5u32)`, `f64::from(1.5f32)` |
| `T::try_from(x)` | checked: returns `Result` | `u8::try_from(300) == Err(..)` |
| `u8 as char`, `char as u32` | allowed (always valid) | `65u8 as char == 'A'` |

Prefer `From`/`TryFrom`: if a conversion compiles with `from`, it can't lose information, and `try_from` forces you to handle the case where it would.

:::quiz single
What is `-1i32 as u32`?
- [ ] 0
- [ ] 1
- [x] 4294967295 (`u32::MAX`), because the bits are kept unchanged
- [ ] A compile error
> `as` reinterprets the two's-complement bit pattern. `u32::try_from(-1i32)` returns an error instead.
:::

:::quiz multi
Which conversions compile?
- [x] `let a: u64 = u64::from(7u32);`
- [ ] `let b: u8 = u8::from(300u32);`
- [x] `let c = 'A' as u32;`
- [x] `let d = u8::try_from(300u32);`
> There is no `From<u32> for u8`, because not every `u32` fits. `try_from` exists and returns a `Result`.
:::

:::exercise A Caesar cipher
Write `fn shift_letter(c: char, k: u8) -> char` that shifts ASCII letters forward by `k` places in the alphabet, wrapping around (`'z'` shifted by 1 is `'a'`) and preserving case. All other characters, including non-ASCII letters, are returned unchanged. `k` may be larger than 26.
```rust starter
fn shift_letter(c: char, k: u8) -> char {
    (c as u8 + k) as char
}
```
```rust solution
fn shift_letter(c: char, k: u8) -> char {
    let base = if c.is_ascii_lowercase() {
        b'a'
    } else if c.is_ascii_uppercase() {
        b'A'
    } else {
        return c;
    };
    let offset = (c as u8 - base + k % 26) % 26;
    (base + offset) as char
}
```
```rust tests
fn main() {
    check_eq!(shift_letter('a', 1), 'b');
    check_eq!(shift_letter('z', 1), 'a');
    check_eq!(shift_letter('Y', 3), 'B');
    check_eq!(shift_letter('m', 26), 'm');
    check_eq!(shift_letter('c', 255), 'x');
    check_eq!(shift_letter('!', 5), '!');
    check_eq!(shift_letter('é', 5), 'é');
    cm::done();
}
```
- **L2–L8** Choose the base letter for the case. `b'a'` is the byte 97. `if` is an expression, so its value initialises `base`; the `else` branch leaves the whole function early with `return c`, and since `return` never produces a value, the types still match. The starter shifted every character, so `'!'` changed, and for `'é'` the `as u8` cast simply kept the low byte of its code point.
- **L9** `c as u8 - base` is the letter's position, 0–25. Reducing `k` with `% 26` first keeps the sum at most 25 + 25 = 50, so it can't overflow a `u8`; the starter's `c as u8 + k` panicked for `('c', 255)`. The final `% 26` wraps past `z`.
- **L10** Turn the position back into a letter; `u8 as char` is always allowed.
:::

## 2.5 Tuples and arrays

A **tuple** groups a fixed number of values of possibly different types: `(i32, f64, char)`. Access fields with `.0`, `.1`, … or destructure with a pattern. The empty tuple `()`, called **unit**, is the value of expressions that produce nothing.

An **array** `[T; N]` holds exactly `N` values of one type, contiguously. `N` is part of the type: `[i32; 3]` and `[i32; 4]` are different types. Arrays live where their variable lives (usually the stack); a growable list on the heap is a `Vec<T>` (Module 12).

:::cells
i32 primes[5] = 2 3 5 7 11
base=0x7ffc2010
hl=2
caption: `let primes: [i32; 5]` in memory: five 4-byte elements back to back, 20 bytes in total, no header. `primes[2]` is at base + 2 × 4. The length (5) is part of the type, so it isn't stored anywhere.
:::

```rust panic
fn main() {
    let point = (3, -2.5, 'p');
    let (x, y, label) = point;                 // destructuring
    println!("{label}: x = {}, y = {}", x, y);
    println!("second field = {}", point.1);

    let primes = [2, 3, 5, 7, 11];
    let zeros = [0u8; 16];                     // 16 zero bytes
    let grid = [[0; 3]; 2];                    // 2 rows × 3 columns
    println!("{} primes, first {}, last {}", primes.len(), primes[0], primes[primes.len() - 1]);
    println!("sizes: primes {} B, zeros {} B, grid {} B, point {} B",
             std::mem::size_of_val(&primes), std::mem::size_of_val(&zeros),
             std::mem::size_of_val(&grid), std::mem::size_of_val(&point));

    let i = primes.len() + 2;                  // an index computed at run time
    println!("{}", primes[i]);                 // out of bounds: PANIC, never a silent read
}
```

Every array index is **bounds-checked**. Reading `primes[7]` panics with "index out of bounds: the len is 5 but the index is 7" instead of reading whatever memory lies beyond the array, as C would. (When the compiler can prove an index is in range, as in most loops, the check is optimised away.) To ask instead of panicking, use `primes.get(7)`, which returns `None`.

Arrays are laid out in memory in little-endian byte order on almost every modern CPU, which matters as soon as you look at raw bytes:

:::widget endian value=0x12345678
:::

:::quiz single
What happens when a Rust program reads `arr[10]` from an array of length 5?
- [ ] It reads whatever is in memory after the array
- [x] It panics with an "index out of bounds" message (or doesn't compile, if the index is a constant)
- [ ] It returns 0
- [ ] It returns `None`
> Bounds checks make out-of-range reads impossible in safe Rust. `arr.get(10)` returns `None` if you'd rather handle it.
:::

:::quiz multi
Which statements are true?
- [x] `[u8; 4]` and `[u8; 5]` are different types
- [x] An array stores no length field: the length is part of its type
- [ ] Arrays always live on the heap
- [x] `()` is a value: the empty tuple
> A function with no return type actually returns `()`.
:::

:::exercise Transpose a matrix
Write `fn transpose(m: [[i32; 3]; 3]) -> [[i32; 3]; 3]`, which returns the matrix with rows and columns swapped: element `[r][c]` of the result is element `[c][r]` of the input.
```rust starter
fn transpose(m: [[i32; 3]; 3]) -> [[i32; 3]; 3] {
    let mut t = m;
    for r in 0..3 {
        for c in 0..3 {
            t[r][c] = t[c][r];
        }
    }
    t
}
```
```rust solution
fn transpose(m: [[i32; 3]; 3]) -> [[i32; 3]; 3] {
    let mut t = [[0; 3]; 3];
    for r in 0..3 {
        for c in 0..3 {
            t[r][c] = m[c][r];
        }
    }
    t
}
```
```rust tests
fn main() {
    let m = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
    check_eq!(transpose(m), [[1, 4, 7], [2, 5, 8], [3, 6, 9]]);
    check_eq!(transpose(transpose(m)), m);
    let id = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    check_eq!(transpose(id), id);
    cm::done();
}
```
- **L2** A fresh 3 × 3 array of zeros for the result. Arrays of `i32` are `Copy` (Module 5), so `m` itself is still available to read from.
- **L3–L7** Read from the **original**, write to the copy. The starter transposed in place, reading from `t` itself: by the time it filled row 1, row 0 had already been overwritten, so `t[1][0]` copied the new 4 instead of the old 2, and the result was `[[1,4,7],[4,5,8],[7,8,9]]`. (An in-place transpose must *swap* `t[r][c]` and `t[c][r]`, and only for `c > r`.)
- **L8** Return the new array; it is copied out to the caller (36 bytes).
:::

## 2.6 Building your own number format: fixed point

Floats aren't the only way to store fractions. A **fixed-point** number is an integer with an agreed scale. Prices in cents are fixed point: 1999 means 19.99. Hardware uses powers of two instead, because scaling is then a shift.

The format **Q7** keeps a number between −1 and just under 1 in a single byte: the stored integer is the value times 128.

| Value | Stored `i8` | Read back |
|---|---|---|
| 0.5 | 64 | 0.5 |
| 0.7 | 90 | 0.703125 |
| −1.0 | −128 | −1.0 |
| 1.0 | 127 (clamped) | 0.9921875 |

```rust
fn to_q7(x: f64) -> i8 {
    (x * 128.0).round() as i8          // float-to-int `as` clamps to -128..=127
}

fn from_q7(q: i8) -> f64 {
    q as f64 / 128.0
}

fn main() {
    for x in [0.5, 0.7, -1.0, 1.0] {
        let q = to_q7(x);
        println!("{x:5} -> {q:4} -> {}", from_q7(q));
    }
}
```

The error is at most 1/256, and a million values take one megabyte instead of eight. Neural networks are often stored in such a format ("quantised"), audio samples too. Multiplying needs one extra step: 128 × 128 is a scale of 2¹⁴, so the product must be shifted back by 7.

**From random bits to a float.** The same idea works in reverse. A random generator gives you 64 random bits. A fraction between 0 and 1 is an integer divided by its scale: take 53 bits (an `f64` holds exactly that many) and divide by 2⁵³.

```rust
fn unit_interval(bits: u64) -> f64 {
    (bits >> 11) as f64 / (1u64 << 53) as f64      // 0.0 <= result < 1.0
}

fn main() {
    println!("{}", unit_interval(0));
    println!("{}", unit_interval(1 << 63));
    println!("{}", unit_interval(u64::MAX) < 1.0);
}
```

:::quiz single
Why does 0.7 come back from Q7 as 0.703125?
- [ ] `f64` can't hold 0.7 at all, so the error comes from there
- [x] The nearest multiple of 1/128 to 0.7 is 90/128
- [ ] The byte overflowed
- [ ] `round` always rounds up
> Q7 has steps of 1/128. The tiny `f64` error in 0.7 is far below that.
:::

:::exercise Multiply fixed-point numbers
Write `fn mul_q7(a: i8, b: i8) -> i8`. Multiply in `i32`, add 64 (half a step, for rounding), shift right by 7, and clamp the result to the range of `i8`. The clamp matters for one case only: −1 × −1.
```rust starter
fn mul_q7(a: i8, b: i8) -> i8 {
    ((a as i32 * b as i32) >> 7) as i8
}
```
```rust solution
fn mul_q7(a: i8, b: i8) -> i8 {
    let product = a as i32 * b as i32;
    let rounded = (product + 64) >> 7;
    rounded.clamp(-128, 127) as i8
}
```
```rust tests
fn main() {
    check_eq!(mul_q7(64, 64), 32);
    check_eq!(mul_q7(-128, 64), -64);
    check_eq!(mul_q7(90, 90), 63);
    check_eq!(mul_q7(11, 6), 1);
    check_eq!(mul_q7(-128, -128), 127);
    cm::done();
}
```
- **L2** The product of two bytes can reach 16384, so it needs a wider type.
- **L3** The product has a scale of 2¹⁴. Shifting by 7 returns to 2⁷, and adding 64 first rounds instead of truncating.
- **L4** −128 × −128 gives 128, one too many for an `i8`. A plain `as i8` would wrap it to −128, turning +1 into −1.
:::

## This module on one page

- Variables are immutable unless you write `mut`.
- Integer types say their size: `i8` … `i128`, `u8` … `u128`, `usize` for indexing.
- Overflow panics in debug builds and wraps in release builds. Ask for what you want: `checked_`, `wrapping_`, `saturating_`.
- Floats are approximate: compare with a tolerance.
- `char` is 4 bytes, one Unicode scalar value. `u8` is one byte.
- An array `[T; N]` is N values side by side, nothing else.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `x as u8` for a value that may not fit | `u8::try_from(x)` |
| `a == b` with floats | `(a - b).abs() < tolerance` |
| Money in `f64` | integers, in the smallest unit |

## Module project: a number inspector

**Goal.** Write a program that shows how values are represented in memory: for each integer, its decimal, hex and binary forms, its little-endian bytes, and how it reads as other types; for each float, its sign, exponent and fraction fields and the exact decimal value it stores. Use only this module's tools: integer methods, `to_bits`, `to_le_bytes`, `as`, `TryFrom` and formatted printing.

:::answer Full solution with line-by-line explanation
```rust
use std::convert::TryFrom;

fn show_int(label: &str, x: i32) {
    let bytes = x.to_le_bytes();
    println!("{label}: {x}");
    println!("  hex {:#010x}   binary {:032b}", x, x);
    println!("  little-endian bytes in memory: {:02X?}", bytes);
    println!("  same bits as u32: {}", x as u32);
    println!("  as u8 (low byte kept): {}   u8::try_from: {:?}", x as u8, u8::try_from(x).ok());
    println!("  ones: {}  leading zeros: {}  trailing zeros: {}",
             x.count_ones(), x.leading_zeros(), x.trailing_zeros());
}

fn show_float(label: &str, x: f32) {
    let bits = x.to_bits();
    let sign = bits >> 31;
    let exp_field = (bits >> 23) & 0xFF;
    let fraction = bits & 0x7F_FFFF;
    println!("{label}: {x}");
    println!("  bits {:01b} {:08b} {:023b}", sign, exp_field, fraction);
    match exp_field {
        0 => println!("  zero or subnormal"),
        0xFF => println!("  {}", if fraction == 0 { "infinity" } else { "NaN" }),
        _ => {
            let e = exp_field as i32 - 127;
            let m = 1.0 + fraction as f64 / (1u32 << 23) as f64;
            let s = if sign == 1 { "-" } else { "+" };
            println!("  = {s}{m} × 2^{e}");
        }
    }
    println!("  stored exactly as {:.30}", x as f64);
}

fn main() {
    for (label, x) in [("small", 42), ("negative", -1), ("big", 1_000_000), ("min", i32::MIN)] {
        show_int(label, x);
    }
    println!();
    for (label, x) in [("one", 1.0_f32), ("tenth", 0.1), ("negative", -6.5), ("huge", f32::MAX), ("nan", f32::NAN)] {
        show_float(label, x);
    }
    let overflow = 200u8.checked_mul(2);
    println!("\n200u8 * 2 -> {:?}; wrapping {}; saturating {}", overflow, 200u8.wrapping_mul(2), 200u8.saturating_mul(2));
}
```
- **L1** `TryFrom` is in the prelude since the 2021 edition; importing it explicitly is harmless and documents the intent.
- **L3–L4** `to_le_bytes` returns the value's four bytes in **little-endian** order, the order they occupy in memory on x86 and ARM.
- **L6** `{:#010x}`: hex with the `0x` prefix, zero-padded to 10 characters in total; `{:032b}`: all 32 bits.
- **L7** `{:02X?}` applies two-digit hex formatting to every element of the array in Debug output.
- **L8–L9** The same 32 bits read as unsigned; `as u8` keeps the low byte, while `u8::try_from` refuses out-of-range values and `.ok()` turns the error into `None`.
- **L10–L11** Bit-counting methods, which compile to single CPU instructions.
- **L14–L18** Split the float's bits into its three fields, as in the exercise.
- **L20** Print the fields separately so the 1 + 8 + 23 structure is visible.
- **L21–L30** `match` on the exponent field (Module 9 covers `match` fully). All-zero exponent bits mean zero or a subnormal number; all-one bits mean infinity or NaN; anything else is a normal number, rebuilt as ±1.fraction × 2^e.
- **L31** Converting to `f64` is exact, and printing 30 decimals exposes what the `f32` really holds: 0.1 is stored as 0.100000001490116119384765625.
- **L35–L37** An array of `(label, value)` tuples, destructured by the `for` loop.
- **L41–L42** The overflow-handling methods side by side.

Output:

```text
small: 42
  hex 0x0000002a   binary 00000000000000000000000000101010
  little-endian bytes in memory: [2A, 00, 00, 00]
  same bits as u32: 42
  as u8 (low byte kept): 42   u8::try_from: Some(42)
  ones: 3  leading zeros: 26  trailing zeros: 1
negative: -1
  hex 0xffffffff   binary 11111111111111111111111111111111
  little-endian bytes in memory: [FF, FF, FF, FF]
  same bits as u32: 4294967295
  as u8 (low byte kept): 255   u8::try_from: None
  ones: 32  leading zeros: 0  trailing zeros: 0
big: 1000000
  hex 0x000f4240   binary 00000000000011110100001001000000
  little-endian bytes in memory: [40, 42, 0F, 00]
  same bits as u32: 1000000
  as u8 (low byte kept): 64   u8::try_from: None
  ones: 7  leading zeros: 12  trailing zeros: 6
min: -2147483648
  hex 0x80000000   binary 10000000000000000000000000000000
  little-endian bytes in memory: [00, 00, 00, 80]
  same bits as u32: 2147483648
  as u8 (low byte kept): 0   u8::try_from: None
  ones: 1  leading zeros: 0  trailing zeros: 31

one: 1
  bits 0 01111111 00000000000000000000000
  = +1 × 2^0
  stored exactly as 1.000000000000000000000000000000
tenth: 0.1
  bits 0 01111011 10011001100110011001101
  = +1.600000023841858 × 2^-4
  stored exactly as 0.100000001490116119384765625000
negative: -6.5
  bits 1 10000001 10100000000000000000000
  = -1.625 × 2^2
  stored exactly as -6.500000000000000000000000000000
huge: 340282350000000000000000000000000000000
  bits 0 11111110 11111111111111111111111
  = +1.9999998807907104 × 2^127
  stored exactly as 340282346638528859811704183484516925440.000000000000000000000000000000
nan: NaN
  bits 0 11111111 10000000000000000000000
  NaN
  stored exactly as NaN

200u8 * 2 -> None; wrapping 144; saturating 255
```
:::

## Five books, one chapter

:::merge
all: Know how many bits a value has, and you can predict overflow, rounding and memory use.
trpl | introduces the scalar and compound types with the least vocabulary.
progrust | gives the complete tables: every numeric type, its range, its methods and its conversions.
inaction | takes a float apart bit by bit and builds a fixed-point type of its own (section 2.6 here).
rustaceans | returns to layout later, with alignment and padding (Module 8 here).
differ: *The Rust Book* stays with what you need today; *Rust in Action* goes down to the bits in its fifth chapter, after ownership. Here the bits come early, because everything later rests on them.
:::

**Further reading on this topic**

:::books
rbe | Primitives; Types; Conversion | Short runnable examples of every type
effective | Items 1 and 5 | Using types to express your design, and understanding conversions
:::
