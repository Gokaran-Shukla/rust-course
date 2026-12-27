---
title: Whose is it?
time: 18 min
idea: Every value has exactly one owner. Give it away, and you no longer have it.
---
This is the idea that makes Rust special. It's not hard: you know it from everyday life.

You have a book. You **give** it to a friend. Now your friend has it, and you don't. If you want to read on, bad luck.

```rust error E0382
fn main() {
    let book = String::from("Moby Dick");
    let friend = book;                        // the book changes hands
    println!("{book}");                       // … but it isn't here any more
    println!("{friend}");
}
```

Rust says "borrow of moved value: `book`". *Moved* means: given away. Go through it step by step:

:::mem Giving a String away: there's only one text, and it changes its owner
```rust
fn main() {
    let book = String::from("Moby");
    let friend = book;
    println!("{friend}");
}
```
@ 2 | book owns the text
stack main
  book : String = ptr->#b1 | len=4 *
heap
  #b1 : [u8; 4] = M | o | b | y
@ 3 | now friend owns it; book is empty-handed
stack main
  book : String = moved *
  friend : String = ptr->#b1 | len=4 *
heap
  #b1 : [u8; 4] = M | o | b | y
@ 5 | friend goes away at the closing brace, and the text is thrown away: once, by its only owner
stack main
heap
  #b1 (freed) : [u8; 4] = ? | ? | ? | ?
:::

**What's it good for?** Memory must be tidied up when nobody needs it any more. In some languages you do that yourself, and forget it, or do it twice: this is the reason for about two thirds of all serious security holes in big programs. Other languages employ a cleaner who interrupts the program now and then. In Rust the rule is simple: **when the owner goes, the value goes.** One owner, so it happens exactly once.

## Functions take, too

```rust
fn eat(food: String) {
    println!("I eat the {food}. Gone.");
}

fn main() {
    let cake = String::from("cake");
    eat(cake);
    // println!("{cake}");                    // try it: remove the first two slashes
}
```

## Three ways out

1. **Make a copy**: `let friend = book.clone();` Now there are two books.
2. **Lend it** instead of giving it away. That's the next lesson, and nearly always the best way.
3. **Get it back**: a function can return it.

**Simple things copy themselves.** Numbers, `bool` and single characters are so small that Rust copies them automatically. So this works:

```rust
fn main() {
    let a = 5;
    let b = a;
    println!("{a} and {b}");
}
```

:::quiz single
After `let t = s;` (where `s` is a `String`), who owns the text?
- [ ] Both
- [ ] `s`
- [x] `t`
- [ ] Nobody
> It was given to `t`. `s` can't be used any more.
:::

:::exercise Sign the book
`sign` receives a book and gives it back with ` (signed)` at the end. The starter returns a different one. Use the book that you were given.
```rust starter
fn sign(book: String) -> String {
    String::from("(signed)")
}
```
```rust solution
fn sign(mut book: String) -> String {
    book.push_str(" (signed)");
    book
}
```
```rust tests
fn main() {
    check_eq!(sign(String::from("Moby Dick")), "Moby Dick (signed)");
    let b = sign(String::from("Emma"));
    check_eq!(sign(b), "Emma (signed) (signed)");
    cm::done();
}
```
- **L1** `mut book`: the function now *owns* the book, so it may write in it.
- **L2** Add something at the end.
- **L3** Give it back. Without this line the book would be thrown away when the function ends.
:::
