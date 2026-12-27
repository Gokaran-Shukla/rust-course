---
title: One of several
time: 15 min
idea: An enum is a value that's one of several possibilities. match makes sure that you think of all of them.
---
A traffic light is red **or** yellow **or** green. Nothing else. You could write numbers, 0, 1, 2, but then somebody will write 7. Better:

```rust
enum Light {
    Red,
    Yellow,
    Green,
}

fn advice(l: Light) -> &'static str {
    match l {
        Light::Red => "stop",
        Light::Yellow => "watch out",
        Light::Green => "go",
    }
}

fn main() {
    println!("{}", advice(Light::Red));
    println!("{}", advice(Light::Yellow));
    println!("{}", advice(Light::Green));
}
```

`match` compares from top to bottom and takes the first arm that fits. (`&'static str` is simply "a fixed text"; don't mind the sign yet.)

**The best thing about it**: forget one, and Rust tells you:

```rust error E0004
enum Light { Red, Yellow, Green }

fn main() {
    let l = Light::Yellow;
    match l {
        Light::Red => println!("stop"),
        Light::Green => println!("go"),
    }
}
```

"pattern `Light::Yellow` not covered". In a large program with fifty such places the compiler finds them *all* as soon as you add a fourth colour.

## Possibilities with luggage

Each possibility can carry its own data:

```rust
enum Message {
    Text(String),
    Picture { width: u32, height: u32 },
    Goodbye,
}

fn show(m: Message) {
    match m {
        Message::Text(t) => println!("they wrote: {t}"),
        Message::Picture { width, height } => println!("a picture, {width} x {height}"),
        Message::Goodbye => println!("they left"),
    }
}

fn main() {
    show(Message::Text(String::from("hi!")));
    show(Message::Picture { width: 800, height: 600 });
    show(Message::Goodbye);
}
```

`match` unpacks the luggage at the same time. It works with numbers too, and `_` means "everything else":

```rust
fn main() {
    for n in [1, 2, 7, 50] {
        let word = match n {
            1 => "one",
            2 => "two",
            3..=9 => "a few",
            _ => "many",
        };
        println!("{n}: {word}");
    }
}
```

:::quiz single
What does `_` mean in a `match`?
- [ ] Zero
- [ ] An error
- [x] Everything that hasn't been mentioned yet
- [ ] A blank
> So it stands at the end.
:::

:::exercise Areas
Complete `area` for all three shapes. (π is `std::f64::consts::PI`.)
```rust starter
enum Shape {
    Circle(f64),
    Square(f64),
    Rectangle(f64, f64),
}

fn area(s: Shape) -> f64 {
    match s {
        Shape::Square(a) => a * a,
        _ => 0.0,
    }
}
```
```rust solution
enum Shape {
    Circle(f64),
    Square(f64),
    Rectangle(f64, f64),
}

fn area(s: Shape) -> f64 {
    match s {
        Shape::Circle(r) => std::f64::consts::PI * r * r,
        Shape::Square(a) => a * a,
        Shape::Rectangle(a, b) => a * b,
    }
}
```
```rust tests
fn main() {
    check_eq!(area(Shape::Square(3.0)), 9.0);
    check_eq!(area(Shape::Rectangle(2.0, 5.0)), 10.0);
    check_approx!(area(Shape::Circle(1.0)), 3.14159265, 1e-6);
    cm::done();
}
```
- **L9** The number inside `Circle` gets the name `r`.
- **L10–L11** The same for the others.
- No `_` any more: if somebody adds a triangle later, Rust will point at this function.
:::
