---
title: Your own computer, and where to go next
time: 15 min
idea: Install Rust, make a project with cargo, and choose your way through the course.
---
## Install

Go to [rustup.rs](https://rustup.rs) and follow the one line that stands there. On Windows the installer also asks for the Microsoft C++ build tools: say yes. As an editor, take [VS Code](https://code.visualstudio.com) with the extension **rust-analyzer**: it shows mistakes while you type.

Test it in a terminal:

```text
rustc --version
```

## Make a project

```text
cargo new hello
cd hello
cargo run
```

`cargo` is Rust's assistant. It creates a folder with `src/main.rs` (your program) and `Cargo.toml` (name, version, and the libraries that you use).

| Command | What it does |
|---|---|
| `cargo run` | builds and starts the program |
| `cargo check` | only looks for mistakes: much faster |
| `cargo test` | runs your tests |
| `cargo clippy` | a friendly expert reads your code and gives tips |
| `cargo fmt` | tidies up the formatting |
| `cargo add rand` | adds a library |
| `cargo build --release` | the fast version, for giving away |

## Your way from here

| You want to | Go to |
|---|---|
| understand everything properly, from the beginning | [Module 1](../modules/01-how-rust-works.html), with *First reading only* switched on |
| practise with small exercises first | [Drills](../drills.html): short tasks, sorted by difficulty |
| build something now, and look things up on the way | the [Cookbook](../cookbook.html) |
| translate what you know from Python, C++ or Java | the [Phrasebook](../phrasebook.html) |
| understand an error message | the [Error Clinic](../errors.html) |
| know which type to choose | the [Chooser](../chooser.html) |

## How to learn well

- **A little every day** beats a lot on Sunday.
- **Type, don't copy.**
- **Break things on purpose**, and read what the compiler says.
- **Being stuck for twenty minutes is normal.** After that ask: on [users.rust-lang.org](https://users.rust-lang.org) beginners are treated kindly.
- **Build something you want to have.** A tool for your work, a game for your child. Nothing teaches better.

You've come a long way in fourteen lessons: values, decisions, loops, functions, lists, ownership, lending, your own types, traits, errors, and a real program. The rest of this course makes all of it deeper, but nothing in it will be completely new to you.

:::quiz multi
What did you learn?
- [x] Every value has exactly one owner
- [x] Many may look, or one may change
- [x] `Option` and `Result` make "nothing" and "failed" visible
- [ ] That one must never see an error message
> Error messages are your daily companions. The compiler is on your side.
:::
