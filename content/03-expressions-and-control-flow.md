---
title: Expressions and Control Flow
part: Part I · Foundations
focus: ★☆☆ Beginner
time: 8 h
summary: Rust is an expression language - blocks, if and match all produce values. Statements versus expressions; if/else as an expression; the three loops (loop, while, for), loop labels and break-with-value; ranges and iterating over arrays; and a first look at match, with literal, range and multiple patterns, guards and exhaustiveness checking. Project: Conway's Game of Life on a fixed grid.
tag: Decide and repeat: if, match and loops, all of which can produce a value.
first: 1,2,3,4,6
---

Most of Rust's control flow is built from **expressions**: pieces of code that produce a value. This module shows how that one idea simplifies everything from `if` to loops, and introduces `match`, the construct you'll use most in Rust.

:::start
plain: A program is a recipe. Some steps depend on a question ("is the dough sticky?"), and some repeat until something is true. In Rust, a step like this also hands back a result, which you can store straight away.
can: use `if`, `match` and the three loops
can: return a value from a block or a loop
can: write a small complete game
words: expression, statement, match expression, pattern matching, half-open range, iterator, loop label
:::

## 3.1 Statements and expressions

- An **expression** evaluates to a value: `5`, `x + 1`, `f(x)`, `if a { 1 } else { 2 }`, a block `{ … }`.
- A **statement** performs an action and has no value: `let x = 5;`, or any expression followed by `;`.

A **block** `{ … }` is an expression: its value is the value of its last expression, if that has no semicolon. If the block ends with a statement, its value is `()`.

```rust
fn main() {
    let x = 7;
    let category = {
        let doubled = x * 2;            // a statement inside the block
        if doubled > 10 { "big" } else { "small" }   // the block's value
    };
    let nothing = { println!("side effect"); };   // ends with `;` so the value is ()
    println!("{category} {nothing:?}");
}
```

:::flow Where a value comes from: the last expression of a block flows out of it; a semicolon turns an expression into a statement, and the block's value becomes ()
{ stmt; stmt; expr } -> [value of expr]
{ stmt; stmt; expr; } -> [()]
:::

This is why functions don't need `return` at the end: a function body is a block. `return` exists for leaving **early**.

:::quiz single
What is the type of `let v = { 3; };`?
- [ ] `i32`
- [x] `()`
- [ ] `&i32`
- [ ] It doesn't compile
> The trailing `;` makes `3;` a statement, so the block has no final expression and evaluates to `()`.
:::

:::quiz multi
Which of these are expressions (they produce a value)?
- [x] `if x > 0 { 1 } else { -1 }`
- [x] `{ let a = 2; a * a }`
- [ ] `let y = 5;`
- [x] `x == 3`
> `let` is always a statement. That's why `let a = let b = 1;` is not valid Rust.
:::

:::exercise Day of the year
Write `fn day_of_year(day: u32, month: u32, year: u32) -> u32`, returning 1 for 1 January and 365 or 366 for 31 December. Compute `is_leap` with one boolean expression (a year is a leap year if it's divisible by 4, except century years, which must be divisible by 400). Use an array of month lengths and a block expression for February.
```rust starter
fn day_of_year(day: u32, month: u32, year: u32) -> u32 {
    let lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let mut total = day;
    for m in 0..month {
        total += lengths[m as usize];
    }
    total
}
```
```rust solution
fn day_of_year(day: u32, month: u32, year: u32) -> u32 {
    let is_leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    let feb = if is_leap { 29 } else { 28 };
    let lengths = [31, feb, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let mut total = day;
    for m in 0..(month - 1) {
        total += lengths[m as usize];
    }
    total
}
```
```rust tests
fn main() {
    check_eq!(day_of_year(1, 1, 2023), 1);
    check_eq!(day_of_year(1, 3, 2023), 60);
    check_eq!(day_of_year(1, 3, 2024), 61);
    check_eq!(day_of_year(31, 12, 2023), 365);
    check_eq!(day_of_year(31, 12, 2000), 366);
    check_eq!(day_of_year(31, 12, 1900), 365);
    cm::done();
}
```
- **L2** One boolean expression: `&&` and `||` short-circuit, and parentheses make the rule readable. 2000 is a leap year (divisible by 400); 1900 is not.
- **L3** `if` as an expression picks February's length. Both branches must have the same type.
- **L4** The array literal can contain variables; its type is `[u32; 12]` (inferred from `total`).
- **L6–L8** Add the lengths of the months **before** the given one: for March (`month` = 3) that's indices 0 and 1. The starter's `0..month` also added the current month, and ignored leap years entirely.
:::

## 3.2 if and else

```rust
fn main() {
    let temperature = 31;
    if temperature > 30 {
        println!("hot");
    } else if temperature < 10 {
        println!("cold");
    } else {
        println!("mild");
    }
    let advice = if temperature > 25 { "shorts" } else { "trousers" };  // `if` produces a value
    println!("wear {advice}");
}
```

Rules:

- The condition **must be a `bool`**. There's no implicit "non-zero is true": `if count { … }` with an integer `count` is a compile error. Write `if count != 0`.
- No parentheses around the condition, but braces are always required, even for one statement — so the "dangling else" ambiguity of C can't happen.
- When `if` is used as a value, every branch must produce the **same type**, and an `else` is required (otherwise, what would the value be when the condition is false?).

```rust error E0308
fn main() {
    let n = 3;
    let label = if n > 2 { "many" } else { n };   // &str in one branch, integer in the other
    println!("{label}");
}
```

:::quiz single
Why does `let x = if cond { 5 };` fail to compile?
- [ ] `if` can't be used in a `let`
- [x] Without `else`, the `if` has type `()` when the condition is false, which doesn't match `5`
- [ ] The braces should be parentheses
- [ ] `cond` must be an integer
> An `if` without `else` always has type `()`, so its body must also have type `()`.
:::

:::quiz multi
Which statements about `if` in Rust are true?
- [x] The condition must have type `bool`
- [x] Braces around each branch are mandatory
- [ ] Parentheses around the condition are mandatory
- [x] `if … else` can be used as the value of a variable
> Writing `if (x > 3)` compiles, but the compiler warns about unnecessary parentheses.
:::

:::exercise Progressive tax
Write `fn tax(income: u64) -> u64` for a progressive tax: 0% on the first 10 000, 20% on the part from 10 000 to 40 000, and 40% on the part above 40 000. Work in whole units and round down. For example, `tax(50_000)` = 0 + 6 000 + 4 000 = 10 000.
```rust starter
fn tax(income: u64) -> u64 {
    if income > 40_000 {
        income * 40 / 100
    } else if income > 10_000 {
        income * 20 / 100
    } else {
        0
    }
}
```
```rust solution
fn tax(income: u64) -> u64 {
    let band2 = if income > 10_000 { income.min(40_000) - 10_000 } else { 0 };
    let band3 = if income > 40_000 { income - 40_000 } else { 0 };
    (band2 * 20 + band3 * 40) / 100
}
```
```rust tests
fn main() {
    check_eq!(tax(5_000), 0);
    check_eq!(tax(10_000), 0);
    check_eq!(tax(20_000), 2_000);
    check_eq!(tax(40_000), 6_000);
    check_eq!(tax(50_000), 10_000);
    check_eq!(tax(100_000), 30_000);
    cm::done();
}
```
- **L2** The amount that falls in the 20% band: everything between 10 000 and 40 000. `income.min(40_000)` caps the income at the band's top. Checking `income > 10_000` first avoids subtracting below zero, which would panic for an unsigned `u64`.
- **L3** The amount above 40 000.
- **L4** Combine the bands, dividing once at the end so the rounding happens only once. The starter taxed the **whole** income at the top rate: 50 000 gave 20 000 instead of 10 000. That's the classic misunderstanding of progressive tax.
:::

## 3.3 loop, while, labels and break values

Rust has three loops. **`loop`** repeats forever until a `break`. Because `break` can carry a value, a `loop` is also an expression:

```rust
fn main() {
    // loop with a break value: find the first power of two ≥ 1000
    let mut p = 1u32;
    let first = loop {
        if p >= 1000 { break p; }
        p *= 2;
    };

    // while: repeat while a condition holds
    let mut n = 27u64;
    let mut steps = 0;
    while n != 1 {
        n = if n % 2 == 0 { n / 2 } else { 3 * n + 1 };
        steps += 1;
    }

    // labels: break out of an outer loop from an inner one
    let mut found = None;
    'rows: for r in 0..10 {
        for c in 0..10 {
            if r * c == 42 {
                found = Some((r, c));
                break 'rows;
            }
        }
    }
    println!("{first} {steps} {found:?}");
}
```

- `continue` skips to the next iteration; `break` leaves the loop.
- A **label** like `'rows:` names a loop so that `break 'rows` or `continue 'rows` can target it from inside a nested loop.
- Use `loop` (not `while true`) for intentionally endless loops: the compiler knows `loop` only ends via `break`, which helps its analysis (a variable assigned before every `break` is definitely initialised afterwards).

:::figure The three loops and how control leaves them
<svg class="dg" viewBox="0 0 680 160" width="680" role="img">
<defs><marker id="ah31" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<rect class="boxa" x="20" y="30" width="190" height="80" rx="8"/><text x="115" y="54" text-anchor="middle" class="b">loop { … }</text><text x="115" y="76" text-anchor="middle">repeats forever</text><text x="115" y="96" text-anchor="middle">exits: break value</text>
<rect class="boxg" x="245" y="30" width="190" height="80" rx="8"/><text x="340" y="54" text-anchor="middle" class="b">while cond { … }</text><text x="340" y="76" text-anchor="middle">tests before each pass</text><text x="340" y="96" text-anchor="middle">value is always ()</text>
<rect class="box" x="470" y="30" width="190" height="80" rx="8"/><text x="565" y="54" text-anchor="middle" class="b">for x in iter { … }</text><text x="565" y="76" text-anchor="middle">one pass per item</text><text x="565" y="96" text-anchor="middle">value is always ()</text>
</g>
<path class="lnA" d="M60,110 C60,140 170,140 170,112" fill="none" marker-end="url(#ah31)"/>
<path class="lnA" d="M285,110 C285,140 395,140 395,112" fill="none" marker-end="url(#ah31)"/>
<path class="lnA" d="M510,110 C510,140 620,140 620,112" fill="none" marker-end="url(#ah31)"/>
<text x="20" y="20" class="sm t-mut">all three accept break, continue and labels ('outer:)</text>
</svg>
:::

:::quiz single
What is the value of `let x = loop { break 7; };`?
- [ ] `()`
- [x] `7`
- [ ] The loop runs forever
- [ ] It doesn't compile
> Only `loop` can return a value with `break`, because only `loop` is guaranteed to end via a `break`.
:::

:::quiz multi
Which statements about loops are true?
- [x] `break 'outer;` exits the loop labelled `'outer` from inside a nested loop
- [x] `continue` skips the rest of the current iteration
- [ ] `while` loops can return a value with `break value`
- [x] `loop` is the idiomatic way to write an intentionally endless loop
> `while` and `for` always evaluate to `()`, because they can end without reaching a `break`.
:::

:::exercise Collatz with loop and break
The Collatz sequence starts at `n` and repeats: if `n` is even, halve it, otherwise replace it with `3n + 1`. Write `fn collatz(n: u64) -> (u32, u64)` returning the number of steps to reach 1 and the largest value seen along the way (including `n`). Use `loop` with `break` carrying the tuple.
```rust starter
fn collatz(n: u64) -> (u32, u64) {
    let mut n = n;
    let mut steps = 0;
    loop {
        if n == 1 {
            break (steps, n);
        }
        n = if n % 2 == 0 { n / 2 } else { 3 * n + 1 };
        steps += 1;
    }
}
```
```rust solution
fn collatz(n: u64) -> (u32, u64) {
    let mut n = n;
    let mut steps = 0;
    let mut peak = n;
    loop {
        if n == 1 {
            break (steps, peak);
        }
        n = if n % 2 == 0 { n / 2 } else { 3 * n + 1 };
        peak = peak.max(n);
        steps += 1;
    }
}
```
```rust tests
fn main() {
    check_eq!(collatz(1), (0, 1));
    check_eq!(collatz(6), (8, 16));
    check_eq!(collatz(27), (111, 9232));
    check_eq!(collatz(32), (5, 32));
    cm::done();
}
```
- **L2** Shadow the parameter with a mutable copy.
- **L4** The peak starts at the input itself (for 32, the sequence only goes down).
- **L5–L12** The `loop` is the last expression of the function, so the value given to `break` is the function's result. The starter returned `n`, which is always 1 at that point, instead of the peak.
- **L10** `max` keeps the larger of two values.
:::

## 3.4 for loops and ranges

`for` walks over anything **iterable**: a range, an array, a vector, the characters of a string and much more (Module 14 shows how it works).

| Range | Values | Note |
|---|---|---|
| `0..5` | 0, 1, 2, 3, 4 | half-open: excludes the end |
| `0..=5` | 0, 1, 2, 3, 4, 5 | inclusive |
| `(0..10).step_by(3)` | 0, 3, 6, 9 | |
| `(0..5).rev()` | 4, 3, 2, 1, 0 | reversed |

```rust
fn main() {
    let names = ["Ada", "Grace", "Linus"];
    for name in names {                       // each element in turn
        print!("{name} ");
    }
    println!();
    for (i, name) in names.iter().enumerate() {   // index and element
        println!("{i}: {name}");
    }
    for i in (1..=10).rev().step_by(3) {
        print!("{i} ");
    }
    println!();
    let scores = [90, 72, 85];
    for (name, score) in names.iter().zip(scores) {   // two sequences in step
        println!("{name} scored {score}");
    }
}
```

Prefer `for x in array` over `for i in 0..array.len()` with `array[i]`: it can't go out of bounds, it needs no bounds checks, and it says what you mean. Use `enumerate()` when you also need the index.

:::quiz single
How many times does `for i in 3..7` run?
- [ ] 3
- [x] 4
- [ ] 5
- [ ] 7
> `3..7` yields 3, 4, 5, 6. Write `3..=7` to include 7.
:::

:::quiz multi
Which loops print `0 1 2`?
- [x] `for i in 0..3 { print!("{i} "); }`
- [x] `for i in 0..=2 { print!("{i} "); }`
- [ ] `for i in (0..3).rev() { print!("{i} "); }`
- [x] `for (i, _) in ['a', 'b', 'c'].iter().enumerate() { print!("{i} "); }`
> `.rev()` prints `2 1 0`.
:::

:::exercise Find a pair with a labelled break
Write `fn find_pair(values: [i32; 8], target: i32) -> Option<(usize, usize)>` that returns the indices `(i, j)`, with `i < j`, of the **first** pair (smallest `i`, then smallest `j`) whose values add up to `target`, or `None`. Use two nested `for` loops over ranges and a labelled `break` to stop both loops as soon as the pair is found.
```rust starter
fn find_pair(values: [i32; 8], target: i32) -> Option<(usize, usize)> {
    let mut found = None;
    for i in 0..8 {
        for j in 0..8 {
            if values[i] + values[j] == target {
                found = Some((i, j));
            }
        }
    }
    found
}
```
```rust solution
fn find_pair(values: [i32; 8], target: i32) -> Option<(usize, usize)> {
    let mut found = None;
    'search: for i in 0..values.len() {
        for j in (i + 1)..values.len() {
            if values[i] + values[j] == target {
                found = Some((i, j));
                break 'search;
            }
        }
    }
    found
}
```
```rust tests
fn main() {
    let v = [3, 9, 4, 1, 7, 2, 8, 5];
    check_eq!(find_pair(v, 10), Some((0, 4)));
    check_eq!(find_pair(v, 3), Some((3, 5)));
    check_eq!(find_pair(v, 6), Some((2, 5)));
    check_eq!(find_pair(v, 100), None);
    check_eq!(find_pair([5; 8], 10), Some((0, 1)));
    cm::done();
}
```
- **L3** The label names the outer loop. Using `values.len()` instead of a hard-coded 8 keeps the loop correct if the type changes.
- **L4** Starting `j` at `i + 1` guarantees `i < j` and never pairs an element with itself. The starter started at 0, so for target 6 it paired 3 with itself (`(0, 0)`) and later pairs overwrote earlier ones.
- **L5–L8** Record the pair and leave **both** loops at once. Without the label, `break` would only end the inner loop, and the outer loop would carry on and could overwrite `found`.
:::

## 3.5 A first look at match

`match` compares a value against a list of **patterns** and runs the first arm that matches. Every arm is an expression, so `match` produces a value. Module 9 covers patterns fully; here are the basics:

```rust
fn describe(n: i32) -> String {
    match n {
        0 => "zero".to_string(),
        1 | 2 | 3 => "a few".to_string(),           // several patterns
        4..=9 => "several".to_string(),             // an inclusive range
        x if x < 0 => format!("negative ({x})"),    // a binding with a guard
        _ => "lots".to_string(),                    // the wildcard: anything else
    }
}

fn main() {
    for n in [0, 2, 7, -5, 40] {
        println!("{n}: {}", describe(n));
    }
    let grade = 'B';
    let points = match grade {
        'A' => 4,
        'B' => 3,
        'C' => 2,
        'D' => 1,
        _ => 0,
    };
    println!("{grade} = {points} points");
}
```

The crucial property: **`match` must be exhaustive**. Every possible value must be covered by some arm, or the program doesn't compile. For an `i32` that usually means ending with `_`; for enums (Module 9), the compiler tells you exactly which variant you forgot, which makes adding a new variant later perfectly safe.

```rust error E0004
fn main() {
    let n: u8 = 7;
    let size = match n {
        0..=9 => "small",
        10..=99 => "medium",
    };   // 100..=255 is not covered
    println!("{size}");
}
```

:::quiz single
What happens if a `match` on a `u8` covers only `0..=200`?
- [ ] Values above 200 are silently ignored
- [ ] The program panics when it sees 201
- [x] Compilation fails: the patterns aren't exhaustive, and the error lists `201_u8..=u8::MAX` as missing
- [ ] It returns `()`
> Exhaustiveness is checked at compile time, from the type's full range of values.
:::

:::quiz multi
Which arms are valid patterns for an `i32`?
- [x] `1 | 3 | 5 =>`
- [x] `10..=20 =>`
- [x] `n if n % 2 == 0 =>`
- [ ] `> 100 =>`
> Comparisons aren't patterns; use a guard: `n if n > 100 =>`.
:::

:::exercise Roman numerals
Write `fn roman_to_int(s: &str) -> u32` for valid Roman numerals (I=1, V=5, X=10, L=50, C=100, D=500, M=1000), including the subtractive forms: a smaller symbol before a larger one is subtracted (IV = 4, XC = 90, CM = 900). Map each character to its value with a `match`, and loop over `s.chars()`.
```rust starter
fn roman_to_int(s: &str) -> u32 {
    let mut total = 0;
    for c in s.chars() {
        total += match c {
            'I' => 1,
            'V' => 5,
            'X' => 10,
            'L' => 50,
            'C' => 100,
            'D' => 500,
            'M' => 1000,
            _ => 0,
        };
    }
    total
}
```
```rust solution
fn value(c: char) -> i32 {
    match c {
        'I' => 1,
        'V' => 5,
        'X' => 10,
        'L' => 50,
        'C' => 100,
        'D' => 500,
        'M' => 1000,
        _ => 0,
    }
}

fn roman_to_int(s: &str) -> u32 {
    let mut total: i32 = 0;
    let mut prev = 0;
    for c in s.chars().rev() {
        let v = value(c);
        if v < prev {
            total -= v;
        } else {
            total += v;
            prev = v;
        }
    }
    total as u32
}
```
```rust tests
fn main() {
    check_eq!(roman_to_int("III"), 3);
    check_eq!(roman_to_int("IV"), 4);
    check_eq!(roman_to_int("IX"), 9);
    check_eq!(roman_to_int("LVIII"), 58);
    check_eq!(roman_to_int("MCMXCIV"), 1994);
    check_eq!(roman_to_int("MMXXVI"), 2026);
    cm::done();
}
```
- **L1–L12** A helper function whose body is one `match` expression; the `_` arm makes it exhaustive (unknown characters count as 0).
- **L15–L16** A signed total, because subtractions happen along the way; `prev` is the largest value seen so far.
- **L17** Walk the numeral **right to left**: then a symbol is subtracted exactly when it's smaller than something to its right. The starter added every symbol, so `IV` gave 6.
- **L18–L24** Smaller than the running maximum: subtract (the I in IV, the C in XC). Otherwise add it and raise the maximum.
- **L26** The result of a valid numeral is positive, so the conversion is safe.
:::

## 3.6 A first complete program: the guessing game

Nearly every Rust book has a guessing game, because it uses so much of the language in twenty lines: a loop, input, parsing, and a `match` on a comparison.

`a.cmp(&b)` returns an **`Ordering`**, which is one of three values: `Less`, `Equal` or `Greater`. A `match` on it can't forget a case. The Playground has no keyboard input, so this version takes its guesses from a list:

```rust
use std::cmp::Ordering;

fn main() {
    let secret = 42;
    let typed = ["50", "abc", "25", "42", "7"];     // what the player types
    let mut tries = 0;

    for line in typed {
        let guess: i32 = match line.trim().parse() {
            Ok(n) => n,
            Err(_) => {
                println!("{line:>4}: please type a number");
                continue;
            }
        };
        tries += 1;
        match guess.cmp(&secret) {
            Ordering::Less => println!("{guess:>4}: too small"),
            Ordering::Greater => println!("{guess:>4}: too big"),
            Ordering::Equal => {
                println!("{guess:>4}: right, after {tries} tries");
                break;
            }
        }
    }
}
```

Three details are worth a second look:

- **The first `match` is an expression.** Its `Ok` arm gives `guess` a value. Its `Err` arm never gives one, because `continue` jumps away. The compiler accepts that.
- **Wrong input isn't a crash.** `parse` returns a `Result`, and you must say what happens on failure (Module 10).
- **`break` ends the loop**, so the last guess is never read.

On your own machine, replace the list by reading lines from the keyboard:

```rust norun
use std::io;

fn main() {
    let mut line = String::new();
    io::stdin().read_line(&mut line).expect("could not read the line");
    println!("you typed {:?}", line.trim());     // trim removes the newline
}
```

:::quiz single
Why does the arm `Err(_) => { …; continue; }` not need to return an `i32`?
- [ ] Rust fills in 0
- [x] `continue` never produces a value: control jumps to the next round
- [ ] The semicolon converts it
- [ ] `match` arms may have different types
> The type of `continue` is `!` ("never"), which fits wherever any type is expected.
:::

:::exercise Let the computer guess
Now swap roles. Write `fn guesses(secret: u32) -> u32` that finds `secret` (between 1 and 100) by always guessing the middle of the remaining range, and returns how many guesses it took. Middle means `low + (high - low) / 2`.
:::hint Hint
Too small: the answer is above the guess, so `low = guess + 1`. Too big: `high = guess - 1`.
:::
```rust starter
fn guesses(secret: u32) -> u32 {
    let mut count = 0;
    for guess in 1..=100 {
        count += 1;
        if guess == secret { break; }
    }
    count
}
```
```rust solution
use std::cmp::Ordering;

fn guesses(secret: u32) -> u32 {
    let (mut low, mut high) = (1, 100);
    let mut count = 0;
    loop {
        let guess = low + (high - low) / 2;
        count += 1;
        match guess.cmp(&secret) {
            Ordering::Less => low = guess + 1,
            Ordering::Greater => high = guess - 1,
            Ordering::Equal => return count,
        }
    }
}
```
```rust tests
fn main() {
    check_eq!(guesses(50), 1);
    check_eq!(guesses(25), 2);
    check_eq!(guesses(75), 2);
    check!((1..=100).all(|s| guesses(s) <= 7));
    check!((1..=100).any(|s| guesses(s) == 7));
    cm::done();
}
```
- **L4** The range that can still contain the answer.
- **L7–L8** Guess the middle and count the guess.
- **L9–L13** Every answer halves the range. Seven halvings are enough for 100 numbers, because 2⁷ = 128. The starter needed up to 100 guesses.
:::

## This module on one page

- Almost everything is an expression. A block's value is its last line, without a semicolon.
- `if` needs a `bool`: a number won't do.
- `match` must cover every case.
- `loop` repeats for ever and can return a value with `break value`. `while` tests first. `for` walks an iterator.
- `0..n` excludes `n`; `0..=n` includes it.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| A stray `;` after the last expression ("expected `i32`, found `()`") | remove the semicolon |
| `while i < v.len()` with indexing | `for x in &v` |
| `break` leaves the wrong loop | label the outer loop: `'outer: for …` |

## Module project: Conway's Game of Life

**Goal.** Simulate Conway's Game of Life on a 12 × 20 grid stored in a fixed-size 2D array, wrapping at the edges (a torus). Each generation, every cell looks at its 8 neighbours:

- a live cell with 2 or 3 live neighbours survives; otherwise it dies;
- a dead cell with exactly 3 live neighbours becomes alive.

Start with a glider and a blinker, print the first generations, and use `loop` with a break value to report when the population first changes. Everything uses this module's tools: arrays, nested `for` loops, `match` on `(alive, neighbours)` tuples, and `rem_euclid` for wrapping.

:::answer Full solution with line-by-line explanation
```rust
const ROWS: usize = 12;
const COLS: usize = 20;
type Grid = [[bool; COLS]; ROWS];

fn neighbours(g: &Grid, r: usize, c: usize) -> u8 {
    let mut count = 0;
    for dr in [-1i32, 0, 1] {
        for dc in [-1i32, 0, 1] {
            if dr == 0 && dc == 0 {
                continue;
            }
            let rr = (r as i32 + dr).rem_euclid(ROWS as i32) as usize;
            let cc = (c as i32 + dc).rem_euclid(COLS as i32) as usize;
            if g[rr][cc] {
                count += 1;
            }
        }
    }
    count
}

fn step(g: &Grid) -> Grid {
    let mut next = [[false; COLS]; ROWS];
    for r in 0..ROWS {
        for c in 0..COLS {
            next[r][c] = match (g[r][c], neighbours(g, r, c)) {
                (true, 2) | (true, 3) => true,
                (false, 3) => true,
                _ => false,
            };
        }
    }
    next
}

fn population(g: &Grid) -> usize {
    let mut n = 0;
    for row in g {
        for &cell in row {
            if cell {
                n += 1;
            }
        }
    }
    n
}

fn show(g: &Grid, generation: u32) {
    println!("generation {generation}: {} alive", population(g));
    for row in g {
        let line: String = row.iter().map(|&alive| if alive { '█' } else { '·' }).collect();
        println!("  {line}");
    }
}

fn main() {
    let mut grid: Grid = [[false; COLS]; ROWS];
    for (r, c) in [(0, 1), (1, 2), (2, 0), (2, 1), (2, 2)] {   // a glider
        grid[r][c] = true;
    }
    for c in 12..15 {                                         // a blinker
        grid[6][c] = true;
    }

    for generation in 0..3 {
        show(&grid, generation);
        grid = step(&grid);
    }

    let start = population(&grid);
    let mut generation = 3;
    let changed_at = loop {
        grid = step(&grid);
        generation += 1;
        if population(&grid) != start {
            break Some(generation);
        }
        if generation == 200 {
            break None;
        }
    };
    match changed_at {
        Some(g) => println!("population first changed at generation {g}"),
        None => println!("population stayed at {start} for 200 generations"),
    }
}
```
- **L1–L3** The grid's size as constants, and a **type alias** so `Grid` means `[[bool; 20]; 12]`, 240 bytes, all on the stack.
- **L5** `&Grid` passes a reference to the grid instead of copying all 240 bytes (references are Module 6).
- **L7–L8** The eight neighbour offsets come from two small arrays; `-1i32` makes their type signed.
- **L9–L11** Skip the cell itself.
- **L12–L13** Wrap around the edges: `rem_euclid` maps −1 to `ROWS − 1` and `ROWS` to 0 (plain `%` would give −1 for −1). The conversions to `i32` and back are needed because array indices must be `usize`, which can't be negative.
- **L23** Each generation is computed into a **new** grid: updating in place would let already-updated cells affect their neighbours.
- **L26–L30** The rules as one `match` on a tuple. `(true, 2) | (true, 3)` combines two patterns; the wildcard covers everything else, making the `match` exhaustive.
- **L36–L46** Counting live cells. `for &cell in row` destructures each `&bool` to a plain `bool`.
- **L48–L54** Printing: `row.iter().map(…).collect()` turns the row into a `String` of block characters (iterators are Module 14).
- **L57–L63** Start from an empty grid and set the cells of the two patterns.
- **L65–L68** Show three generations; `grid = step(&grid)` replaces the whole array.
- **L70–L81** A `loop` whose `break` value is an `Option<u32>`: `Some(generation)` when the population changes, `None` after a 200-generation limit.
- **L82–L85** `match` on the result, with each case named. Generation 52 is when the glider, travelling diagonally around the torus, crashes into the blinker.

Output (generations 0–2; the glider moves down and right while the blinker flips):

```text
generation 0: 8 alive
  ·█··················
  ··█·················
  ███·················
  ····················
  ····················
  ····················
  ············███·····
  ····················
  ····················
  ····················
  ····················
  ····················
generation 1: 8 alive
  ····················
  █·█·················
  ·██·················
  ·█··················
  ····················
  ·············█······
  ·············█······
  ·············█······
  ····················
  ····················
  ····················
  ····················
generation 2: 8 alive
  ····················
  ··█·················
  █·█·················
  ·██·················
  ····················
  ····················
  ············███·····
  ····················
  ····················
  ····················
  ····················
  ····················
population first changed at generation 52
```
:::

## Five books, one chapter

:::merge
all: `if`, `match` and loops produce values, and `match` makes you handle every case.
trpl | starts with the guessing game and explains control flow afterwards.
progrust | treats the whole expression language in one chapter, with a table of precedence.
inaction | uses the loops to draw the Mandelbrot set and then to write a small `grep`.
differ: The first book teaches `loop`, `while` and `for` in that order. The third starts with `for`, because that is what you'll write most.
:::

**Further reading on this topic**

:::books
rbe | Flow of Control | Every form, runnable
cmdline | Chapter 1 | Exit codes and tests for tiny programs
:::
