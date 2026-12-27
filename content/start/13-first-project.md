---
title: Your first real program
time: 40 min
idea: Everything together. A to-do list that understands commands.
---
You now know enough for a real program. It understands lines of text like `add buy milk`, `done 1` and `list`. We build it in four small steps. **Type it in yourself** rather than copying: your fingers learn, too.

## Step 1: What's a task?

```rust
#[derive(Debug)]
struct Task {
    text: String,
    done: bool,
}

fn main() {
    let t = Task { text: String::from("buy milk"), done: false };
    println!("{t:?} {}", t.text.len());
    println!("{}", t.done);
}
```

## Step 2: What can the user say?

A command is one of several things: an `enum`. And a text may be nonsense: a `Result`.

```rust
#[derive(Debug, PartialEq)]
enum Command {
    Add(String),
    Done(usize),
    List,
}

fn parse(line: &str) -> Result<Command, String> {
    let line = line.trim();
    if line == "list" {
        return Ok(Command::List);
    }
    if let Some(text) = line.strip_prefix("add ") {           // begins with "add "? then the rest
        return Ok(Command::Add(text.to_string()));
    }
    if let Some(number) = line.strip_prefix("done ") {
        return match number.parse() {
            Ok(n) => Ok(Command::Done(n)),
            Err(_) => Err(format!("'{number}' isn't a number")),
        };
    }
    Err(format!("I don't understand '{line}'"))
}

fn main() {
    for line in ["add buy milk", "done 1", "list", "done one", "dance"] {
        println!("{line:14} -> {:?}", parse(line));
    }
}
```

## Step 3: The list itself

:::exercise The to-do list
Complete the three methods. `done(n)` counts from **1**, as people do, and returns an error text if there's no such task. `show` gives one line per task: `1 [ ] buy milk` or `1 [x] buy milk`.
```rust starter
struct Task { text: String, done: bool }

struct Todo { tasks: Vec<Task> }

impl Todo {
    fn new() -> Todo {
        Todo { tasks: Vec::new() }
    }
    fn add(&mut self, text: &str) {
    }
    fn done(&mut self, n: usize) -> Result<(), String> {
        Ok(())
    }
    fn show(&self) -> Vec<String> {
        Vec::new()
    }
}
```
```rust solution
struct Task { text: String, done: bool }

struct Todo { tasks: Vec<Task> }

impl Todo {
    fn new() -> Todo {
        Todo { tasks: Vec::new() }
    }
    fn add(&mut self, text: &str) {
        self.tasks.push(Task { text: text.to_string(), done: false });
    }
    fn done(&mut self, n: usize) -> Result<(), String> {
        if n == 0 || n > self.tasks.len() {
            return Err(format!("there's no task {n}"));
        }
        self.tasks[n - 1].done = true;
        Ok(())
    }
    fn show(&self) -> Vec<String> {
        let mut lines = Vec::new();
        for (i, t) in self.tasks.iter().enumerate() {
            let mark = if t.done { "x" } else { " " };
            lines.push(format!("{} [{mark}] {}", i + 1, t.text));
        }
        lines
    }
}
```
```rust tests
fn main() {
    let mut t = Todo::new();
    check_eq!(t.show().len(), 0);
    t.add("buy milk");
    t.add("learn Rust");
    check_eq!(t.show(), vec!["1 [ ] buy milk", "2 [ ] learn Rust"]);
    check!(t.done(2).is_ok());
    check_eq!(t.show()[1], "2 [x] learn Rust");
    check!(t.done(3).is_err());
    check!(t.done(0).is_err());
    cm::done();
}
```
- **L10** A new task is never done yet. `to_string` makes our own copy, since `text` is only lent.
- **L13–L15** People make mistakes, so check first. `n == 0` must be tested, too: `0 - 1` would be a crash.
- **L16** From "counted from 1" to "counted from 0".
- **L17** `Ok(())`: it worked, and there's nothing more to say.
- **L21** `enumerate` gives position and task together.
- **L22–L23** `if` as a value; `{mark}` directly inside the text.
:::

## Step 4: All together

:::answer The complete program
```rust
struct Task { text: String, done: bool }
struct Todo { tasks: Vec<Task> }

enum Command { Add(String), Done(usize), List }

fn parse(line: &str) -> Result<Command, String> {
    let line = line.trim();
    if line == "list" {
        return Ok(Command::List);
    }
    if let Some(text) = line.strip_prefix("add ") {
        return Ok(Command::Add(text.to_string()));
    }
    if let Some(n) = line.strip_prefix("done ") {
        return n.parse().map(Command::Done).map_err(|_| format!("'{n}' isn't a number"));
    }
    Err(format!("I don't understand '{line}'"))
}

impl Todo {
    fn run(&mut self, line: &str) -> Result<(), String> {
        match parse(line)? {
            Command::Add(text) => self.tasks.push(Task { text, done: false }),
            Command::Done(n) => {
                let count = self.tasks.len();
                let task = self.tasks.get_mut(n.wrapping_sub(1)).ok_or(format!("no task {n}, only {count}"))?;
                task.done = true;
            }
            Command::List => {
                for (i, t) in self.tasks.iter().enumerate() {
                    println!("  {} [{}] {}", i + 1, if t.done { "x" } else { " " }, t.text);
                }
            }
        }
        Ok(())
    }
}

fn main() {
    let mut todo = Todo { tasks: Vec::new() };
    // On your own computer, read the lines from the keyboard instead:
    //     for line in std::io::stdin().lines() { let line = line.unwrap(); … }
    for line in ["add buy milk", "add learn Rust", "done 1", "list", "done 7", "sing"] {
        println!("> {line}");
        if let Err(message) = todo.run(line) {
            println!("  sorry: {message}");
        }
    }
}
```

- **L15** A short form for the `match` of step 2: `map` changes the good value, `map_err` the bad one. Both ways are fine.
- **L22** The question mark: a wrong command leaves the function at once, and the error arrives in L45.
- **L26** `get_mut` gives a task for changing, or nothing; `ok_or` turns "nothing" into an error with a text.
- **L41–L43** In the browser there's no keyboard input for programs, so we play the user ourselves.
:::

**Make it yours.** Ideas, from easy to harder: a command `count`; `remove 2`; tasks with a priority; `list open` that shows only what's left; saving to a file (see the [Cookbook](../cookbook.html)).
