---
title: Lending
time: 18 min
idea: & lends a value for looking, &mut lends it for changing. Many may look, or one may change.
---
Giving things away all the time is a nuisance. In real life you *lend* them: your friend looks, and the book stays yours.

```rust
fn length(text: &String) -> usize {           // & : "I only want to look"
    text.len()
}

fn main() {
    let book = String::from("Moby Dick");
    let n = length(&book);                    // & : "you may look at it"
    println!("{book} has {n} letters");       // still mine
}
```

`&book` is a **reference**: a finger that points at the book. In functions one usually writes `&str` instead of `&String`: it accepts every kind of text.

## Lending for changing

If someone is to write in your book, both must say so: `&mut`.

```rust
fn shout(text: &mut String) {
    text.push('!');
}

fn main() {
    let mut word = String::from("Hey");
    shout(&mut word);
    shout(&mut word);
    println!("{word}");
}
```

## The one rule

> **Many may look, or one may change. Never both at the same time.**

Think of a whiteboard. Ten people can read it. But if somebody wipes and writes, the others must wait, otherwise they read half sentences. Rust checks this rule *before* the program runs:

```rust error E0502
fn main() {
    let mut names = vec!["Ann", "Bob"];
    let first = &names[0];                    // somebody looks …
    names.push("Cid");                        // … while somebody changes
    println!("{first}");
}
```

Is that petty? No: when a list grows, it may have to move to a bigger place in memory. `first` would then point at a place that belongs to someone else. In other languages this program compiles, and *sometimes* crashes. The solution is simply the order:

```rust
fn main() {
    let mut names = vec!["Ann", "Bob"];
    let first = &names[0];
    println!("{first}");                      // finished looking
    names.push("Cid");                        // now changing is fine
    println!("{names:?}");                    // {:?} prints whole lists
}
```

:::quiz multi
What's allowed?
- [x] Three `&` references to the same text at the same time
- [ ] An `&mut` while others are still looking
- [x] An `&mut` after the last look
- [ ] Two `&mut` at the same time
> Many readers or one writer.
:::

:::exercise Everybody gets a rise
`raise` receives a list for changing, and adds `amount` to every number. `for x in list.iter_mut()` gives you one changeable element after the other; `*x` is the value behind the reference.
```rust starter
fn raise(list: &mut Vec<i32>, amount: i32) {
    for x in list.iter_mut() {
        *x = amount;
    }
}
```
```rust solution
fn raise(list: &mut Vec<i32>, amount: i32) {
    for x in list.iter_mut() {
        *x += amount;
    }
}
```
```rust tests
fn main() {
    let mut pay = vec![10, 20, 30];
    raise(&mut pay, 5);
    check_eq!(pay, vec![15, 25, 35]);
    raise(&mut pay, 0);
    check_eq!(pay.len(), 3);
    cm::done();
}
```
- **L1** `&mut`: the list is lent for changing. Nothing has to be given back; the owner sees the change.
- **L2** `iter_mut` hands out one `&mut` after the other, never two at the same time.
- **L3** `*x` means "the thing the finger points at". `+=` adds; the starter replaced the value.
:::

:::note You've made it over the hill
Lessons 7 and 8 are what everybody finds difficult about Rust. Nobody has it at once. It comes by writing programs and reading the messages. Modules 5 and 6 explain it in depth, whenever you like.
:::
