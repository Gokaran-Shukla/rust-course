---
title: ★ Lifetimes
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 12 h
summary: How the compiler proves that references never outlive their data. What a lifetime is and what annotations do (and don't) mean; lifetime parameters on functions and which input an output borrows from; the three elision rules that make most annotations unnecessary; structs and impl blocks that hold references; 'static, T: 'a bounds, and when to choose owned data instead. Project: a zero-copy JSON parser whose values borrow from the input text.
tag: Lifetimes describe which data a reference depends on. They never change how long it lives.
first: 1,2,3
---

Every reference in Rust has a **lifetime**: the region of the program during which it's valid. The borrow checker already checks lifetimes in every function you've written; you just haven't had to write them down, because the compiler infers them inside function bodies. **Lifetime annotations** become necessary at boundaries — function signatures and type definitions — where the compiler needs you to state how the lifetimes of inputs and outputs relate.

The single most important fact: **annotations don't change how long anything lives**. They describe relationships so the compiler can check them.

:::start
plain: A lifetime is like the date on a borrowed ticket: it doesn't make the ticket valid for longer, it only states until when. The compiler compares the dates and warns you before you stand at the gate with an expired one.
can: read and write `'a` in signatures
can: say when the compiler fills lifetimes in for you
can: store references in a struct
words: lifetime, lifetime annotation, elision, static lifetime, variance, dangling pointer
:::

## 11.1 What a lifetime is

```rust error E0597
fn main() {
    let outer;                  // ---------+-- 'outer: where `outer` is used
    {                           //          |
        let x = 5;              // -+-- 'x  |
        outer = &x;             //  |       |
    }                           // -+       |   x is dropped here
    println!("{outer}");        //          |   but outer is still used
}                               // ---------+
```

The reference stored in `outer` is used in a region (`'outer`) that extends past the end of `x`'s life (`'x`). A reference's lifetime must fit inside the lifetime of what it points to, so this is rejected. Making `x` live longer, or not using `outer` after the block, fixes it.

Lifetimes are named with a leading apostrophe: `'a`, `'b`, `'src`. A type like `&'a str` reads "a reference to a `str` that is valid for at least the region `'a`".

:::quiz single
What does writing `&'a str` in a function signature do at run time?
- [ ] Extends the string's life until `'a` ends
- [ ] Adds a run-time check
- [x] Nothing: lifetimes exist only at compile time, to let the borrow checker verify the code
- [ ] Copies the string
> Lifetimes are erased before code generation. They have zero run-time cost.
:::

:::quiz multi
Which statements about lifetimes are true?
- [x] Every reference has a lifetime, whether or not it's written
- [x] A reference's lifetime must not extend beyond the life of its referent
- [ ] Annotating a longer lifetime makes a value live longer
- [x] Inside function bodies, lifetimes are inferred
> Annotations can only describe what's already true; if they claim something false, the program doesn't compile.
:::

:::exercise The first sentence
Write `fn first_sentence(text: &str) -> &str` returning the first sentence of `text` — up to and including the first `.`, `!` or `?` — with surrounding whitespace trimmed; if there's no terminator, the whole trimmed text. The result must be a slice of the input (no `String`). No lifetime annotation is needed: with one reference input, the output borrows from it.
```rust starter
fn first_sentence(text: &str) -> &str {
    match text.find('.') {
        Some(i) => &text[..i],
        None => text,
    }
}
```
```rust solution
fn first_sentence(text: &str) -> &str {
    let text = text.trim();
    match text.find(['.', '!', '?']) {
        Some(i) => &text[..=i],
        None => text,
    }
}
```
```rust tests
fn main() {
    check_eq!(first_sentence("Hello there. How are you?"), "Hello there.");
    check_eq!(first_sentence("  Stop! Now."), "Stop!");
    check_eq!(first_sentence("Really? Yes."), "Really?");
    check_eq!(first_sentence("no terminator "), "no terminator");
    check_eq!(first_sentence(""), "");
    let owned = String::from("Ownership. Borrowing.");
    let s = first_sentence(&owned);
    check!(s.as_ptr() == owned.as_ptr());
    cm::done();
}
```
- **L2** Trimming produces a narrower view; nothing is copied.
- **L3** `find` accepts an array of chars and finds the first of any of them. The starter looked only for `.`.
- **L4** `..=i` includes the terminator itself. `find` returns a byte index, and since `.`, `!` and `?` are single-byte characters, `i + 1` is guaranteed to be a char boundary. The starter dropped the full stop.
- **L5** No terminator: the whole (trimmed) text.
:::

## 11.2 Lifetime parameters in functions

When a function returns a reference and has **more than one** reference input, the compiler can't guess which input the result borrows from:

```rust error E0106
fn longest(a: &str, b: &str) -> &str {
    if a.len() >= b.len() { a } else { b }
}

fn main() {
    println!("{}", longest("abc", "de"));
}
```

You state the relationship with a **generic lifetime parameter**:

```rust
fn longest<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() >= b.len() { a } else { b }
}

fn main() {
    let s1 = String::from("a long string");
    let result;
    {
        let s2 = String::from("short");
        result = longest(&s1, &s2);
        println!("inside: {result}");        // fine: both s1 and s2 are alive here
    }
    // println!("outside: {result}");        // error E0597: s2 doesn't live long enough
}
```

`<'a>` declares a lifetime parameter, and the signature says: *for some region `'a` during which both inputs are valid, the output is valid for `'a` too*. At the call site, the compiler picks `'a` as the **overlap** of the two arguments' lifetimes — here, the inner block — so `result` can't be used after `s2` dies, even though at run time it happens to point to `s1`. The signature is the contract; the body must obey it, and callers can rely on it without looking inside.

When the output only ever comes from one input, say so — that frees the other argument from the constraint:

```rust
fn prefix_of<'a>(text: &'a str, sep: &str) -> &'a str {   // the result borrows only from text
    text.split(sep).next().unwrap_or(text)
}

fn main() {
    let text = String::from("key=value");
    let p;
    {
        let sep = String::from("=");
        p = prefix_of(&text, &sep);
    }                                    // sep is gone, but p doesn't borrow from it
    println!("{p}");
}
```

:::quiz single
For `fn longest<'a>(a: &'a str, b: &'a str) -> &'a str`, how long can the result be used?
- [ ] As long as `a` lives
- [ ] As long as `b` lives
- [x] Only while **both** `a` and `b` are still alive
- [ ] Forever
> The compiler chooses `'a` to fit inside both arguments' lifetimes.
:::

:::quiz multi
Which signatures compile as written?
- [x] `fn f<'a>(x: &'a str, y: &str) -> &'a str { x }`
- [ ] `fn f<'a>(x: &'a str, y: &str) -> &'a str { y }`
- [x] `fn f(x: &str) -> &str { x }`
- [ ] `fn f(x: &str, y: &str) -> &str { x }`
> Returning `y` contradicts the signature (its lifetime is unrelated to `'a`); the last one needs an annotation because there are two inputs.
:::

:::exercise The longer word
Write `fn longer<'a>(a: &'a str, b: &'a str) -> &'a str` returning whichever word has **more characters** (not bytes); on a tie, return `a`. The tests compare `"日本"` (2 chars, 6 bytes) with `"abc"` (3 chars, 3 bytes).
```rust starter
fn longer<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() >= b.len() { a } else { b }
}
```
```rust solution
fn longer<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.chars().count() >= b.chars().count() { a } else { b }
}
```
```rust tests
fn main() {
    check_eq!(longer("abc", "de"), "abc");
    check_eq!(longer("日本", "abc"), "abc");
    check_eq!(longer("ab", "cd"), "ab");
    check_eq!(longer("", "x"), "x");
    let a = String::from("owned");
    let r = longer(&a, "literal");
    check_eq!(r, "literal");
    cm::done();
}
```
- **L1** Both inputs and the output share `'a`: the result may be either input, so it can only be used while both are valid. In the last test, a `&String` and a `&'static str` are passed; `'a` becomes the shorter of the two (the life of `a`).
- **L2** `chars().count()` counts characters; `len()` counts bytes. The starter called `"日本"` (6 bytes) longer than `"abc"`.
:::

## 11.3 Lifetime elision

Most functions need no annotations because of three **elision rules**, applied to function signatures:

1. Each reference **parameter** gets its own lifetime: `fn f(a: &T, b: &U)` means `fn f<'a, 'b>(a: &'a T, b: &'b U)`.
2. If there is **exactly one** input lifetime, it's assigned to every output reference: `fn f(a: &T) -> &U` means `-> &'a U`.
3. If there are several inputs but one of them is **`&self` or `&mut self`**, the output gets `self`'s lifetime.

If the rules don't determine every output lifetime, you must write them.

| You write | The compiler reads |
|---|---|
| `fn first(s: &str) -> &str` | `fn first<'a>(s: &'a str) -> &'a str` |
| `fn get(&self, key: &str) -> &V` | output borrows from `self`, not from `key` |
| `fn pair(a: &str, b: &str) -> &str` | error: two inputs, no `self` |
| `fn make() -> &str` | error: no input to borrow from (did you mean `String` or `&'static str`?) |

Rule 3 is a convenient default but occasionally wrong: a method that returns something borrowed from an *argument* rather than from `self` must say so explicitly.

:::quiz single
Under the elision rules, what is the output lifetime of `fn find(&self, pattern: &str) -> Option<&str>`?
- [ ] The lifetime of `pattern`
- [x] The lifetime of `self`
- [ ] `'static`
- [ ] It doesn't compile
> Rule 3: with `&self` among the inputs, outputs borrow from `self`.
:::

:::quiz multi
Which signatures need explicit lifetime annotations?
- [x] `fn pick(a: &str, b: &str) -> &str`
- [ ] `fn trim(s: &str) -> &str`
- [x] `fn new_ref() -> &i32`
- [ ] `fn name(&self) -> &str`
> `fn new_ref() -> &i32` can't be fixed by annotations alone (except `'static`): there's nothing to borrow from.
:::

:::exercise Methods that return borrowed parts
`struct Doc { text: String }` owns its text. Implement `fn title(&self) -> &str`, returning the first line, trimmed (or `""` for an empty document), and `fn words(&self) -> Vec<&str>`, returning the words of the **body** — everything after the first line — split on whitespace. Elision ties both outputs to `self`, so no annotations are needed.
```rust starter
struct Doc { text: String }

impl Doc {
    fn title(&self) -> &str {
        self.text.lines().next().unwrap()
    }
    fn words(&self) -> Vec<&str> {
        self.text.split_whitespace().collect()
    }
}
```
```rust solution
struct Doc { text: String }

impl Doc {
    fn title(&self) -> &str {
        self.text.lines().next().unwrap_or("").trim()
    }
    fn words(&self) -> Vec<&str> {
        match self.text.split_once('\n') {
            Some((_, body)) => body.split_whitespace().collect(),
            None => Vec::new(),
        }
    }
}
```
```rust tests
fn main() {
    let d = Doc { text: "  My Title \nfirst words here\n and more ".to_string() };
    check_eq!(d.title(), "My Title");
    check_eq!(d.words(), vec!["first", "words", "here", "and", "more"]);
    let e = Doc { text: String::new() };
    check_eq!(e.title(), "");
    check_eq!(e.words(), Vec::<&str>::new());
    let one = Doc { text: "Only a title".into() };
    check_eq!(one.words(), Vec::<&str>::new());
    cm::done();
}
```
- **L5** `lines().next()` is `None` for an empty string; `unwrap_or("")` uses an empty `&'static str` instead of panicking (the starter's `unwrap()` panicked). A `&'static str` can stand in for any shorter lifetime. `trim` narrows the slice.
- **L8–L11** Split off the first line and take the words of the rest; with no newline there is no body. The starter included the title's words. Every returned `&str` points into `self.text`, which is exactly what the elided signature promises.
:::

## 11.4 Structs that hold references

A struct can hold references, but then it needs a lifetime parameter, and an instance can't outlive the data it borrows. This is how zero-copy parsers, iterators and "views" work:

```rust
struct Tokenizer<'src> {
    rest: &'src str,                     // the unparsed remainder, borrowed from the input
}

impl<'src> Tokenizer<'src> {
    fn new(input: &'src str) -> Self {
        Tokenizer { rest: input }
    }

    // The token borrows from the INPUT ('src), not from the tokenizer (&mut self),
    // so tokens remain valid after the tokenizer is gone.
    fn next_token(&mut self) -> Option<&'src str> {
        self.rest = self.rest.trim_start();
        if self.rest.is_empty() {
            return None;
        }
        let end = self.rest.find(char::is_whitespace).unwrap_or(self.rest.len());
        let (tok, rest) = self.rest.split_at(end);
        self.rest = rest;
        Some(tok)
    }
}

fn main() {
    let input = String::from("let answer = 42 ;");
    let tokens: Vec<&str> = {
        let mut t = Tokenizer::new(&input);
        let mut v = Vec::new();
        while let Some(tok) = t.next_token() {
            v.push(tok);
        }
        v
    };                                   // the tokenizer is dropped here…
    println!("{tokens:?}");              // …but the tokens borrow from `input`, which is alive
}
```

:::figure The tokenizer borrows the input; each token is a slice of the same input. Tokens are tied to 'src, the input's lifetime, not to the tokenizer
<svg class="dg" viewBox="0 0 680 170" width="680" role="img">
<defs><marker id="ah111" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<text x="20" y="22" class="b">input: String (heap)</text>
<rect class="boxg" x="20" y="34" width="640" height="30"/>
<text x="30" y="54">l e t   a n s w e r   =   4 2   ;</text>
<rect class="boxa" x="20" y="110" width="150" height="34" rx="4"/><text x="95" y="131" text-anchor="middle">Tokenizer.rest</text>
<rect class="box" x="230" y="110" width="80" height="34" rx="4"/><text x="270" y="131" text-anchor="middle">"let"</text>
<rect class="box" x="330" y="110" width="80" height="34" rx="4"/><text x="370" y="131" text-anchor="middle">"answer"</text>
<rect class="box" x="430" y="110" width="80" height="34" rx="4"/><text x="470" y="131" text-anchor="middle">"42"</text>
</g>
<path class="lnA" d="M95,110 C95,90 330,95 330,68" fill="none" marker-end="url(#ah111)"/>
<line class="lnA" x1="270" y1="110" x2="40" y2="68" marker-end="url(#ah111)"/>
<line class="lnA" x1="370" y1="110" x2="100" y2="68" marker-end="url(#ah111)"/>
<line class="lnA" x1="470" y1="110" x2="270" y2="68" marker-end="url(#ah111)"/>
<text x="530" y="131" class="sm t-mut">all: &amp;'src str</text>
<text x="20" y="164" class="sm t-mut">Dropping the tokenizer doesn't invalidate the tokens; dropping the input String would invalidate all of them.</text>
</svg>
:::

Note the difference between `-> Option<&'src str>` and an elided `-> Option<&str>`: by rule 3, the elided version would tie each token to the `&mut self` borrow, so you couldn't call `next_token` again while holding a token, and tokens couldn't outlive the tokenizer. Choosing the right lifetime for an output is a real design decision.

:::quiz single
In `struct View<'a> { data: &'a [u8] }`, what does the compiler enforce?
- [ ] That `data` is never empty
- [x] That no `View` value is used after the slice it borrows is freed
- [ ] That `View` is `Copy`
- [ ] That the slice lives forever
> A struct holding a reference is itself a kind of borrow.
:::

:::quiz multi
For `impl<'src> Tokenizer<'src> { fn next_token(&mut self) -> Option<&'src str> }`, which are true?
- [x] Returned tokens may be kept after the tokenizer is dropped
- [x] You can call `next_token` again while holding earlier tokens
- [ ] The tokens are copied out of the input
- [x] With the elided signature `-> Option<&str>`, tokens would be tied to the `&mut self` borrow instead
> Explicit lifetimes are how you tell the compiler "this output borrows from what the struct borrows, not from the struct itself".
:::

:::exercise A word tokenizer
Implement `struct Words<'a> { rest: &'a str }` with `fn new(s: &'a str) -> Self` and `fn next_word(&mut self) -> Option<&'a str>`, which returns the next run of **alphanumeric** characters, skipping everything else (spaces, punctuation). Words must be slices of the original input with lifetime `'a`. Use `find(|c: char| c.is_alphanumeric())` to skip to the start, and `find(|c: char| !c.is_alphanumeric())` to find the end.
```rust starter
struct Words<'a> { rest: &'a str }

impl<'a> Words<'a> {
    fn new(s: &'a str) -> Self { Words { rest: s } }
    fn next_word(&mut self) -> Option<&'a str> {
        let rest = self.rest.trim_start();
        if rest.is_empty() { return None; }
        let end = rest.find(' ').unwrap_or(rest.len());
        let (w, tail) = rest.split_at(end);
        self.rest = tail;
        Some(w)
    }
}
```
```rust solution
struct Words<'a> { rest: &'a str }

impl<'a> Words<'a> {
    fn new(s: &'a str) -> Self {
        Words { rest: s }
    }
    fn next_word(&mut self) -> Option<&'a str> {
        let start = self.rest.find(|c: char| c.is_alphanumeric())?;
        let rest = &self.rest[start..];
        let end = rest.find(|c: char| !c.is_alphanumeric()).unwrap_or(rest.len());
        let (word, tail) = rest.split_at(end);
        self.rest = tail;
        Some(word)
    }
}
```
```rust tests
fn collect(s: &str) -> Vec<&str> {
    let mut w = Words::new(s);
    let mut out = Vec::new();
    while let Some(x) = w.next_word() { out.push(x); }
    out
}

fn main() {
    check_eq!(collect("Hello, world!"), vec!["Hello", "world"]);
    check_eq!(collect("  --rust--is...fun  "), vec!["rust", "is", "fun"]);
    check_eq!(collect("élan vital 42x"), vec!["élan", "vital", "42x"]);
    check_eq!(collect("?!"), Vec::<&str>::new());
    let text = String::from("keep these words");
    let first = { let mut w = Words::new(&text); w.next_word() };
    check_eq!(first, Some("keep"));
    cm::done();
}
```
- **L1** The struct holds a borrowed slice, so it needs the lifetime parameter `'a`.
- **L3** `impl<'a>` declares the lifetime for the whole block.
- **L8** Skip to the first alphanumeric character; if there is none, `?` returns `None`. The starter only skipped whitespace, so punctuation stayed attached to words.
- **L9–L11** Find where the word ends. `find` with a closure tests each character; `unwrap_or` handles a word at the very end. The starter split only at spaces.
- **L12–L13** Advance past the word and return it. The return type `&'a str` lets the last test keep `first` after the `Words` value is dropped.
:::

## 11.5 'static, bounds, and when to own instead

**`'static`** is the lifetime of the whole program. String literals are `&'static str`; so are references to `static` items. Two different things are often confused:

- **`&'static T`** — a reference that's valid forever. Rare outside literals and constants.
- **`T: 'static`** — a *bound* on a type: "`T` contains no references that could expire". `String`, `Vec<i32>` and `i32` all satisfy `T: 'static` (they own their data); `&'a str` doesn't, unless `'a` is `'static`. This bound appears on `std::thread::spawn` (a thread may outlive the caller, so it can't borrow from the caller's stack — Module 20).

Similarly, **`T: 'a`** means "every reference inside `T` lives at least as long as `'a`".

```rust
use std::fmt::Display;

fn describe<T: Display + 'static>(value: T) -> String {   // T must own its data
    format!("<{value}>")
}

fn main() {
    let owned = String::from("owned");
    println!("{}", describe(owned));          // String: 'static ✓
    println!("{}", describe(42));             // i32: 'static ✓
    println!("{}", describe("literal"));      // &'static str ✓
    let local = String::from("local");
    let r: &str = &local;
    println!("{}", describe(r.to_string()));  // passing `r` itself wouldn't compile: it borrows a local
}
```

**When to stop fighting lifetimes.** References in structs are ideal for short-lived views (parsers, iterators, function-local helpers). For long-lived data structures — a configuration that lives for the whole program, a cache, data shared between threads — store **owned** data (`String`, `Vec<T>`), or share it with `Rc`/`Arc` (Modules 15 and 20). A struct full of lifetime parameters that are hard to satisfy is usually a sign the data should be owned. `std::borrow::Cow<'a, str>` ("clone on write") is a middle ground: it holds either a borrowed `&'a str` or an owned `String`, allocating only when a modification is actually needed.

:::quiz single
Which of these types satisfies the bound `T: 'static`?
- [ ] `&'a str` for a short-lived `'a`
- [x] `Vec<String>`
- [ ] `Tokenizer<'a>` holding a borrowed slice
- [ ] `&'a mut i32`
> Owned data never expires on its own, so it satisfies `'static`, even though the value itself can be dropped at any time.
:::

:::quiz multi
Which statements are true?
- [x] String literals have type `&'static str`
- [x] `T: 'static` doesn't mean a `T` value lives forever
- [x] `Cow<'a, str>` can hold either borrowed or owned text
- [ ] Every struct field must have a lifetime annotation
> Only reference fields (and fields of types that themselves have lifetime parameters) need one.
:::

:::exercise Look up a key with independent lifetimes
Write `fn find_value<'h>(haystack: &'h str, key: &str) -> Option<&'h str>` that finds `key=value` pairs separated by `;` (e.g. `"a=1;name=Ferris;b=2"`), and returns the value for `key`, trimmed, as a slice of the **haystack**. Because the result borrows only from `haystack`, the caller may drop `key` and keep using the result (the tests do exactly that). Keys must match exactly: `"a"` must not match `"ab=…"`.
```rust starter
fn find_value<'h>(haystack: &'h str, key: &str) -> Option<&'h str> {
    let start = haystack.find(key)?;
    let rest = &haystack[start + key.len() + 1..];
    Some(rest.split(';').next().unwrap_or(rest))
}
```
```rust solution
fn find_value<'h>(haystack: &'h str, key: &str) -> Option<&'h str> {
    for pair in haystack.split(';') {
        if let Some((k, v)) = pair.split_once('=') {
            if k.trim() == key {
                return Some(v.trim());
            }
        }
    }
    None
}
```
```rust tests
fn main() {
    let data = String::from("ab=0; a = 1 ;name=Ferris;b=2");
    let v = {
        let key = String::from("name");
        find_value(&data, &key)
    };
    check_eq!(v, Some("Ferris"));
    check_eq!(find_value(&data, "a"), Some("1"));
    check_eq!(find_value(&data, "b"), Some("2"));
    check_eq!(find_value(&data, "zzz"), None);
    check_eq!(find_value("novalue", "novalue"), None);
    cm::done();
}
```
- **L1** Only `haystack` has a named lifetime tied to the output; `key` gets its own, unrelated lifetime by elision rule 1. That's what lets the test drop `key` before using `v`. With `fn find_value<'h>(haystack: &'h str, key: &'h str)`, the test would fail to compile.
- **L2–L8** Split into pairs and compare whole keys. The starter searched for the key as a substring: `"a"` matched inside `"ab=0"`, returning `"0"`, and it **panicked** with an out-of-range slice when the key appeared without a value.
:::

## 11.6 When one lifetime isn't enough, and what variance means

Most signatures need no annotation at all, and most of the others need one. Now and then one is too few. Look at a type that holds two references:

```rust error E0597
struct Finder<'a> { text: &'a str, word: &'a str }     // one lifetime for both

impl<'a> Finder<'a> {
    fn first(&self) -> Option<&'a str> {
        self.text.find(self.word).map(|i| &self.text[i..])
    }
}

fn main() {
    let text = String::from("the quick fox");
    let found;
    {
        let word = String::from("quick");
        found = Finder { text: &text, word: &word }.first();
    }                                                  // word is gone, but found only uses text
    println!("{found:?}");
}
```

With a single `'a`, the signature says "the result depends on both". Give each reference its own name, and return only the one that matters:

```rust
struct Finder<'t, 'w> { text: &'t str, word: &'w str }

impl<'t> Finder<'t, '_> {
    fn first(&self) -> Option<&'t str> {
        self.text.find(self.word).map(|i| &self.text[i..])
    }
}

fn main() {
    let text = String::from("the quick fox");
    let found;
    {
        let word = String::from("quick");
        found = Finder { text: &text, word: &word }.first();
    }
    println!("{found:?}");
}
```

**Variance in three sentences.** A longer lifetime may be used where a shorter one is expected: a `&'static str` is accepted as a `&'a str`. That's called *covariance*, and it's why you can pass a literal nearly everywhere. Behind a `&mut` it's forbidden (*invariance*), because the callee could store a short-lived value in a long-lived place:

```rust error E0597
fn store<'a>(slot: &mut &'a str, value: &'a str) {
    *slot = value;
}

fn main() {
    let mut name: &str = "fixed";
    {
        let temporary = String::from("short-lived");
        store(&mut name, &temporary);        // would leave name dangling
    }
    println!("{name}");
}
```

| Type | Lifetime `'a` may shrink? |
|---|---|
| `&'a T` | yes |
| `Vec<&'a T>`, `Box<&'a T>` | yes, when owned |
| `&mut Vec<&'a T>`, `Cell<&'a T>` | no: something shorter could be put in |

:::quiz single
`fn pick<'a>(x: &'a str, y: &str) -> &'a str`. What does the signature promise?
- [ ] `y` must live as long as `x`
- [x] The result points into `x` (or static data), never into `y`
- [ ] Both arguments have the same lifetime
- [ ] The result lives for ever
> `y` has its own, unnamed lifetime. Returning `y` would be a compile error.
:::

:::exercise Split that outlives its separator
`Splitter` walks through a text and yields the parts between occurrences of a separator. The tests drop the separator while still holding the parts. Make that possible by giving the struct two lifetimes, and fix the bug that loses the last part.
```rust starter
struct Splitter<'t, 's> { rest: Option<&'t str>, sep: &'s str }

impl<'t> Splitter<'t, '_> {
    fn next_part(&mut self) -> Option<&'t str> {
        let rest = self.rest?;
        let i = rest.find(self.sep)?;
        self.rest = Some(&rest[i + self.sep.len()..]);
        Some(&rest[..i])
    }
}
```
```rust solution
struct Splitter<'t, 's> { rest: Option<&'t str>, sep: &'s str }

impl<'t> Splitter<'t, '_> {
    fn next_part(&mut self) -> Option<&'t str> {
        let rest = self.rest?;
        match rest.find(self.sep) {
            Some(i) => {
                self.rest = Some(&rest[i + self.sep.len()..]);
                Some(&rest[..i])
            }
            None => self.rest.take(),
        }
    }
}
```
```rust tests
fn parts<'t>(text: &'t str, sep: String) -> Vec<&'t str> {
    let mut s = Splitter { rest: Some(text), sep: &sep };
    let mut v = Vec::new();
    while let Some(p) = s.next_part() { v.push(p); }
    v
}
fn main() {
    let text = String::from("a, b, c");
    check_eq!(parts(&text, ", ".to_string()), vec!["a", "b", "c"]);
    check_eq!(parts("abc", "-".to_string()), vec!["abc"]);
    check_eq!(parts("a--", "-".to_string()), vec!["a", "", ""]);
    check_eq!(parts("", "x".to_string()), vec![""]);
    cm::done();
}
```
- **L1** Two names, because the text and the separator have different owners.
- **L4** The result is tied to `'t` only. That's why `parts` may drop `sep` and still return the pieces.
- **L11** No separator left: hand out the remainder and leave `None` behind, so the next call ends the walk. The starter's `?` returned early and dropped the last part.
:::

## This module on one page

- An annotation describes a relationship. It never extends a life.
- One input reference: the result is tied to it. A `&self` method: the result is tied to `self`.
- Annotate when there are several inputs and the compiler can't tell which one the result comes from.
- A struct that holds a reference can't outlive the data.
- `'static` means "valid for the whole program". It isn't a repair kit.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Adding `'static` until it compiles | return an owned value, or fix the ownership |
| One `'a` for everything | one name per independent source |
| A struct full of references as a first design | own the data; borrow later if a measurement says so |

## Module project: a zero-copy JSON parser

**Goal.** Parse JSON into a tree of `Value<'a>` nodes whose strings are **slices of the input** — no string is copied. The parser is a struct holding `&'a str` and a byte position; every node it returns carries the lifetime `'a`, so the compiler guarantees that the tree can't outlive the text it points into. Errors report the byte offset. (For simplicity, string escapes are kept as written, unprocessed; a full parser would return `Cow<'a, str>` and allocate only for strings that contain escapes.)

:::answer Full solution with line-by-line explanation
```rust
use std::fmt;

#[derive(Debug, PartialEq)]
enum Value<'a> {
    Null,
    Bool(bool),
    Num(f64),
    Str(&'a str),
    Arr(Vec<Value<'a>>),
    Obj(Vec<(&'a str, Value<'a>)>),
}

#[derive(Debug)]
struct ParseError {
    pos: usize,
    msg: String,
}

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "at byte {}: {}", self.pos, self.msg)
    }
}

struct Parser<'a> {
    src: &'a str,
    pos: usize,
}

impl<'a> Parser<'a> {
    fn new(src: &'a str) -> Self {
        Parser { src, pos: 0 }
    }

    fn err<T>(&self, msg: &str) -> Result<T, ParseError> {
        Err(ParseError { pos: self.pos, msg: msg.to_string() })
    }

    fn peek(&self) -> Option<u8> {
        self.src.as_bytes().get(self.pos).copied()
    }

    fn skip_ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\n' | b'\t' | b'\r')) {
            self.pos += 1;
        }
    }

    fn expect(&mut self, byte: u8) -> Result<(), ParseError> {
        self.skip_ws();
        if self.peek() == Some(byte) {
            self.pos += 1;
            Ok(())
        } else {
            self.err(&format!("expected `{}`", byte as char))
        }
    }

    fn parse(mut self) -> Result<Value<'a>, ParseError> {
        let v = self.value()?;
        self.skip_ws();
        if self.pos != self.src.len() {
            return self.err("trailing characters");
        }
        Ok(v)
    }

    fn value(&mut self) -> Result<Value<'a>, ParseError> {
        self.skip_ws();
        match self.peek() {
            None => self.err("unexpected end of input"),
            Some(b'n') => self.literal("null", Value::Null),
            Some(b't') => self.literal("true", Value::Bool(true)),
            Some(b'f') => self.literal("false", Value::Bool(false)),
            Some(b'"') => Ok(Value::Str(self.string()?)),
            Some(b'[') => self.array(),
            Some(b'{') => self.object(),
            Some(b'-' | b'0'..=b'9') => self.number(),
            Some(_) => self.err("unexpected character"),
        }
    }

    fn literal(&mut self, word: &str, v: Value<'a>) -> Result<Value<'a>, ParseError> {
        if self.src[self.pos..].starts_with(word) {
            self.pos += word.len();
            Ok(v)
        } else {
            self.err(&format!("expected `{word}`"))
        }
    }

    fn string(&mut self) -> Result<&'a str, ParseError> {
        self.expect(b'"')?;
        let start = self.pos;
        let bytes = self.src.as_bytes();
        while let Some(&b) = bytes.get(self.pos) {
            match b {
                b'"' => {
                    let s = &self.src[start..self.pos];
                    self.pos += 1;
                    return Ok(s);
                }
                b'\\' => self.pos += 2,
                _ => self.pos += 1,
            }
        }
        self.err("unterminated string")
    }

    fn number(&mut self) -> Result<Value<'a>, ParseError> {
        let start = self.pos;
        while matches!(self.peek(), Some(b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')) {
            self.pos += 1;
        }
        match self.src[start..self.pos].parse::<f64>() {
            Ok(n) => Ok(Value::Num(n)),
            Err(_) => Err(ParseError { pos: start, msg: "invalid number".into() }),
        }
    }

    fn array(&mut self) -> Result<Value<'a>, ParseError> {
        self.expect(b'[')?;
        let mut items = Vec::new();
        self.skip_ws();
        if self.peek() == Some(b']') {
            self.pos += 1;
            return Ok(Value::Arr(items));
        }
        loop {
            items.push(self.value()?);
            self.skip_ws();
            match self.peek() {
                Some(b',') => self.pos += 1,
                Some(b']') => { self.pos += 1; return Ok(Value::Arr(items)); }
                _ => return self.err("expected `,` or `]`"),
            }
        }
    }

    fn object(&mut self) -> Result<Value<'a>, ParseError> {
        self.expect(b'{')?;
        let mut fields = Vec::new();
        self.skip_ws();
        if self.peek() == Some(b'}') {
            self.pos += 1;
            return Ok(Value::Obj(fields));
        }
        loop {
            self.skip_ws();
            let key = self.string()?;
            self.expect(b':')?;
            let v = self.value()?;
            fields.push((key, v));
            self.skip_ws();
            match self.peek() {
                Some(b',') => self.pos += 1,
                Some(b'}') => { self.pos += 1; return Ok(Value::Obj(fields)); }
                _ => return self.err("expected `,` or `}`"),
            }
        }
    }
}

impl<'a> Value<'a> {
    fn get(&self, key: &str) -> Option<&Value<'a>> {
        match self {
            Value::Obj(fields) => fields.iter().find(|(k, _)| *k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    fn count(&self) -> usize {
        match self {
            Value::Arr(items) => 1 + items.iter().map(Value::count).sum::<usize>(),
            Value::Obj(fields) => 1 + fields.iter().map(|(_, v)| v.count()).sum::<usize>(),
            _ => 1,
        }
    }
}

fn main() {
    let text = String::from(r#"{
        "name": "Rust Mastery",
        "version": 1.5,
        "tags": ["ownership", "borrowing", "lifetimes"],
        "stable": true,
        "author": {"name": "Ferris", "legs": 10},
        "license": null
    }"#);

    match Parser::new(&text).parse() {
        Ok(doc) => {
            println!("parsed {} nodes", doc.count());
            if let Some(Value::Str(name)) = doc.get("name") {
                let offset = name.as_ptr() as usize - text.as_ptr() as usize;
                println!("name = {name:?} (a slice of the input at byte {offset})");
            }
            if let Some(Value::Arr(tags)) = doc.get("tags") {
                println!("{} tags: {:?}", tags.len(), tags);
            }
            let legs = doc.get("author").and_then(|a| a.get("legs"));
            println!("author.legs = {legs:?}");
        }
        Err(e) => println!("error {e}"),
    }

    for bad in [r#"{"a": [1, 2,}"#, r#"[1, 2] x"#, r#"{"open": "str"#, r#"[tru]"#, "-"] {
        match Parser::new(bad).parse() {
            Ok(v) => println!("{bad:<16} -> unexpectedly ok: {v:?}"),
            Err(e) => println!("{bad:<16} -> error {e}"),
        }
    }
}
```
- **L3–L11** Every string in the tree, including object keys, is a `&'a str` into the input. Because `Value` holds references, it needs the lifetime parameter, and so does every type that contains it.
- **L13–L23** An owned error type with the byte position, so errors can outlive the input.
- **L25–L28** The parser borrows the source and tracks a byte position. Working on bytes is safe here because every JSON delimiter is ASCII, and slices are taken only at those delimiters, which are always char boundaries.
- **L35–L37** A small generic helper so every error site can write `self.err("…")`.
- **L39–L47** `peek` returns the current byte without advancing; `skip_ws` uses `matches!` with an or-pattern of byte literals.
- **L49–L57** `expect` consumes one specific delimiter or reports what was expected.
- **L59–L66** The entry point takes `self` by value (the parser is used up); after one value, only whitespace may remain.
- **L68–L81** One `match` on the first byte decides what kind of value follows. The return type `Result<Value<'a>, …>` ties the value to the input, **not** to `&mut self`.
- **L83–L90** Keywords: compare and advance.
- **L92–L108** Strings are found by scanning to the closing quote, skipping over escaped characters; the result `&self.src[start..self.pos]` is a slice of the input with lifetime `'a`.
- **L110–L119** Numbers: take the run of number-like bytes and let `f64::from_str` validate it; the error points at the number's start.
- **L121–L138** Arrays: an empty array is a special case; otherwise loop over values separated by commas. Each element is pushed into the `Vec` — the vector is owned, but its strings still borrow from the input.
- **L140–L161** Objects follow the same pattern with `"key": value` pairs.
- **L165–L170** `get` returns a reference into the tree; its elided lifetime is tied to `&self`, while the `Value<'a>` it points to still carries `'a`.
- **L172–L178** A recursive node count using iterator sums.
- **L182–L189** `r#"…"#` is a **raw string literal**: backslashes and quotes inside are taken literally, which is convenient for JSON.
- **L191–L205** Parse, then show that `name` points into `text`, not into a copy.
- **L207–L212** Malformed inputs each produce a positioned error.

Output:

```text
parsed 12 nodes
name = "Rust Mastery" (a slice of the input at byte 19)
3 tags: [Str("ownership"), Str("borrowing"), Str("lifetimes")]
author.legs = Some(Num(10.0))
{"a": [1, 2,}    -> error at byte 12: unexpected character
[1, 2] x         -> error at byte 7: trailing characters
{"open": "str    -> error at byte 13: unterminated string
[tru]            -> error at byte 1: expected `true`
-                -> error at byte 0: invalid number
```
:::

## Five books, one chapter

:::merge
all: Lifetimes link outputs to inputs, so that the compiler can check each function on its own.
trpl | introduces them last among generics, traits and lifetimes, with the function `longest`.
progrust | puts them in the chapter on references, where the dangling pointer is the main actor.
inaction | mentions them early in passing, and returns when structs need them.
rustaceans | adds what the others leave out: lifetimes as regions of the control flow, generic lifetimes, and variance (section 11.6 here).
differ: The first three let you use lifetimes. The fourth lets you predict the compiler. You need it when you write your own containers.
:::

**Further reading on this topic**

:::books
nomicon | Lifetimes; Subtyping and Variance | The exact rules, with the drop check
effective | Item 14 | Understanding lifetimes
:::
