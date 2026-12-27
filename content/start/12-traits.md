---
title: Things that can do something
time: 15 min
idea: A trait is a promise. Whoever keeps it can be used wherever it's asked for.
---
A socket in the wall doesn't care whether you plug in a lamp or a toaster. It only asks for the right plug. In Rust such a "plug" is called a **trait**:

```rust
trait Speak {
    fn speak(&self) -> String;                // the promise
}

struct Dog;
struct Robot { number: u32 }

impl Speak for Dog {
    fn speak(&self) -> String { "Woof".to_string() }
}
impl Speak for Robot {
    fn speak(&self) -> String { format!("I am number {}", self.number) }
}

fn introduce(someone: &impl Speak) {          // anyone who can speak
    println!("It says: {}", someone.speak());
}

fn main() {
    introduce(&Dog);
    introduce(&Robot { number: 5 });
}
```

You've used traits all the time: `{}` in `println!` works for everything with the trait `Display`, `{:?}` for `Debug`, `==` for `PartialEq`. The line `#[derive(…)]` lets Rust write these for you:

```rust
#[derive(Debug, Clone, PartialEq)]
struct Point { x: i32, y: i32 }

fn main() {
    let p = Point { x: 1, y: 2 };
    let q = p.clone();
    println!("{p:?} equal to {q:?}? {}", p == q);
}
```

## One function for many types

```rust
fn largest<T: PartialOrd + Copy>(list: &[T]) -> T {
    let mut best = list[0];
    for &x in list {
        if x > best { best = x; }
    }
    best
}

fn main() {
    println!("{}", largest(&[3, 9, 4]));
    println!("{}", largest(&[2.5, 1.5]));
    println!("{}", largest(&['r', 'u', 's', 't']));
}
```

Read `<T: PartialOrd + Copy>` as: "for any type `T` whose values can be compared and copied".

:::quiz single
What does `fn f(x: &impl Speak)` accept?
- [ ] Only a `Dog`
- [ ] Every type
- [x] Every type that has the trait `Speak`
- [ ] Only texts
> The promise counts, not the type.
:::

:::exercise Anything with a price
Implement the trait `Priced` for `Book` (its price) and for `Bundle` (the sum of all books, minus 10 %, in whole cents rounded down).
```rust starter
trait Priced {
    fn cents(&self) -> u32;
}

struct Book { price: u32 }
struct Bundle { books: Vec<Book> }

impl Priced for Book {
    fn cents(&self) -> u32 { 0 }
}
impl Priced for Bundle {
    fn cents(&self) -> u32 { 0 }
}
```
```rust solution
trait Priced {
    fn cents(&self) -> u32;
}

struct Book { price: u32 }
struct Bundle { books: Vec<Book> }

impl Priced for Book {
    fn cents(&self) -> u32 { self.price }
}
impl Priced for Bundle {
    fn cents(&self) -> u32 {
        let mut sum = 0;
        for b in &self.books {
            sum += b.cents();
        }
        sum * 9 / 10
    }
}
```
```rust tests
fn main() {
    check_eq!(Book { price: 1200 }.cents(), 1200);
    let b = Bundle { books: vec![Book { price: 1000 }, Book { price: 505 }] };
    check_eq!(b.cents(), 1354);
    check_eq!(Bundle { books: vec![] }.cents(), 0);
    cm::done();
}
```
- **L9** A book simply shows its price.
- **L13–L16** The bundle asks each book. It uses the same promise that it keeps itself.
- **L17** First times 9, then divided by 10: in whole numbers the order matters.
:::
