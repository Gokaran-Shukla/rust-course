---
title: Lists and text
time: 18 min
idea: A Vec is a list that can grow. A String is text that can grow.
---
A shopping list is a **vector**, `Vec`:

```rust
fn main() {
    let mut list = vec!["bread", "milk"];
    list.push("apples");                      // put something at the end
    println!("{} things, the first is {}", list.len(), list[0]);

    for item in &list {                       // go through the list
        println!("- {item}");
    }
}
```

- **Counting starts at 0**: `list[0]` is the first one. (Think of "steps from the beginning".)
- `list.len()` is the number of things. The dot means: "ask this thing to do something".
- The `&` in `for item in &list` means "only look, don't take away". Lessons 7 and 8 explain it.

What if you ask for something that isn't there? The program stops with a clear message, instead of silently giving you rubbish as some other languages do:

```rust panic
fn main() {
    let list = vec![10, 20, 30];
    let n = list.len();
    println!("{}", list[n]);                  // the last one is list[n - 1]
}
```

## Text

```rust
fn main() {
    let mut name = String::from("Ada");
    name.push_str(" Lovelace");
    println!("{name} has {} letters", name.len());
    println!("{}", name.to_uppercase());
    for word in name.split(' ') {
        println!("word: {word}");
    }
}
```

You'll soon meet two kinds of text: `String` (your own text, can grow) and `&str` (a view of some text, for example everything between quotation marks). Think of a book that you own, and of a page that somebody shows you. `String::from("…")` or `"…".to_string()` makes your own copy.

:::quiz single
`let v = vec![5, 6, 7];` What is `v[1]`?
- [ ] 5
- [x] 6
- [ ] 7
- [ ] An error
> Counting starts at 0: 5 is `v[0]`.
:::

:::exercise The longest word
Give back the length of the longest word in a text. `text.split(' ')` goes through the words, `word.len()` is the length of one.
```rust starter
fn longest(text: &str) -> usize {
    let mut best = 0;
    for word in text.split(' ') {
        best = word.len();
    }
    best
}
```
```rust solution
fn longest(text: &str) -> usize {
    let mut best = 0;
    for word in text.split(' ') {
        if word.len() > best {
            best = word.len();
        }
    }
    best
}
```
```rust tests
fn main() {
    check_eq!(longest("a quick brown fox"), 5);
    check_eq!(longest("extraordinary day"), 13);
    check_eq!(longest("one"), 3);
    check_eq!(longest(""), 0);
    cm::done();
}
```
- **L1** `usize` is the type for lengths and positions: a whole number that's never negative.
- **L2** The best one so far: none.
- **L4–L6** Only a longer word replaces it. The starter always remembered the *last* word.
- **L8** After the loop the box contains the longest.
:::
