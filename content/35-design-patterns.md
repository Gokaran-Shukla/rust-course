---
title: "Objects, Patterns and the Shape of Good Rust"
part: Part VI · The Complete Picture
focus: ★ Design
time: 12 h
summary: How to organise a larger program. What object-oriented programming offers and how Rust covers it without inheritance; the classic patterns (strategy, state, visitor, observer, command) in their Rust form, often smaller than the original; extension traits; and the anti-patterns that newcomers bring along. The project is an editor core with undo, redo and listeners.
tag: Organise larger programs: which patterns to bring along from other languages, and which to leave behind.
first: 1,2,3
---

If you come from Java, C++ or Python, you think in classes. Rust has no classes and no inheritance, yet people write large programs in it. This last module shows how, and which of your habits are still useful.

:::start
plain: Inheritance is a family tree: you get your grandfather's nose whether you want it or not. Rust prefers a toolbox: a thing is described by what it *has* and what it *can do*, and you put it together from parts.
can: replace inheritance by traits and composition
can: use strategy, state, visitor, observer and command in Rust
can: recognise designs that fight the borrow checker
words: encapsulation, polymorphism, composition, design pattern, extension trait, visitor pattern, command pattern, typestate
:::

## 35.1 Is Rust object-oriented?

That depends on the definition. Object orientation promises three things, and Rust delivers them separately:

| Promise | In Java or C++ | In Rust |
|---|---|---|
| **Encapsulation**: hide the inside | `private` in a class | private fields, per module |
| **Polymorphism**: one call, many behaviours | virtual methods | `dyn Trait`, generics, or an enum |
| **Inheritance**: reuse of code | subclasses | trait default methods, composition, generics |

What's missing is inheritance of *data*. Two replacements cover most cases:

```rust
trait Describe {
    fn name(&self) -> String;                                   // must be supplied
    fn label(&self) -> String { format!("[{}]", self.name()) }  // comes for free, may be overridden
}

struct Engine { power: u32 }
struct Car { engine: Engine, doors: u8 }                        // a car HAS an engine

impl Car {
    fn power(&self) -> u32 { self.engine.power }                // delegate explicitly
}
impl Describe for Car {
    fn name(&self) -> String { format!("{}-door car, {} kW", self.doors, self.power()) }
}

fn main() {
    println!("{}", Car { engine: Engine { power: 90 }, doors: 5 }.label());
}
```

**The most important design question in Rust: is the set of variants closed or open?**

| | `enum` | `dyn Trait` |
|---|---|---|
| Who may add a variant? | only you, in one place | anybody, in any crate |
| Who may add an operation? | anybody: write a new `match` | only you: every type must implement it |
| Dispatch | `match`, can be inlined | through a vtable |
| Typical use | syntax trees, messages, states | plug-ins, widgets, drivers |

This trade-off has a name, the *expression problem*, and no language gives you both for free.

:::quiz single
A game has five kinds of terrain, fixed for ever, and you keep inventing new operations on them. What fits?
- [x] An enum and one `match` per operation
- [ ] A trait with one struct per terrain
- [ ] A base class for terrain
- [ ] `Box<dyn Any>`
> The variants are closed and the operations are open: that's the enum's side of the table.
:::

## 35.2 Strategy and state

**Strategy**: replace a part of an algorithm. In a language without closures you need an interface and a class for each variant. In Rust it's often just a function parameter:

```rust
struct Report { rows: Vec<(String, f64)> }

impl Report {
    fn render(&self, format: impl Fn(&str, f64) -> String) -> String {
        self.rows.iter().map(|(n, v)| format(n, *v)).collect::<Vec<_>>().join("\n")
    }
}

fn main() {
    let r = Report { rows: vec![("copper".into(), 8.96), ("gold".into(), 19.3)] };
    println!("{}", r.render(|n, v| format!("{n:<8}{v:>6.2}")));
    println!("{}", r.render(|n, v| format!("{n},{v}")));
}
```

Use a trait when the strategy has several methods, or needs a name in the configuration.

**State**: an object behaves differently in different phases. Rust offers three forms:

1. **An enum** with one method that returns the next state (Module 9). The usual choice.
2. **Typestate**: each state is a type of its own (Module 25). Wrong calls don't compile. Good when the order of steps is known while you're writing the program.
3. **Trait objects**: each state is a struct behind `Box<dyn State>`. Good when others should add states.

```rust
struct Draft { text: String }
struct Review { text: String }
struct Published { text: String }

impl Draft { fn submit(self) -> Review { Review { text: self.text } } }
impl Review {
    fn approve(self) -> Published { Published { text: self.text } }
    fn reject(self) -> Draft { Draft { text: self.text } }
}
impl Published { fn read(&self) -> &str { &self.text } }

fn main() {
    let post = Draft { text: "Hello".into() }.submit().reject().submit().approve();
    println!("{}", post.read());
    // Draft { text: "x".into() }.read()   — no such method: an unapproved post can't be read
}
```

:::quiz single
The states of an order come from a database at run time. Which form fits best?
- [ ] Typestate
- [x] An enum
- [ ] One struct per state, without a common type
- [ ] A `String` with the name of the state
> With typestate, the compiler must know the state while compiling. When it's data, it needs one type that can hold any of the states.
:::

:::exercise Discounts as strategies
A price goes through a list of rules, one after the other. Write `Pricing` with `rule(self, f) -> Self`, which adds a rule (any closure `Fn(f64) -> f64`), and `price(&self, base: f64) -> f64`, which applies them in order. The result must never be negative.
```rust starter
struct Pricing { rule: Box<dyn Fn(f64) -> f64> }

impl Pricing {
    fn new() -> Self { Pricing { rule: Box::new(|p| p) } }
    fn rule(mut self, f: impl Fn(f64) -> f64 + 'static) -> Self { self.rule = Box::new(f); self }
    fn price(&self, base: f64) -> f64 { (self.rule)(base) }
}
```
```rust solution
type Rule = Box<dyn Fn(f64) -> f64>;

struct Pricing { rules: Vec<Rule> }

impl Pricing {
    fn new() -> Self { Pricing { rules: Vec::new() } }
    fn rule(mut self, f: impl Fn(f64) -> f64 + 'static) -> Self {
        self.rules.push(Box::new(f));
        self
    }
    fn price(&self, base: f64) -> f64 {
        self.rules.iter().fold(base, |p, rule| rule(p)).max(0.0)
    }
}
```
```rust tests
fn main() {
    let voucher = 5.0;
    let p = Pricing::new().rule(|p| p * 0.5).rule(move |p| p - voucher);
    check_approx!(p.price(100.0), 45.0, 1e-9);
    check_approx!(p.price(4.0), 0.0, 1e-9);
    let q = Pricing::new().rule(move |p| p - voucher).rule(|p| p * 0.5);
    check_approx!(q.price(100.0), 47.5, 1e-9);
    check_approx!(Pricing::new().price(7.0), 7.0, 1e-9);
    cm::done();
}
```
- **L1** Closures of different types can share a list only behind a trait object.
- **L7–L10** Taking and returning `self` lets the calls be chained: the builder pattern.
- **L12** Each rule gets the result of the one before. The order matters, as the tests show.
:::

## 35.3 Visitor, observer, command

**Visitor**: do something with every node of a tree, without writing the walk again each time. In Rust, `match` replaces the double dispatch of the original. What remains useful is to separate the *walk* from the *action*:

```rust
enum Expr { Num(f64), Var(String), Bin(Box<Expr>, char, Box<Expr>) }

impl Expr {
    fn walk<'a>(&'a self, visit: &mut impl FnMut(&'a Expr)) {
        visit(self);
        if let Expr::Bin(a, _, b) = self { a.walk(visit); b.walk(visit); }
    }
}

fn main() {
    use Expr::*;
    let e = Bin(Box::new(Var("x".into())), '+', Box::new(Bin(Box::new(Num(2.0)), '*', Box::new(Var("y".into())))));
    let (mut vars, mut ops, mut largest) = (Vec::new(), String::new(), f64::MIN);
    e.walk(&mut |n| match n {
        Var(name) => vars.push(name.as_str()),
        Num(x) => largest = largest.max(*x),
        Bin(_, op, _) => ops.push(*op),
    });
    println!("variables {vars:?}, operators {ops}, largest number {largest}");
}
```

For large trees with dozens of node types (the `syn` crate, for example) a trait with a default method per type is worth the trouble. It's how compilers do it.

**Observer**: tell others when something happens. The classic form (each observer holds a reference to the subject, and vice versa) is precisely the web of pointers that Rust doesn't like. Better options:

- a list of closures: `Vec<Box<dyn Fn(&Event)>>`;
- a channel: the subject sends, the observers receive whenever they want;
- return the events as a list, and let the caller distribute them. This is the easiest to test.

**Command**: an action as a *value*. You can store it, send it, write it to a log, and undo it. An enum is ideal. The project of this module is built on it.

:::quiz single
Why is an enum often better than a boxed closure for commands?
- [ ] Closures are slow
- [x] An enum can be printed, compared, saved and inverted. A closure can only be called
- [ ] Closures can't change anything
- [ ] Enums need less memory in every case
> An undo needs to know *what* was done. A closure keeps that secret.
:::

:::exercise An event bus without cycles
Finish `Bus`. `subscribe` returns a new channel receiver. `publish` sends a copy to every subscriber, forgets those whose receiver has been dropped, and returns how many were reached.
```rust starter
use std::sync::mpsc::{Receiver, Sender, channel};

struct Bus<E> { subscribers: Vec<Sender<E>> }

impl<E: Clone> Bus<E> {
    fn new() -> Self { Bus { subscribers: Vec::new() } }
    fn subscribe(&mut self) -> Receiver<E> {
        let (tx, rx) = channel();
        self.subscribers.push(tx);
        rx
    }
    fn publish(&mut self, event: E) -> usize {
        for s in &self.subscribers { s.send(event.clone()).unwrap(); }
        self.subscribers.len()
    }
}
```
```rust solution
use std::sync::mpsc::{Receiver, Sender, channel};

struct Bus<E> { subscribers: Vec<Sender<E>> }

impl<E: Clone> Bus<E> {
    fn new() -> Self { Bus { subscribers: Vec::new() } }
    fn subscribe(&mut self) -> Receiver<E> {
        let (tx, rx) = channel();
        self.subscribers.push(tx);
        rx
    }
    fn publish(&mut self, event: E) -> usize {
        self.subscribers.retain(|s| s.send(event.clone()).is_ok());
        self.subscribers.len()
    }
}
```
```rust tests
fn main() {
    let mut bus = Bus::new();
    check_eq!(bus.publish("nobody listens"), 0);
    let a = bus.subscribe();
    let b = bus.subscribe();
    check_eq!(bus.publish("one"), 2);
    drop(b);
    check_eq!(bus.publish("two"), 1);
    check_eq!(bus.publish("three"), 1);
    check_eq!(a.try_iter().collect::<Vec<_>>(), vec!["one", "two", "three"]);
    cm::done();
}
```
- **L13** `send` fails only when the receiver is gone. `retain` sends and tidies up in one go. No subscriber ever has to unsubscribe, and nobody holds a reference to anybody.
:::

## 35.4 Extension traits

You can't add methods to a type from another crate. But you can define your **own trait** and implement it for that type. Whoever imports the trait sees the new methods:

```rust
trait StrExt {
    fn initials(&self) -> String;
}

impl StrExt for str {
    fn initials(&self) -> String { self.split_whitespace().filter_map(|w| w.chars().next()).collect() }
}

trait IterExt: Iterator + Sized {
    fn every(self, n: usize) -> impl Iterator<Item = Self::Item> {
        self.enumerate().filter(move |(i, _)| i % n == 0).map(|(_, x)| x)
    }
}
impl<I: Iterator> IterExt for I {}                       // for every iterator there is

fn main() {
    println!("{}", "Grace Brewster Hopper".initials());
    println!("{:?}", (10..20).every(4).collect::<Vec<_>>());
}
```

Crates such as `itertools`, `rayon` and `futures` work like this: `use itertools::Itertools;` adds dozens of methods to every iterator. The usual name ends in `Ext`. The orphan rule isn't broken, because the *trait* is yours.

:::exercise Statistics for every iterator
Write an extension trait `StatsExt` for all iterators over `f64` with one method, `mean_and_max(self) -> Option<(f64, f64)>`. It walks through the iterator **once**, and returns `None` if it's empty.
```rust starter
trait StatsExt: Iterator<Item = f64> + Sized {
    fn mean_and_max(self) -> Option<(f64, f64)> {
        let v: Vec<f64> = self.collect();
        Some((v.iter().sum::<f64>() / v.len() as f64, v[0]))
    }
}
impl<I: Iterator<Item = f64>> StatsExt for I {}
```
```rust solution
trait StatsExt: Iterator<Item = f64> + Sized {
    fn mean_and_max(mut self) -> Option<(f64, f64)> {
        let first = self.next()?;
        let (n, sum, max) = self.fold((1, first, first), |(n, sum, max), x| (n + 1, sum + x, x.max(max)));
        Some((sum / n as f64, max))
    }
}
impl<I: Iterator<Item = f64>> StatsExt for I {}
```
```rust tests
fn main() {
    check_eq!([1.0, 5.0, 3.0].into_iter().mean_and_max(), Some((3.0, 5.0)));
    check_eq!([-2.0, -4.0].iter().copied().mean_and_max(), Some((-3.0, -2.0)));
    check_eq!((1..=4).map(|x| x as f64).mean_and_max(), Some((2.5, 4.0)));
    check_eq!(std::iter::empty().mean_and_max(), None);
    cm::done();
}
```
- **L3** The first element is a natural start for the maximum. If there's none, `?` returns `None`.
- **L4** Count, sum and maximum in a single pass, without storing anything. The starter collected everything first, and took the first element for the maximum.
- **L8** A blanket implementation: every iterator over `f64` gets the method, whatever it came from.
:::

## 35.5 Designs that fight the borrow checker

When you argue with the borrow checker for hours, the design is often at fault, not the line. The usual suspects:

| Habit | Why it hurts | Instead |
|---|---|---|
| Objects that all know each other | cycles of references | one owner, with IDs or indices as links |
| A base class with everything in it | every method borrows everything | small structs; functions that take only what they need |
| Getters and setters for each field | `&mut self` for one number locks the whole object | methods that do something meaningful |
| A global object that anyone may change | needs a lock everywhere | pass it as a parameter, from `main` downwards |
| References in long-lived structs | lifetimes spread through the program | own the data, or `Arc` |
| `clone()` in every second line | hides the question of who owns what | decide on the owner first |

**A shape that works for many programs:**

1. **Data** in plain structs and enums, with a single owner.
2. **Logic** in functions from values to values. No I/O, easy to test.
3. **A thin shell** outside: it reads, calls the logic, and writes.

You've met this three times: the router in Module 31, the retry function in Module 16, the parser in Module 26. It's sometimes called "functional core, imperative shell", and it suits ownership perfectly.

:::quiz multi
Which changes usually make a design easier for the borrow checker?
- [x] Storing an index instead of a reference
- [ ] Storing `&mut` references in long-lived structs
- [x] Splitting a large struct into parts that are used separately
- [x] Letting a function return a list of changes instead of making them everywhere
> Long-lived mutable references lock whatever they point to for as long as they exist.
:::

## This module on one page

- Rust has encapsulation and polymorphism, and replaces inheritance with traits and composition.
- Closed set of variants: enum. Open set: trait.
- Strategy is often a closure, state an enum, command an enum, observer a channel.
- Extension traits add methods to types that aren't yours.
- One owner, small structs, pure functions, a thin shell.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `Deref` to imitate inheritance | delegate explicitly |
| A trait with a single implementation, "for later" | write the struct; add the trait when the second one comes |
| `Rc<RefCell<…>>` as the first idea | first ask who owns it |

## Module project: an editor core with undo

**Goal.** Build the inner part of a text editor. Every change is a **command** (an enum value) that can be applied and inverted. Support undo and redo. Join consecutive typing of one word into a single step, as real editors do. A new change after an undo must delete the redo list. Let any number of **listeners** know about each change.

:::answer Full solution with line-by-line explanation
```rust
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
enum Edit {
    Insert { at: usize, text: String },
    Delete { at: usize, text: String },
}

impl Edit {
    fn apply(&self, doc: &mut String) {
        match self {
            Edit::Insert { at, text } => doc.insert_str(*at, text),
            Edit::Delete { at, text } => doc.replace_range(*at..*at + text.len(), ""),
        }
    }

    fn inverse(&self) -> Edit {
        match self.clone() {
            Edit::Insert { at, text } => Edit::Delete { at, text },
            Edit::Delete { at, text } => Edit::Insert { at, text },
        }
    }

    fn merge(&mut self, next: &Edit) -> bool {
        match (self, next) {
            (Edit::Insert { at, text }, Edit::Insert { at: at2, text: more })
                if *at + text.len() == *at2 && !more.contains(char::is_whitespace) =>
            {
                text.push_str(more);
                true
            }
            _ => false,
        }
    }
}

type Listener = Box<dyn Fn(&str, &Edit)>;

#[derive(Default)]
struct Editor { doc: String, undo: Vec<Edit>, redo: Vec<Edit>, listeners: Vec<Listener> }

impl Editor {
    fn on_change(&mut self, f: impl Fn(&str, &Edit) + 'static) {
        self.listeners.push(Box::new(f));
    }

    fn perform(&mut self, edit: &Edit) {
        edit.apply(&mut self.doc);
        for listener in &self.listeners {
            listener(&self.doc, edit);
        }
    }

    fn execute(&mut self, edit: Edit) {
        self.perform(&edit);
        self.redo.clear();
        if !self.undo.last_mut().is_some_and(|last| last.merge(&edit)) {
            self.undo.push(edit);
        }
    }

    fn type_text(&mut self, text: &str) {
        for c in text.chars() {
            self.execute(Edit::Insert { at: self.doc.len(), text: c.to_string() });
        }
    }

    fn delete(&mut self, word: &str) -> bool {
        let Some(at) = self.doc.find(word) else { return false };
        self.execute(Edit::Delete { at, text: word.to_string() });
        true
    }

    fn undo(&mut self) -> bool {
        let Some(edit) = self.undo.pop() else { return false };
        self.perform(&edit.inverse());
        self.redo.push(edit);
        true
    }

    fn redo(&mut self) -> bool {
        let Some(edit) = self.redo.pop() else { return false };
        self.perform(&edit);
        self.undo.push(edit);
        true
    }
}

impl fmt::Display for Editor {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:<18} undo {} redo {}", format!("{:?}", self.doc), self.undo.len(), self.redo.len())
    }
}

fn main() {
    let changes = std::rc::Rc::new(std::cell::Cell::new(0));
    let mut ed = Editor::default();
    let counter = changes.clone();
    ed.on_change(move |_, _| counter.set(counter.get() + 1));

    ed.type_text("make it safe");
    println!("typed      {ed}");
    ed.delete("make ");
    println!("deleted    {ed}");
    ed.undo();
    ed.undo();
    println!("2 x undo   {ed}");
    ed.redo();
    println!("redo       {ed}");
    ed.type_text("!");
    println!("typed      {ed}");
    println!("redo now?  {}", ed.redo());
    while ed.undo() {}
    println!("all undone {ed}");
    println!("the listener saw {} changes", changes.get());
}
```

Output:

```text
typed      "make it safe"     undo 3 redo 0
deleted    "it safe"          undo 4 redo 0
2 x undo   "make it"          undo 2 redo 2
redo       "make it safe"     undo 3 redo 1
typed      "make it safe!"    undo 3 redo 0
redo now?  false
all undone ""                 undo 0 redo 3
the listener saw 20 changes
```

- **L4–L7** Two kinds of change are enough. `Delete` remembers the deleted text. Without it, there'd be no way back.
- **L10–L15** Apply a change to the document.
- **L17–L22** The heart of the design: each command has an inverse, and it's a command as well. So undo needs no code of its own.
- **L24–L34** Join typing: the new text must follow directly after the old, and a space starts a new step.
- **L37** The observers are closures in a list. The editor doesn't know who they are.
- **L47–L52** The only place where the document changes. So no listener can ever miss anything.
- **L54–L60** A new change: carry it out, forget the redo list, and join it with the last one or store it. (The joined command has already been carried out; joining only changes the memory of it.)
- **L74–L79** Undo: apply the inverse, and move the command to the other stack.
- **L81–L86** Redo is the mirror image.
- **L96–L99** One listener, which counts. It shares its counter through an `Rc<Cell<_>>`, because both the closure and `main` use it.

In the output, "make it safe" took three steps (one per word), so the first undo brings back "make " and the second removes " safe".

**Extensions.** Add a cursor. Add `Replace`, built from a list of two commands. Save the undo list to the disk with the log of Module 32: since commands are data, it's just another record format.
:::

## Twenty books, one chapter

:::merge
all: Rust programs are organised around data and what it can do, not around a family tree of classes.
trpl | asks directly whether Rust is object-oriented, and implements the state pattern twice: once the traditional way, once with types. The comparison is the best part.
rustaceans | formulates what a good interface is: unsurprising, flexible, obvious and constrained.
progrust | shows how traits, enums and operator overloading replace what other languages do with classes.
inaction | keeps programs small, and shows how far plain structs and enums go before you need any pattern.
patterns | is the catalogue: a page for each idiom, pattern and anti-pattern, with a small example.
effective | Behaviour in types, builders, generics or trait objects *(Items 2, 7 and 12)*
zero2prod | Types that make wrong input impossible *(Chapter 6)*
differ: *The Rust Book* shows trait objects first and enums and types as an alternative. In everyday Rust the order is the reverse: enum first, trait object when the set must stay open.
:::
