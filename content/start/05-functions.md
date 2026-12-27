---
title: Little machines
time: 15 min
idea: A function takes something in, does its work, and gives something back.
---
You already used functions in every exercise. Now you build them.

```rust
fn double(x: i32) -> i32 {
    x * 2
}

fn main() {
    println!("{}", double(21));
    println!("{}", double(double(3)));
}
```

Read the first line like a label on a machine: **name** `double`, **goes in**: `x`, a whole number; **comes out** (`->`): a whole number.

:::flow
21 -> [double] -> 42
:::

**The last line without a semicolon is the answer.** With a semicolon it would be an instruction whose result is thrown away, and Rust would complain that the promised number is missing. Try it: put a `;` after `x * 2` and read the message.

## Several inputs, or none

```rust
fn area(width: f64, height: f64) -> f64 {
    width * height
}

fn line() {
    println!("--------------------");
}

fn main() {
    line();
    println!("The room has {} m²", area(4.5, 3.0));
    line();
}
```

`line` gives nothing back, so it has no arrow.

**Why functions?** (1) You write something once and use it a hundred times. (2) You can test each machine by itself. (3) A good name explains more than a comment: `area(4.5, 3.0)` needs none.

If you want to answer early, use `return`:

```rust
fn first_even(from: i32) -> i32 {
    for n in from.. {
        if n % 2 == 0 {
            return n;                 // done: leave the function at once
        }
    }
    0
}

fn main() {
    println!("{}", first_even(7));
}
```

:::quiz single
What's wrong with `fn add(a: i32, b: i32) -> i32 { a + b; }`?
- [ ] The names are too short
- [x] The semicolon throws the result away
- [ ] `return` is always necessary
- [ ] Nothing
> Without the semicolon, `a + b` is the answer of the function.
:::

:::exercise Leap year
A year is a leap year if it can be divided by 4, but not by 100, unless it can be divided by 400. Write `leap`, and then `days(year)` that uses it: 366 or 365.
```rust starter
fn leap(year: i32) -> bool {
    year % 4 == 0
}

fn days(year: i32) -> i32 {
    365
}
```
```rust solution
fn leap(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

fn days(year: i32) -> i32 {
    if leap(year) { 366 } else { 365 }
}
```
```rust tests
fn main() {
    check!(leap(2024));
    check!(!leap(2023));
    check!(!leap(1900));
    check!(leap(2000));
    check_eq!(days(2028), 366);
    check_eq!(days(2100), 365);
    cm::done();
}
```
- **L2** A `bool` can be the answer directly. The brackets show which parts belong together.
- **L6** `if … else …` has a value, too. One machine uses another: this is how large programs are made, from small parts that can be understood one by one.
:::
