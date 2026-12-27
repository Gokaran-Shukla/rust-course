---
title: Doing it again
time: 15 min
idea: for goes through a row of things. while goes on as long as something is true.
---
Computers never get bored. That's their greatest strength.

```rust
fn main() {
    for day in 1..=5 {
        println!("Day {day}: practise Rust");
    }
}
```

`1..=5` means "from 1 to 5, including 5". Without the `=`, `1..5` stops *before* 5. `day` gets a new value in each round.

## Adding up

A pattern you'll use all your life: prepare an empty box before the loop, put something in with each round.

```rust
fn main() {
    let mut total = 0;
    for n in 1..=100 {
        total += n;                   // the same as total = total + n
    }
    println!("1 + 2 + … + 100 = {total}");
}
```

## As long as …

If you don't know the number of rounds beforehand, use `while`:

```rust
fn main() {
    let mut money = 100.0;
    let mut years = 0;
    while money < 200.0 {
        money = money * 1.05;         // 5 % interest
        years += 1;
    }
    println!("Doubled after {years} years: {money:.2}");
}
```

`{money:.2}` means: two digits after the decimal point.

And `loop { … }` goes on for ever, until it meets a `break`. `continue` jumps to the next round.

:::quiz single
How often does `for i in 0..3 { … }` run?
- [ ] 2 times
- [x] 3 times: with 0, 1, 2
- [ ] 4 times: with 0, 1, 2, 3
- [ ] For ever
> The end isn't included. That's practical: 0..3 has exactly 3 rounds.
:::

:::exercise FizzBuzz, the famous one
Give back how many numbers from 1 to `n` can be divided by 3 **or** by 5. (`x % 3 == 0` means "x can be divided by 3".)
```rust starter
fn count(n: i32) -> i32 {
    let mut found = 0;
    for x in 1..n {
        if x % 3 == 0 {
            found += 1;
        }
    }
    found
}
```
```rust solution
fn count(n: i32) -> i32 {
    let mut found = 0;
    for x in 1..=n {
        if x % 3 == 0 || x % 5 == 0 {
            found += 1;
        }
    }
    found
}
```
```rust tests
fn main() {
    check_eq!(count(2), 0);
    check_eq!(count(3), 1);
    check_eq!(count(5), 2);
    check_eq!(count(15), 7);
    check_eq!(count(100), 47);
    cm::done();
}
```
- **L2** The empty box.
- **L3** `..=` so that `n` itself is included.
- **L4** Or: a number that both divide (15) is counted once.
- **L5** One more found.
- **L8** The result: no semicolon.
:::
