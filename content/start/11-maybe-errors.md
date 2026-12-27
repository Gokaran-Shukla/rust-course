---
title: Maybe, and what if it fails
time: 18 min
idea: Option says there may be nothing. Result says it may fail. Rust never lets you forget either.
---
What's the first element of an empty list? In many languages: a special "nothing" that later blows up somewhere else. Its inventor has called it his *billion-dollar mistake*. Rust has no such thing. It has an ordinary enum:

```rust norun
enum Option<T> {
    Some(T),      // there is something, and here it is
    None,         // there's nothing
}
```

```rust
fn main() {
    let full = vec![7, 8];
    let empty: Vec<i32> = vec![];

    for list in [full, empty] {
        match list.first() {
            Some(x) => println!("the first is {x}"),
            None => println!("the list is empty"),
        }
    }
}
```

`T` stands for "any type". You *can't* use the number inside without unpacking it, and so you can't forget the case "nothing".

Short forms for every day:

```rust
fn main() {
    let list = vec![3, 1, 2];
    if let Some(x) = list.iter().max() {      // only if there is something
        println!("largest: {x}");
    }
    let n = list.get(10).copied().unwrap_or(0);   // or else this value
    println!("the eleventh, or 0: {n}");
}
```

## It may fail

Turning a text into a number may go wrong. The answer is a **`Result`**: `Ok(value)` or `Err(reason)`.

```rust
fn main() {
    for text in ["42", "forty-two"] {
        match text.parse::<i32>() {
            Ok(n) => println!("{n} + 1 = {}", n + 1),
            Err(e) => println!("'{text}' isn't a number: {e}"),
        }
    }
}
```

## The question mark

In a longer function you'd often write "if it failed, give the error back at once". That's so frequent that it has its own sign, `?`:

```rust
fn add(a: &str, b: &str) -> Result<i32, std::num::ParseIntError> {
    let x: i32 = a.trim().parse()?;           // failed? then leave with the error
    let y: i32 = b.trim().parse()?;
    Ok(x + y)
}

fn main() {
    println!("{:?}", add("2", " 40 "));
    println!("{:?}", add("2", "apples"));
}
```

:::warn About unwrap()
In many examples you see `.unwrap()`: "I'm sure there's something; if not, stop the program." Fine for trying things out. In a finished program, handle the case.
:::

:::quiz single
A function looks for a customer by number. Which result type fits?
- [ ] `Customer`
- [x] `Option<Customer>`
- [ ] `bool`
- [ ] `String`
> There may be no such customer. If there are different *reasons* for a failure, use `Result`.
:::

:::exercise Average, honestly
The average of an empty list doesn't exist. Say so with `None`.
```rust starter
fn average(list: &[f64]) -> Option<f64> {
    let mut sum = 0.0;
    for x in list {
        sum += x;
    }
    Some(sum / list.len() as f64)
}
```
```rust solution
fn average(list: &[f64]) -> Option<f64> {
    if list.is_empty() {
        return None;
    }
    let mut sum = 0.0;
    for x in list {
        sum += x;
    }
    Some(sum / list.len() as f64)
}
```
```rust tests
fn main() {
    check_eq!(average(&[2.0, 4.0]), Some(3.0));
    check_eq!(average(&[5.0]), Some(5.0));
    check_eq!(average(&[]), None);
    cm::done();
}
```
- **L1** `&[f64]` is a view of a list, as `&str` is a view of a text.
- **L2–L4** The special case first. Without it, 0/0 would give the strange number `NaN` ("not a number").
- **L9** Everything fine: wrap the result in `Some`.
:::
