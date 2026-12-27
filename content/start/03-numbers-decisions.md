---
title: Numbers and decisions
time: 15 min
idea: Whole numbers and decimal numbers are different kinds of things. if chooses what happens.
---
Rust knows several **types** of values. Four are enough for a long time:

| Type | What it is | Examples |
|---|---|---|
| `i32` | whole number | `7`, `-3` |
| `f64` | number with a decimal point | `2.5`, `4.0` |
| `bool` | yes or no | `true`, `false` |
| `String` | text | `"Anna"` (more about this in lesson 6) |

```rust
fn main() {
    let apples = 7;
    let people = 2;
    println!("Each gets {}, {} left over", apples / people, apples % people);

    let litres = 7.0;
    println!("Each gets {} litres", litres / 2.0);
}
```

Dividing **whole** numbers gives a whole number: the rest is dropped (and `%` tells you what it was). With a decimal point you get the exact result. Rust never mixes the two kinds by itself:

```rust error E0277
fn main() {
    let price = 2.5;
    let pieces = 4;
    println!("{}", price * pieces);
}
```

You must say what you mean: `price * pieces as f64` turns the whole number into a decimal one.

## If … else

```rust
fn main() {
    let temperature = 12;
    if temperature > 25 {
        println!("T-shirt");
    } else if temperature > 10 {
        println!("Jacket");
    } else {
        println!("Coat, scarf, gloves");
    }
}
```

Change the temperature and watch. The comparisons are `>`, `<`, `>=`, `<=`, `==` (equal, with **two** signs) and `!=` (not equal). Combine them with `&&` (and), `||` (or), `!` (not).

:::quiz single
What does `10 / 4` give in Rust?
- [x] 2
- [ ] 2.5
- [ ] 3
- [ ] An error
> Two whole numbers: the result is whole. `10.0 / 4.0` gives 2.5.
:::

:::exercise Bus ticket
Children under 6 travel free (0), under 18 for 2, everybody else for 4. From 65 on it's 2 again. Complete the machine.
```rust starter
fn ticket(age: i32) -> i32 {
    if age < 6 {
        0
    } else {
        4
    }
}
```
```rust solution
fn ticket(age: i32) -> i32 {
    if age < 6 {
        0
    } else if age < 18 || age >= 65 {
        2
    } else {
        4
    }
}
```
```rust tests
fn main() {
    check_eq!(ticket(5), 0);
    check_eq!(ticket(6), 2);
    check_eq!(ticket(17), 2);
    check_eq!(ticket(18), 4);
    check_eq!(ticket(64), 4);
    check_eq!(ticket(65), 2);
    cm::done();
}
```
- **L1** `age: i32` is what goes into the machine.
- **L2–L3** Small children: 0. No semicolon: this is a result.
- **L4–L5** Two groups pay the same price, so `||` (or) joins them.
- **L6–L7** Everybody else. The tests try exactly the ages at the borders, because that's where mistakes hide.
:::
