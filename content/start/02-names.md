---
title: Names for things
time: 12 min
idea: let puts a name on a value. A name can only get a new value if you say mut.
---
If you cook for friends, you write "guests: 4" on a piece of paper, and look at it whenever you need the number. In Rust this piece of paper is `let`:

```rust
fn main() {
    let guests = 4;
    println!("We are {guests} people.");
    println!("We need {} plates.", guests * 2);
}
```

You may write the name directly into the braces: `{guests}`. A calculation goes after the comma.

## Changing a value

Names in Rust are **fixed** unless you say otherwise. Try this one. It *doesn't* work, on purpose:

```rust error E0384
fn main() {
    let guests = 4;
    guests = 5;
    println!("{guests}");
}
```

Read what Rust answers. It says "cannot assign twice to immutable variable", and it even suggests the solution: write `mut` (for *mutable*, changeable):

```rust
fn main() {
    let mut guests = 4;
    println!("Invited: {guests}");
    guests = guests + 1;              // take the old value, add one, store it
    println!("My sister comes too: {guests}");
}
```

**Why so strict?** When you read `let guests = 4`, you know: it's 4 everywhere below, however long the program is. Only names with `mut` need your attention. This is Rust's character: it asks you to say clearly what you want, and then it watches over it.

:::tip Errors are help, not blame
You'll see red messages very often. So does everybody, every day, after twenty years too. Rust's messages are the friendliest of all languages. Read the first line, then look for a line beginning with `help:`. Our [Error Clinic](../errors.html) explains the most frequent ones in plain words.
:::

:::quiz single
Which line makes a value that you can change later?
- [ ] `let x = 1;`
- [x] `let mut x = 1;`
- [ ] `mut x = 1;`
- [ ] `let x mut = 1;`
> `let` makes the name, `mut` allows changes.
:::

:::exercise One more coffee
`coffees_today` should start with 2, add 1 in the afternoon and 1 in the evening, and give back the result. Something is missing.
```rust starter
fn coffees_today() -> i32 {
    let mut coffees = 2;
    coffees = coffees + 1;
    coffees
}
```
```rust solution
fn coffees_today() -> i32 {
    let mut coffees = 2;
    coffees = coffees + 1;
    coffees = coffees + 1;
    coffees
}
```
```rust tests
fn main() {
    check_eq!(coffees_today(), 4);
    cm::done();
}
```
- **L2** The start value, with `mut`, since it's going to change.
- **L3** The afternoon.
- **L4** The evening: this line was missing.
- **L5** The last line *without* a semicolon is the result that the machine gives back. You'll meet this again in lesson 5.
:::
