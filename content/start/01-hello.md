---
title: Hello, computer
time: 10 min
idea: A program is a list of instructions, and the computer follows them from top to bottom.
---
Imagine writing a recipe for a cook who does *exactly* what you write, very fast, and never guesses. That's programming. The cook is the computer. The recipe is the program.

Here's a complete Rust program. Press **▶ Run**.

```rust
fn main() {
    println!("Hello, computer!");
}
```

Three things to notice:

- `fn main() { … }` means "here begins the program". Everything between the braces `{ }` is done, in order.
- `println!("…")` prints a line on the screen. The text stands between quotation marks.
- The semicolon `;` says "this instruction is finished", like the full stop at the end of a sentence.

Nobody understands every sign on the first day. The `!` after `println`, for example, will be explained much later. For now it just belongs there.

**Now change it.** Click into the program above, write your own name instead of *computer*, and run it again. You can't break anything: Reset brings the original back.

A program can have many lines, done from top to bottom:

```rust
fn main() {
    println!("Take two eggs.");
    println!("Beat them.");
    println!("Fry them for {} minutes.", 3);
}
```

The `{}` is an empty place in the text. The value after the comma is put into it.

## Lines the computer skips

Everything after `//` is a **comment**: a note for people. The computer ignores it.

```rust
fn main() {
    // This line does nothing at all.
    println!("But this one works."); // a note at the end of a line
}
```

:::quiz single
What does this program print: `println!("{} cats", 2);`?
- [ ] {} cats
- [x] 2 cats
- [ ] cats 2
- [ ] Nothing
> The value takes the place of the braces.
:::

:::exercise Your first exercise
Below stands a small machine named `greeting`. It should give back the text `Hello, Rust!`, but it says something else. Change the text between the quotation marks, and press **▶ Run tests**.
```rust starter
fn greeting() -> String {
    String::from("Goodbye")
}
```
```rust solution
fn greeting() -> String {
    String::from("Hello, Rust!")
}
```
```rust tests
fn main() {
    check_eq!(greeting(), "Hello, Rust!");
    cm::done();
}
```
- **L1** Don't worry about this line yet. It says: "a machine named `greeting` that gives back a text".
- **L2** The text itself. Computers are strict: a missing comma or exclamation mark counts as different.
:::
