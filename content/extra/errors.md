You have a red message in front of you. That's normal: the compiler refuses to build something that would fail later. Find your error code below, or type a word from the message into the filter.

**How to read a Rust error**, in this order:

1. The **first line** says *what* is wrong, with a code such as `E0382`.
2. The **arrow** `-->` says *where*. The little `^^^^` marks point at the exact place; `----` marks show other places that play a role.
3. The lines with **`help:`** often contain the finished solution.
4. Several errors? Repair the **first** one, and compile again. The others are often only consequences.

On your computer, `rustc --explain E0382` shows a long explanation for every code.


## Giving away and using up (ownership)

### E0382: borrow of moved value
You've given the value away, and now you want to use it once more. A `String`, a `Vec` and most other types have exactly one owner.

```rust error E0382
fn main() {
    let name = String::from("Ada");
    let other = name;
    println!("{name} {other}");
}
```

**Fix.** Usually lending is enough: `&`.

```rust
fn main() {
    let name = String::from("Ada");
    let other = &name;
    println!("{name} {other}");
}
```

**Fix.** If you really need two of them, make a copy with `clone()`.

```rust
fn main() {
    let name = String::from("Ada");
    let other = name.clone();
    println!("{name} {other}");
}
```

### E0382: value used after a for loop
`for x in list` *takes* the list and uses it up. Afterwards it's gone.

```rust error E0382
fn main() {
    let list = vec![1, 2, 3];
    for x in list {
        println!("{x}");
    }
    println!("{} numbers", list.len());
}
```

**Fix.** Go through a lent list: `&list`.

```rust
fn main() {
    let list = vec![1, 2, 3];
    for x in &list {
        println!("{x}");
    }
    println!("{} numbers", list.len());
}
```

### E0382: value moved in the previous iteration of a loop
The first round gives the value away. For the second round nothing is left.

```rust error E0382
fn send(text: String) { println!("{text}"); }

fn main() {
    let hello = String::from("hello");
    for _ in 0..2 {
        send(hello);
    }
}
```

**Fix.** Let the function borrow. It only wants to read.

```rust
fn send(text: &str) { println!("{text}"); }

fn main() {
    let hello = String::from("hello");
    for _ in 0..2 {
        send(&hello);
    }
}
```

### E0505: cannot move out of a value because it is borrowed
Somebody is still looking at the value, and you give it away.

```rust error E0505
fn main() {
    let text = String::from("hello");
    let view = &text;
    drop(text);
    println!("{view}");
}
```

**Fix.** First finish looking, then give it away.

```rust
fn main() {
    let text = String::from("hello");
    let view = &text;
    println!("{view}");
    drop(text);
}
```

### E0507: cannot move out of something that's only borrowed
The struct has only been lent to you (`&self`), so you can't take a part out of it. That would leave a hole.

```rust error E0507
struct User { name: String }

impl User {
    fn name(&self) -> String { self.name }
}

fn main() {
    println!("{}", User { name: "Ada".to_string() }.name());
}
```

**Fix.** Show the part instead of taking it out.

```rust
struct User { name: String }

impl User {
    fn name(&self) -> &str { &self.name }
}

fn main() {
    println!("{}", User { name: "Ada".to_string() }.name());
}
```

**Fix.** With `&mut self` you may take it out if you leave something else there: `std::mem::take` leaves an empty value.

```rust
struct User { name: String }

impl User {
    fn take_name(&mut self) -> String { std::mem::take(&mut self.name) }
}

fn main() {
    let mut u = User { name: "Ada".to_string() };
    println!("{} | {}", u.take_name(), u.name.len());
}
```

### E0381: used before it was given a value
You've made a name, but not in all cases a value for it.

```rust error E0381
fn main() {
    let price: i32;
    let member = true;
    if member {
        price = 5;
    }
    println!("{price}");
}
```

**Fix.** Let `if … else` give the value. Then no case can be forgotten.

```rust
fn main() {
    let member = true;
    let price = if member { 5 } else { 8 };
    println!("{price}");
}
```

### E0384: cannot assign twice to immutable variable
Without `mut` a name keeps its value for ever.

```rust error E0384
fn main() {
    let count = 0;
    count += 1;
    println!("{count}");
}
```

**Fix.** Say that it may change.

```rust
fn main() {
    let mut count = 0;
    count += 1;
    println!("{count}");
}
```

## Lending (borrowing)

### E0502: cannot borrow as mutable because it is also borrowed as immutable
One part of the program is looking, another one wants to change. Many may look, *or* one may change.

```rust error E0502
fn main() {
    let mut list = vec![1, 2, 3];
    let first = &list[0];
    list.push(4);
    println!("{first}");
}
```

**Fix.** A number is small: copy it instead of pointing at it.

```rust
fn main() {
    let mut list = vec![1, 2, 3];
    let first = list[0];
    list.push(4);
    println!("{first} {}", list.len());
}
```

**Fix.** Or change the order: look first, then change.

```rust
fn main() {
    let mut list = vec![1, 2, 3];
    println!("{}", list[0]);
    list.push(4);
    println!("{}", list.len());
}
```

### E0502: changing a list while going through it
The loop is looking at the list, and you push into it. In other languages this gives endless loops or crashes.

```rust error E0502
fn main() {
    let mut list = vec![1, 2, 3];
    for x in &list {
        if *x == 2 {
            list.push(20);
        }
    }
}
```

**Fix.** Collect the changes first, and apply them after the loop.

```rust
fn main() {
    let mut list = vec![1, 2, 3];
    let extra: Vec<i32> = list.iter().filter(|x| **x == 2).map(|x| x * 10).collect();
    list.extend(extra);
    println!("{list:?}");
}
```

**Fix.** For removing there's `retain`: keep what fulfils the condition.

```rust
fn main() {
    let mut list = vec![1, 2, 3];
    list.retain(|x| *x != 2);
    println!("{list:?}");
}
```

### E0499: cannot borrow as mutable more than once at a time
Two people want to write on the same sheet at the same time.

```rust error E0499
fn main() {
    let mut v = vec![1, 2, 3];
    let a = &mut v[0];
    let b = &mut v[2];
    std::mem::swap(a, b);
    println!("{v:?}");
}
```

**Fix.** For lists there are methods that hand out *different* parts safely.

```rust
fn main() {
    let mut v = vec![1, 2, 3];
    v.swap(0, 2);
    let (left, right) = v.split_at_mut(1);
    left[0] += right[0];
    println!("{v:?}");
}
```

### E0506: cannot assign to it because it is borrowed
You change a value while a reference to it is still in use.

```rust error E0506
fn main() {
    let mut score = 10;
    let shown = &score;
    score = 20;
    println!("{shown}");
}
```

**Fix.** If you want the *old* value, copy it.

```rust
fn main() {
    let mut score = 10;
    let shown = score;
    score = 20;
    println!("{shown} {score}");
}
```

### E0596: cannot borrow as mutable, as it is not declared as mutable
The method wants to change the value, but its name was made without `mut`.

```rust error E0596
fn main() {
    let list = Vec::new();
    list.push(1);
    println!("{list:?}");
}
```

**Fix.** Add `mut`. In a function's parameter it's `&mut` instead of `&`.

```rust
fn add_one(list: &mut Vec<i32>) {
    list.push(1);
}

fn main() {
    let mut list = Vec::new();
    add_one(&mut list);
    println!("{list:?}");
}
```

### E0594: cannot assign to a field behind a & reference
`&self` means "only look", but the method changes something.

```rust error E0594
struct Counter { n: u32 }

impl Counter {
    fn up(&self) { self.n += 1; }
}

fn main() {
    let c = Counter { n: 0 };
    c.up();
    println!("{}", c.n);
}
```

**Fix.** `&mut self`, and `let mut` for the owner.

```rust
struct Counter { n: u32 }

impl Counter {
    fn up(&mut self) { self.n += 1; }
}

fn main() {
    let mut c = Counter { n: 0 };
    c.up();
    println!("{}", c.n);
}
```

## How long things live

### E0597: borrowed value does not live long enough
You keep a reference, but the thing it points at is thrown away earlier, at the closing brace.

```rust error E0597
fn main() {
    let r;
    {
        let text = String::from("short life");
        r = &text;
    }
    println!("{r}");
}
```

**Fix.** Create the value outside, so that it lives as long as the reference.

```rust
fn main() {
    let text = String::from("long life");
    let r;
    {
        r = &text;
    }
    println!("{r}");
}
```

### E0515: cannot return a reference to a local variable
The function makes something, returns a finger pointing at it, and then throws it away. The finger would point at nothing.

```rust error E0515
fn greeting(name: &str) -> &str {
    let text = format!("Hello {name}");
    &text
}

fn main() {
    println!("{}", greeting("Ada"));
}
```

**Fix.** Give the thing itself back. That's cheap: only three numbers move.

```rust
fn greeting(name: &str) -> String {
    format!("Hello {name}")
}

fn main() {
    println!("{}", greeting("Ada"));
}
```

### E0106: missing lifetime specifier
The function returns a reference, and Rust can't tell *whose* it is: from `a` or from `b`?

```rust error E0106
fn longer(a: &str, b: &str) -> &str {
    if a.len() > b.len() { a } else { b }
}

fn main() {
    println!("{}", longer("one", "three"));
}
```

**Fix.** Give the relationship a name. `'a` says: the answer is valid as long as both inputs are.

```rust
fn longer<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() > b.len() { a } else { b }
}

fn main() {
    println!("{}", longer("one", "three"));
}
```

### E0106: a struct with a reference in it
A struct that contains a reference must say so on its label.

```rust error E0106
struct Word { text: &str }

fn main() {
    println!("{}", Word { text: "hi" }.text);
}
```

**Fix.** At the beginning, own the data: `String`. That saves you a lot of trouble.

```rust
struct Word { text: String }

fn main() {
    println!("{}", Word { text: "hi".to_string() }.text);
}
```

**Fix.** If it should only point: a lifetime.

```rust
struct Word<'a> { text: &'a str }

fn main() {
    println!("{}", Word { text: "hi" }.text);
}
```

### E0716: temporary value dropped while borrowed
You point at a value that has no name. It's thrown away at the end of the line.

```rust error E0716
fn main() {
    let words: Vec<&str> = String::from("a b c").split(' ').collect();
    println!("{words:?}");
}
```

**Fix.** Give it a name, and it lives on.

```rust
fn main() {
    let text = String::from("a b c");
    let words: Vec<&str> = text.split(' ').collect();
    println!("{words:?}");
}
```

### E0373: closure may outlive the current function
The new thread may run longer than the function, but it only *borrows* from it.

```rust error E0373
use std::thread;

fn main() {
    let list = vec![1, 2, 3];
    let t = thread::spawn(|| println!("{list:?}"));
    t.join().unwrap();
}
```

**Fix.** `move` gives the thread everything that it uses.

```rust
use std::thread;

fn main() {
    let list = vec![1, 2, 3];
    let t = thread::spawn(move || println!("{list:?}"));
    t.join().unwrap();
}
```

**Fix.** Or a scope that waits for all its threads. Then lending is allowed.

```rust
use std::thread;

fn main() {
    let list = vec![1, 2, 3];
    thread::scope(|s| {
        s.spawn(|| println!("{list:?}"));
    });
    println!("still mine: {}", list.len());
}
```

### lifetime may not live long enough
The function promises more than it can keep: the label says that the answer belongs to `a`, but it may return `b`. (This error has no code.)

```rust error
fn first<'a>(a: &'a str, b: &str) -> &'a str {
    if a.is_empty() { b } else { a }
}

fn main() {
    println!("{}", first("", "x"));
}
```

**Fix.** Tell the truth on the label: both.

```rust
fn first<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.is_empty() { b } else { a }
}

fn main() {
    println!("{}", first("", "x"));
}
```

## Types that don't fit

### E0308: mismatched types
Something of one kind stands where another kind is needed. The message shows both: *expected* and *found*.

```rust error E0308
fn main() {
    let age: i32 = "42";
    println!("{age}");
}
```

**Fix.** Convert on purpose. A text may not be a number, so there's a `Result` to deal with.

```rust
fn main() {
    let age: i32 = "42".parse().unwrap_or(0);
    println!("{age}");
}
```

### E0308: expected i32, found ()
The last line of the function ends with a semicolon. So it returns nothing: `()`.

```rust error E0308
fn double(x: i32) -> i32 {
    x * 2;
}

fn main() {
    println!("{}", double(4));
}
```

**Fix.** Remove the semicolon.

```rust
fn double(x: i32) -> i32 {
    x * 2
}

fn main() {
    println!("{}", double(4));
}
```

### E0308: if and else have incompatible types
Both ways through an `if` must lead to the same type.

```rust error E0308
fn main() {
    let n = 3;
    let text = if n > 2 { "many" } else { n };
    println!("{text}");
}
```

**Fix.** Turn both into the same thing.

```rust
fn main() {
    let n = 3;
    let text = if n > 2 { "many".to_string() } else { n.to_string() };
    println!("{text}");
}
```

### E0308: expected String, found &str
Text between quotation marks is a view (`&str`), not your own text (`String`).

```rust error E0308
fn greet(name: String) {
    println!("hi {name}");
}

fn main() {
    greet("Ada");
}
```

**Fix.** Best: let the function accept a view. Then both kinds fit.

```rust
fn greet(name: &str) {
    println!("hi {name}");
}

fn main() {
    greet("Ada");
    greet(&String::from("Bob"));
}
```

### E0277: cannot add a float to an integer
Rust never mixes kinds of numbers by itself.

```rust error E0277
fn main() {
    let sum: f64 = 10.0;
    let n: i32 = 4;
    println!("{}", sum / n);
}
```

**Fix.** Convert: `f64::from(n)` where it's always exact, otherwise `n as f64`.

```rust
fn main() {
    let sum: f64 = 10.0;
    let n: i32 = 4;
    println!("{}", sum / f64::from(n));
}
```

### E0277: the type cannot be indexed by i32
Positions in a list are never negative. So they have their own type: `usize`.

```rust error E0277
fn main() {
    let list = vec![10, 20, 30];
    let i: i32 = 1;
    println!("{}", list[i]);
}
```

**Fix.** Make it a `usize` from the beginning.

```rust
fn main() {
    let list = vec![10, 20, 30];
    let i: usize = 1;
    println!("{}", list[i]);
}
```

### E0277: doesn't implement Display
`{}` is for things with an official way to be shown to people. Your own type has none yet.

```rust error E0277
struct Point { x: i32, y: i32 }

fn main() {
    println!("{}", Point { x: 1, y: 2 });
}
```

**Fix.** For yourself, while programming: `Debug` and `{:?}`.

```rust
#[derive(Debug)]
struct Point { x: i32, y: i32 }

fn main() {
    let p = Point { x: 1, y: 2 };
    println!("{p:?} {}", p.x + p.y);
}
```

**Fix.** For others: implement `Display`.

```rust
use std::fmt;

struct Point { x: i32, y: i32 }

impl fmt::Display for Point {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "({}, {})", self.x, self.y)
    }
}

fn main() {
    println!("{}", Point { x: 1, y: 2 });
}
```

### E0277: the ? operator can only be used in a function that returns Result or Option
`?` means "leave the function with this error". But `main` hasn't promised to return any.

```rust error E0277
fn main() {
    let n: i32 = "5".parse()?;
    println!("{n}");
}
```

**Fix.** Let `main` return a `Result`.

```rust
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let n: i32 = "5".parse()?;
    println!("{n}");
    Ok(())
}
```

### E0277: Rc cannot be sent between threads safely
`Rc` counts its owners in a simple way that isn't safe with several threads.

```rust error E0277
use std::{rc::Rc, thread};

fn main() {
    let shared = Rc::new(5);
    let s = Rc::clone(&shared);
    thread::spawn(move || println!("{s}")).join().unwrap();
}
```

**Fix.** `Arc` does the same, but counts atomically.

```rust
use std::{sync::Arc, thread};

fn main() {
    let shared = Arc::new(5);
    let s = Arc::clone(&shared);
    thread::spawn(move || println!("{s}")).join().unwrap();
    println!("{shared}");
}
```

### E0282: type annotations needed
Rust guesses most types from the context. Here there isn't enough.

```rust error E0282
fn main() {
    let list = Vec::new();
    println!("{}", list.len());
}
```

**Fix.** Write the type down.

```rust
fn main() {
    let list: Vec<i32> = Vec::new();
    println!("{}", list.len());
}
```

### E0283: type annotations needed (for parse, sum, collect)
These methods can produce many different types. Which one do you want?

```rust error E0283
fn main() {
    let total = [1, 2, 3].iter().sum() + 1;
    println!("{total}");
}
```

**Fix.** On the left with `let x: T`, or directly at the method with the "turbofish" `::<T>`.

```rust
fn main() {
    let total = [1, 2, 3].iter().sum::<i32>() + 1;
    let words: Vec<&str> = "a b".split(' ').collect();
    println!("{total} {words:?}");
}
```

### E0369: binary operation == cannot be applied to type
Rust doesn't know when two of your things are equal.

```rust error E0369
struct Point { x: i32, y: i32 }

fn main() {
    println!("{}", Point { x: 1, y: 2 } == Point { x: 1, y: 2 });
}
```

**Fix.** `derive` lets it compare field by field.

```rust
#[derive(PartialEq)]
struct Point { x: i32, y: i32 }

fn main() {
    println!("{}", Point { x: 1, y: 2 } == Point { x: 1, y: 2 });
}
```

### E0369: cannot add &str to &str
Two views can't be joined: neither of them owns a place where the longer text could go.

```rust error E0369
fn main() {
    let a = "Hello, ";
    let b = "world";
    println!("{}", a + b);
}
```

**Fix.** `format!` makes a new text of any parts.

```rust
fn main() {
    let a = "Hello, ";
    let b = "world";
    println!("{}", format!("{a}{b}").to_uppercase());
}
```

### E0600: cannot apply unary operator - to type u32
Types that begin with `u` have no negative numbers.

```rust error E0600
fn main() {
    let x: u32 = 5;
    println!("{}", -x);
}
```

**Fix.** Use a type with a sign, `i32` or `i64`.

```rust
fn main() {
    let x: i32 = 5;
    println!("{}", -x);
}
```

### E0614: type cannot be dereferenced
`*` means "follow the finger". But this is no finger, it's the thing itself.

```rust error E0614
fn main() {
    let x = 5;
    println!("{}", *x + 1);
}
```

**Fix.** Leave the `*` out.

```rust
fn main() {
    let x = 5;
    println!("{}", x + 1);
}
```

### E0604: only u8 can be cast as char
Not every number is a character.

```rust error E0604
fn main() {
    let n: u32 = 65;
    println!("{}", n as char);
}
```

**Fix.** `char::from_u32` tells you whether there is one.

```rust
fn main() {
    let n: u32 = 65;
    println!("{:?} {}", char::from_u32(n), 65u8 as char);
}
```

### E0606: casting &i32 as i64 is invalid
You convert the finger, not the number that it points at. Typical inside `iter()`.

```rust error E0606
fn main() {
    let v = [1i32, 2];
    let wide: Vec<i64> = v.iter().map(|x| x as i64).collect();
    println!("{wide:?}");
}
```

**Fix.** Follow the reference first.

```rust
fn main() {
    let v = [1i32, 2];
    let wide: Vec<i64> = v.iter().map(|x| *x as i64).collect();
    println!("{wide:?}");
}
```

## Names, modules, arguments

### E0425: cannot find value in this scope
Rust doesn't know this name: a typing mistake, or the name lives only inside other braces.

```rust error E0425
fn main() {
    if 1 < 2 {
        let answer = 42;
        println!("{answer}");
    }
    println!("{answer}");
}
```

**Fix.** Make the name outside, where everybody can see it.

```rust
fn main() {
    let answer = if 1 < 2 { 42 } else { 0 };
    println!("{answer}");
}
```

### E0433: cannot find type HashMap
The type exists, but you haven't fetched it from its box.

```rust error E0433
fn main() {
    let mut m = HashMap::new();
    m.insert("a", 1);
    println!("{m:?}");
}
```

**Fix.** Write a `use` line at the top. The compiler's `help:` shows the exact one.

```rust
use std::collections::HashMap;

fn main() {
    let mut m = HashMap::new();
    m.insert("a", 1);
    println!("{m:?}");
}
```

### E0432: unresolved import
The path in `use` is wrong, or the library is missing in `Cargo.toml` (then: `cargo add name`).

```rust error E0432
use std::colections::HashMap;

fn main() {
    println!("{}", HashMap::<i32, i32>::new().len());
}
```

**Fix.** Correct the path.

```rust
use std::collections::HashMap;

fn main() {
    println!("{}", HashMap::<i32, i32>::new().len());
}
```

### E0603: function is private
Everything in a module is private until you say `pub`.

```rust error E0603
mod bank {
    fn balance() -> i32 { 100 }
}

fn main() {
    println!("{}", bank::balance());
}
```

**Fix.** Make public what others need, and only that.

```rust
mod bank {
    pub fn balance() -> i32 { 100 }
}

fn main() {
    println!("{}", bank::balance());
}
```

### E0616: field is private
Fields are private too. The author wants to make sure that nobody writes nonsense into them.

```rust error E0616
mod bank {
    pub struct Account { balance: i32 }
    impl Account {
        pub fn new() -> Self { Account { balance: 0 } }
    }
}

fn main() {
    println!("{}", bank::Account::new().balance);
}
```

**Fix.** Offer a method for looking.

```rust
mod bank {
    pub struct Account { balance: i32 }
    impl Account {
        pub fn new() -> Self { Account { balance: 0 } }
        pub fn balance(&self) -> i32 { self.balance }
    }
}

fn main() {
    println!("{}", bank::Account::new().balance());
}
```

### E0599: no method found
This type can't do that. A typing mistake, the wrong type, or the trait with the method isn't in view.

```rust error E0599
fn main() {
    let v = vec![3, 1, 2];
    println!("{:?}", v.length());
}
```

**Fix.** Look at the suggestions in the message, or at the type's page on [docs.rs](https://doc.rust-lang.org/std/).

```rust
fn main() {
    let v = vec![3, 1, 2];
    println!("{:?}", v.len());
}
```

### E0599: method exists, but its trait bounds were not satisfied
The method would exist if your type could do a bit more. For `clone()` it needs `Clone`.

```rust error E0599
struct Cat;

fn main() {
    let a = Cat;
    let _b = a.clone();
}
```

**Fix.** Add the ability.

```rust
#[derive(Clone, Debug)]
struct Cat;

fn main() {
    let a = Cat;
    let b = a.clone();
    println!("{a:?} {b:?}");
}
```

### E0061: this function takes 2 arguments but 1 was supplied
Something is missing when you call the function, or it's too much. Rust has no optional arguments.

```rust error E0061
fn greet(name: &str, times: u32) {
    for _ in 0..times { println!("hi {name}"); }
}

fn main() {
    greet("Ada");
}
```

**Fix.** Say everything. If "once" is usual, offer a second function, or `Option<u32>`.

```rust
fn greet(name: &str, times: Option<u32>) {
    for _ in 0..times.unwrap_or(1) { println!("hi {name}"); }
}

fn main() {
    greet("Ada", None);
    greet("Bob", Some(2));
}
```

### E0063: missing field in initializer
A struct is always filled in completely.

```rust error E0063
struct Settings { width: u32, height: u32, dark: bool }

fn main() {
    let s = Settings { width: 800, height: 600 };
    println!("{} {} {}", s.width, s.height, s.dark);
}
```

**Fix.** Name the field, or take the rest from a default.

```rust
#[derive(Default)]
struct Settings { width: u32, height: u32, dark: bool }

fn main() {
    let s = Settings { width: 800, height: 600, ..Default::default() };
    println!("{} {} {}", s.width, s.height, s.dark);
}
```

## Enums and match

### E0004: non-exhaustive patterns
You haven't thought of every possibility.

```rust error E0004
fn main() {
    let n: Option<i32> = None;
    match n {
        Some(x) => println!("{x}"),
    }
}
```

**Fix.** Add the missing arm, or `_` for all the rest.

```rust
fn main() {
    let n: Option<i32> = None;
    match n {
        Some(x) => println!("{x}"),
        None => println!("nothing"),
    }
}
```

### E0005: refutable pattern in local binding
`let Some(x) = …` only works if there *is* something. What if not?

```rust error E0005
fn main() {
    let list = [1, 2];
    let Some(x) = list.first();
    println!("{x}");
}
```

**Fix.** `let … else` says what to do in the other case.

```rust
fn main() {
    let list = [1, 2];
    let Some(x) = list.first() else {
        println!("empty");
        return;
    };
    println!("{x}");
}
```

### E0023: this pattern has 1 field, but the variant has 2
The pattern must have the same shape as the thing.

```rust error E0023
enum Shape { Rect(f64, f64) }

fn main() {
    let Shape::Rect(a) = Shape::Rect(2.0, 3.0);
    println!("{a}");
}
```

**Fix.** Name all fields. `_` for one you don't need, `..` for all the others.

```rust
enum Shape { Rect(f64, f64) }

fn main() {
    let Shape::Rect(a, b) = Shape::Rect(2.0, 3.0);
    println!("{}", a * b);
}
```

### E0072: recursive type has infinite size
A box that contains a whole box of the same kind, which contains one … How big would it be?

```rust error E0072
enum List { End, Item(i32, List) }

fn main() {
    let _l = List::Item(1, List::End);
}
```

**Fix.** Put the inner one somewhere else, and keep only a pointer: `Box`.

```rust
enum List { End, Item(i32, Box<List>) }

fn sum(l: &List) -> i32 {
    match l {
        List::End => 0,
        List::Item(x, rest) => x + sum(rest),
    }
}

fn main() {
    println!("{}", sum(&List::Item(1, Box::new(List::Item(2, Box::new(List::End))))));
}
```

## Traits and generics

### E0046: not all trait items implemented
You've promised to keep the trait, but one part is missing.

```rust error E0046
trait Animal {
    fn name(&self) -> String;
    fn legs(&self) -> u32;
}

struct Bird;

impl Animal for Bird {
    fn name(&self) -> String { "bird".to_string() }
}

fn main() {
    println!("{}", Bird.name());
}
```

**Fix.** Write the missing function, or give it a default in the trait.

```rust
trait Animal {
    fn name(&self) -> String;
    fn legs(&self) -> u32 { 4 }
}

struct Bird;

impl Animal for Bird {
    fn name(&self) -> String { "bird".to_string() }
    fn legs(&self) -> u32 { 2 }
}

fn main() {
    println!("{} {}", Bird.name(), Bird.legs());
}
```

### E0369: binary operation > cannot be applied to type T
"For any type" also means: for types that can't be compared.

```rust error E0369
fn larger<T>(a: T, b: T) -> T {
    if a > b { a } else { b }
}

fn main() {
    println!("{}", larger(1, 2));
}
```

**Fix.** Demand what you need.

```rust
fn larger<T: PartialOrd>(a: T, b: T) -> T {
    if a > b { a } else { b }
}

fn main() {
    println!("{} {}", larger(1, 2), larger("a", "b"));
}
```

### E0117: only traits defined in the current crate can be implemented for foreign types
Neither the trait nor the type is yours. If everybody could do this, two libraries would contradict each other.

```rust error E0117
use std::fmt;

impl fmt::Display for Vec<i32> {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, "list") }
}

fn main() {}
```

**Fix.** Wrap the type in a struct of your own.

```rust
use std::fmt;

struct Numbers(Vec<i32>);

impl fmt::Display for Numbers {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{} numbers", self.0.len())
    }
}

fn main() {
    println!("{}", Numbers(vec![1, 2]));
}
```

### E0119: conflicting implementations of trait
There would be two answers to the same question.

```rust error E0119
trait Hello { fn hello(&self) -> String; }

impl<T> Hello for T {
    fn hello(&self) -> String { "someone".to_string() }
}
impl Hello for i32 {
    fn hello(&self) -> String { "a number".to_string() }
}

fn main() {
    println!("{}", 1.hello());
}
```

**Fix.** Name the types instead of "all".

```rust
trait Hello { fn hello(&self) -> String; }

impl Hello for &str {
    fn hello(&self) -> String { "a text".to_string() }
}
impl Hello for i32 {
    fn hello(&self) -> String { "a number".to_string() }
}

fn main() {
    println!("{} {}", 1.hello(), "x".hello());
}
```

### E0038: the trait is not dyn compatible
A `dyn` value can be anything behind the curtain. A method that returns `Self` or has its own type parameter can't be called there, since nobody knows what comes out.

```rust error E0038
trait Shape {
    fn area(&self) -> f64;
    fn double(&self) -> Self;
}

fn total(list: &[Box<dyn Shape>]) -> f64 {
    list.iter().map(|s| s.area()).sum()
}

fn main() {
    println!("{}", total(&[]));
}
```

**Fix.** Mark such methods with `where Self: Sized`: they exist only for known types.

```rust
trait Shape {
    fn area(&self) -> f64;
    fn double(&self) -> Self where Self: Sized;
}

struct Square(f64);

impl Shape for Square {
    fn area(&self) -> f64 { self.0 * self.0 }
    fn double(&self) -> Self { Square(self.0 * 2.0) }
}

fn total(list: &[Box<dyn Shape>]) -> f64 {
    list.iter().map(|s| s.area()).sum()
}

fn main() {
    println!("{}", total(&[Box::new(Square(1.0).double())]));
}
```

## Special places

### E0728: await is only allowed inside async functions
Waiting politely (`.await`) only works in functions that are allowed to pause.

```rust error E0728
async fn load() -> i32 { 5 }

fn show() {
    println!("{}", load().await);
}

fn main() { show(); }
```

**Fix.** Make the function `async`, and start the outermost one with a runtime (here a tiny one of our own; in practice `#[tokio::main]`).

```rust
use std::{future::Future, pin::pin, task::{Context, Poll, Waker}};

async fn load() -> i32 { 5 }

async fn show() {
    println!("{}", load().await);
}

fn main() {
    let mut f = pin!(show());
    let mut cx = Context::from_waker(Waker::noop());
    while f.as_mut().poll(&mut cx) == Poll::Pending {}
}
```

### E0133: call to unsafe function requires unsafe block
This function has conditions that the compiler can't check. You must confirm that you've checked them.

```rust error E0133
fn main() {
    let v = [1, 2, 3];
    println!("{}", v.get_unchecked(1));
}
```

**Fix.** Nearly always there's a safe way. Take it.

```rust
fn main() {
    let v = [1, 2, 3];
    println!("{:?}", v.get(1));
}
```

### E0015: cannot call non-const function in constants
Constants are calculated while compiling. `String::from` needs memory that doesn't exist yet.

```rust error E0015
const NAME: String = String::from("Ada");

fn main() {
    println!("{NAME}");
}
```

**Fix.** Use a view, or a value that's created on first use.

```rust
use std::sync::LazyLock;

const NAME: &str = "Ada";
static LONG: LazyLock<String> = LazyLock::new(|| NAME.repeat(3));

fn main() {
    println!("{NAME} {}", *LONG);
}
```

## It compiles, but stops while running (panics)

### index out of bounds: the len is 3 but the index is 3
Positions run from 0 to length − 1.

```rust panic
fn main() {
    let v = vec![1, 2, 3];
    let i = v.len();
    println!("{}", v[i]);
}
```

**Fix.** Ask with `get`: the answer is an `Option`. Or go through with `for x in &v`, where nothing can go wrong.

```rust
fn main() {
    let v = vec![1, 2, 3];
    println!("{:?} {:?}", v.get(3), v.last());
}
```

### called Option::unwrap() on a None value
You were sure that there was something. There wasn't.

```rust panic
fn main() {
    let v: Vec<i32> = Vec::new();
    println!("{}", v.iter().max().unwrap());
}
```

**Fix.** Decide what should happen then.

```rust
fn main() {
    let v: Vec<i32> = Vec::new();
    match v.iter().max() {
        Some(m) => println!("{m}"),
        None => println!("no numbers"),
    }
}
```

### called Result::unwrap() on an Err value
Something failed, and you haven't planned for it. The text after it tells you what.

```rust panic
fn main() {
    let n: i32 = "12a".parse().unwrap();
    println!("{n}");
}
```

**Fix.** Handle it, or pass it on with `?`. While trying things out, `expect("…")` at least says what you expected.

```rust
fn main() {
    match "12a".parse::<i32>() {
        Ok(n) => println!("{n}"),
        Err(e) => println!("please type a number ({e})"),
    }
}
```

### attempt to subtract with overflow
`usize` and `u32` can't go below zero. Typical: `len() - 1` of an empty list.

```rust panic
fn main() {
    let v: Vec<i32> = Vec::new();
    let last = v.len() - 1;
    println!("{last}");
}
```

**Fix.** Say what should happen at the edge.

```rust
fn main() {
    let v: Vec<i32> = Vec::new();
    println!("{} {:?}", v.len().saturating_sub(1), v.len().checked_sub(1));
}
```

### attempt to divide by zero
For whole numbers there's no result. (With `f64` you get `inf` or `NaN`.)

```rust panic
fn mean(sum: i32, n: i32) -> i32 { sum / n }

fn main() {
    println!("{}", mean(10, 0));
}
```

**Fix.** Test first, or use `checked_div`.

```rust
fn mean(sum: i32, n: i32) -> Option<i32> { sum.checked_div(n) }

fn main() {
    println!("{:?} {:?}", mean(10, 0), mean(10, 5));
}
```

### byte index is not a char boundary
Text is stored as bytes, and an `é` takes two of them. You've cut through the middle of a character.

```rust panic
fn main() {
    let s = "Zoé";
    let n = s.len() - 1;
    println!("{}", &s[..n]);
}
```

**Fix.** Work with characters.

```rust
fn main() {
    let s = "Zoé";
    let short: String = s.chars().take(2).collect();
    println!("{short}, {} characters, {} bytes", s.chars().count(), s.len());
}
```

### RefCell already borrowed
A `RefCell` checks the rule "many look or one changes" while running. You broke it.

```rust panic
use std::cell::RefCell;

fn main() {
    let c = RefCell::new(vec![1]);
    let view = c.borrow();
    c.borrow_mut().push(2);
    println!("{}", view.len());
}
```

**Fix.** Keep each borrow as short as possible: one line, or a block of its own.

```rust
use std::cell::RefCell;

fn main() {
    let c = RefCell::new(vec![1]);
    let n = c.borrow().len();
    c.borrow_mut().push(n);
    println!("{:?}", c.borrow());
}
```

### the program hangs: a deadlock
No message at all. The thread waits for a lock that it holds itself: the first guard lives until the end of the block. (So there's no broken program to run here: it would never end.)

**Fix.** Let each guard end quickly: braces or `drop`.

```rust
use std::sync::Mutex;

fn main() {
    let m = Mutex::new(1);
    let old = *m.lock().unwrap();          // the guard is gone at the end of this line
    *m.lock().unwrap() = old + 1;
    println!("{:?}", m.lock().unwrap());
}
```
