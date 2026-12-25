---
title: ★ Slices and Strings
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 12 h
summary: Borrowed views into contiguous data. Slices (&[T] and &mut [T]) as fat pointers and their toolkit of methods; str and String - borrowed versus owned UTF-8 text; why strings can't be indexed by position, and how to work with bytes, chars and char boundaries; a practical text-processing toolkit (split, trim, find, replace, parse, collect, join); and byte strings and conversions from raw bytes. Project: a zero-copy text analyser.
tag: Views into text and lists: cheap, safe, and aware of Unicode.
first: 1,2,3,4,5
---

A **slice** is a borrowed view of a run of elements that someone else owns: part or all of an array, a `Vec`, or a `String`. Slices let a function work on "some numbers" or "some text" without caring who owns them or how they were stored. Strings in Rust are slices too, with one extra promise: the bytes are valid **UTF-8**.

:::start
plain: A slice is a window onto part of a row of values. It doesn't own the row. For text there's one extra rule: some characters are wider than others, so the window's edges must fall between characters.
can: pass parts of arrays and strings without copying
can: explain why `s[0]` doesn't work on text
can: split, search, trim and build strings
words: slice, fat pointer, UTF-8, code point, char boundary, string literal, capacity
:::

## 7.1 Slices

`&[T]` is a shared slice of `T`s; `&mut [T]` is a mutable one. A slice reference is a **fat pointer**: two words, the address of the first element and the number of elements.

:::figure A slice is a (pointer, length) pair pointing into memory owned by someone else. Taking a slice copies nothing
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<defs><marker id="ah71" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<g class="mono sm">
<text x="20" y="22" class="b">let v = vec![10, 20, 30, 40, 50, 60];</text>
<rect class="boxa" x="20" y="36" width="70" height="30"/><text x="55" y="56" text-anchor="middle">ptr</text>
<rect class="boxa" x="90" y="36" width="70" height="30"/><text x="125" y="56" text-anchor="middle">len 6</text>
<rect class="boxa" x="160" y="36" width="70" height="30"/><text x="195" y="56" text-anchor="middle">cap 6</text>
<rect class="boxg" x="320" y="36" width="50" height="30"/><text x="345" y="56" text-anchor="middle">10</text>
<rect class="boxg" x="370" y="36" width="50" height="30"/><text x="395" y="56" text-anchor="middle">20</text>
<rect class="boxg" x="420" y="36" width="50" height="30" style="stroke-width:3"/><text x="445" y="56" text-anchor="middle">30</text>
<rect class="boxg" x="470" y="36" width="50" height="30" style="stroke-width:3"/><text x="495" y="56" text-anchor="middle">40</text>
<rect class="boxg" x="520" y="36" width="50" height="30" style="stroke-width:3"/><text x="545" y="56" text-anchor="middle">50</text>
<rect class="boxg" x="570" y="36" width="50" height="30"/><text x="595" y="56" text-anchor="middle">60</text>
<text x="20" y="122" class="b">let s: &amp;[i32] = &amp;v[2..5];</text>
<rect class="box" x="20" y="136" width="70" height="30"/><text x="55" y="156" text-anchor="middle">ptr</text>
<rect class="box" x="90" y="136" width="70" height="30"/><text x="125" y="156" text-anchor="middle">len 3</text>
</g>
<path class="lnA" d="M55,66 C55,90 330,90 340,70" fill="none" marker-end="url(#ah71)"/>
<path class="lnA" d="M55,166 C55,184 440,184 444,70" fill="none" marker-end="url(#ah71)"/>
<text x="420" y="94" class="sm t-acc">s[0] s[1] s[2]</text>
<text x="250" y="160" class="sm t-mut">16 bytes: no capacity, and it owns nothing</text>
</svg>
:::

```rust
fn sum(values: &[i32]) -> i32 {          // works for arrays, Vecs and sub-slices
    let mut total = 0;
    for v in values {
        total += v;
    }
    total
}

fn main() {
    let arr = [1, 2, 3, 4, 5];
    let v = vec![10, 20, 30, 40];
    println!("{} {} {}", sum(&arr), sum(&v), sum(&v[1..3]));   // &Vec<i32> coerces to &[i32]

    let s = &arr[1..4];                  // [2, 3, 4]
    println!("{:?} len={} first={:?} last={:?}", s, s.len(), s.first(), s.last());
    let (left, right) = arr.split_at(2);
    println!("{left:?} | {right:?} contains 4? {}", arr.contains(&4));
    for w in arr.windows(3) { print!("{w:?} "); }      // overlapping windows
    println!();
    for c in v.chunks(3) { print!("{c:?} "); }         // non-overlapping chunks
    println!();

    let mut nums = [5, 3, 8, 1];
    let m: &mut [i32] = &mut nums[..];
    m.sort();                            // sorts in place through the slice
    m.reverse();
    println!("{nums:?}, binary search for 3 in ascending order: {:?}", [1, 3, 5, 8].binary_search(&3));
}
```

| Range | Meaning |
|---|---|
| `&v[a..b]` | elements `a` up to but not including `b` |
| `&v[a..]`, `&v[..b]`, `&v[..]` | from `a` to the end, from the start to `b`, everything |
| `&v[a..=b]` | including `b` |

A range outside the bounds, or with `a > b`, **panics**. The non-panicking versions are `v.get(a..b)` (an `Option<&[T]>`), and methods like `first`, `last`, `split_first`.

:::quiz single
How big is a `&[u64]` value on a 64-bit machine, whatever the slice's length?
- [ ] 8 bytes
- [x] 16 bytes: a pointer and a length
- [ ] 24 bytes
- [ ] 8 bytes times the number of elements
> A `Vec` header is 24 bytes (pointer, length, capacity); a slice has no capacity because it can't grow.
:::

:::quiz multi
Which calls compile, given `fn f(x: &[i32])` and `let v = vec![1, 2, 3]; let a = [4, 5];`?
- [x] `f(&v)`
- [x] `f(&a)`
- [x] `f(&v[1..])`
- [ ] `f(v)`
> `f(v)` would try to pass a `Vec<i32>` by value where a slice reference is expected.
:::

:::exercise The best window
Write `fn best_window(v: &[i32], k: usize) -> Option<(usize, i32)>` that returns the starting index and the sum of the length-`k` window with the **largest** sum (the first one, if several tie), or `None` if `k` is 0 or longer than the slice. Use `v.windows(k)` with `.enumerate()`.
```rust starter
fn best_window(v: &[i32], k: usize) -> Option<(usize, i32)> {
    let mut best: Option<(usize, i32)> = None;
    for (i, w) in v.windows(k).enumerate() {
        let s: i32 = w.iter().sum();
        if best.is_none() || s >= best.unwrap().1 {
            best = Some((i, s));
        }
    }
    best
}
```
```rust solution
fn best_window(v: &[i32], k: usize) -> Option<(usize, i32)> {
    if k == 0 {
        return None;
    }
    let mut best: Option<(usize, i32)> = None;
    for (i, w) in v.windows(k).enumerate() {
        let s: i32 = w.iter().sum();
        match best {
            Some((_, b)) if s <= b => {}
            _ => best = Some((i, s)),
        }
    }
    best
}
```
```rust tests
fn main() {
    check_eq!(best_window(&[1, 3, -1, 5, 2, -4], 2), Some((3, 7)));
    check_eq!(best_window(&[2, 2, 2, 2], 2), Some((0, 4)));
    check_eq!(best_window(&[-3, -1, -2], 1), Some((1, -1)));
    check_eq!(best_window(&[1, 2], 3), None);
    check_eq!(best_window(&[1, 2], 0), None);
    cm::done();
}
```
- **L2–L4** `windows(0)` panics ("window size must be non-zero"), so reject `k == 0` first. A `k` longer than the slice is handled for free: `windows` then yields nothing and `best` stays `None`.
- **L6–L7** Each window `w` is itself a `&[i32]`, a view into `v`; summing it borrows, never copies.
- **L8–L11** Keep the current best unless the new sum is strictly larger. The starter used `>=`, so ties moved the answer to the **last** window with that sum. The `match` with a guard makes the "keep" case explicit.
:::

## 7.2 str and String

Rust has two main string types:

| | `String` | `&str` |
|---|---|---|
| What | an owned, growable buffer of UTF-8 bytes | a borrowed view of UTF-8 bytes |
| Layout | pointer, length, capacity (24 bytes) | pointer, length (16 bytes) |
| Where the text lives | its own heap block | anywhere: in a `String`, in the program's read-only data, in a buffer |
| Can grow / change? | yes (`push_str`, `insert`, `clear`…) | no |
| Typical use | building and storing text | passing text around, function parameters |

`str` itself (without `&`) is the type of the UTF-8 bytes; you almost always meet it behind a reference. A **string literal** `"hello"` has type `&'static str`: its bytes are part of the compiled program and live for the whole run.

:::widget utf8 text="Grüße, 世界 🦀"
:::

```rust
fn main() {
    let literal: &'static str = "hi";        // points into the program's read-only data
    let mut owned = String::from(literal);   // copies the bytes into a new heap block
    owned.push_str(" there");                // grows the String
    owned.push('!');
    let view: &str = &owned;                 // &String coerces to &str
    let part: &str = &owned[3..8];           // a slice of the text: "there"

    // Four common ways to make an owned String from a &str:
    let a = "x".to_string();
    let b = String::from("x");
    let c = "x".to_owned();
    let d: String = "x".into();
    println!("{owned} | {view} | {part} | {a}{b}{c}{d}");

    // Concatenation
    let first = String::from("Hello");
    let second = "world";
    let joined = first + ", " + second;      // `+` takes ownership of `first` and appends
    let formatted = format!("{joined}! {}", 2026);   // format! borrows everything
    println!("{formatted}");
}
```

The `+` operator is `fn add(self, s: &str) -> String`: it **consumes** the left `String` and reuses its buffer. That's efficient, but it means `first` is moved. `format!` borrows all of its arguments and allocates one new string, which is usually clearer.

:::quiz single
What is the type of the literal `"crab"`?
- [ ] `String`
- [x] `&'static str`
- [ ] `[char; 4]`
- [ ] `str`
> Its bytes are embedded in the executable, so a reference to them is valid for the whole program (`'static`).
:::

:::quiz multi
Which statements are true?
- [x] `&String` coerces automatically to `&str`
- [x] `s1 + &s2` moves `s1` and borrows `s2`
- [ ] A `&str` always points to heap memory
- [x] `format!` doesn't take ownership of its arguments
> A `&str` can point into a `String`'s heap block, into the program's read-only data, or even into a stack buffer.
:::

:::exercise Title Case
Write `fn title_case(s: &str) -> String` that capitalises the first letter of every word and lower-cases the rest, with words separated by single spaces in the output, whatever whitespace separated them in the input. For each word, take the first char with `w.chars()`'s `.next()`, upper-case it with `to_uppercase()` (which yields one or more chars: `'ß'.to_uppercase()` is "SS"), and lower-case the remainder.
```rust starter
fn title_case(s: &str) -> String {
    let mut out = String::new();
    for w in s.split(' ') {
        let mut chars = w.chars();
        if let Some(first) = chars.next() {
            out.push(first.to_ascii_uppercase());
            out.push_str(chars.as_str());
            out.push(' ');
        }
    }
    out
}
```
```rust solution
fn title_case(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for w in s.split_whitespace() {
        if !out.is_empty() {
            out.push(' ');
        }
        let mut chars = w.chars();
        if let Some(first) = chars.next() {
            out.extend(first.to_uppercase());
            out.push_str(&chars.as_str().to_lowercase());
        }
    }
    out
}
```
```rust tests
fn main() {
    check_eq!(title_case("hello world"), "Hello World");
    check_eq!(title_case("  rUST   is\tFUN "), "Rust Is Fun");
    check_eq!(title_case("élan vital"), "Élan Vital");
    check_eq!(title_case(""), "");
    check_eq!(title_case("one"), "One");
    cm::done();
}
```
- **L2** Pre-size the output: the result is at most about as long as the input, so this usually avoids any reallocation.
- **L3** `split_whitespace` splits on any run of Unicode whitespace and skips empty pieces. The starter's `split(' ')` produced empty "words" for double spaces and didn't split on tabs.
- **L4–L6** Put a space **between** words, never after the last one (the starter left a trailing space).
- **L7–L8** `chars()` decodes UTF-8 into `char`s; `next()` takes the first one.
- **L9** `to_uppercase` handles any alphabet (É, not just ASCII) and returns an iterator, because some characters upper-case to several; `extend` appends them all.
- **L10** `chars.as_str()` is the rest of the word, still a borrowed slice; lower-casing it allocates a small `String`, which is appended and dropped.
:::

## 7.3 Bytes, chars and indexing

Rust strings **cannot be indexed by position**: `s[0]` doesn't compile. In UTF-8 a character takes 1 to 4 bytes, so "the i-th character" can't be found without scanning from the start, and "the i-th byte" may be in the middle of a character. Rust makes you say which you mean:

| You want | Write | Cost |
|---|---|---|
| number of bytes | `s.len()` | O(1) |
| number of chars | `s.chars().count()` | O(n) |
| the bytes | `s.bytes()` or `s.as_bytes()` | |
| the chars | `s.chars()` | decodes as it goes |
| chars with their byte offsets | `s.char_indices()` | |
| a substring by byte range | `&s[a..b]` | O(1), **panics if a or b is not a char boundary** |
| a substring, checked | `s.get(a..b)` | `None` instead of panicking |
| the n-th char | `s.chars().nth(n)` | O(n) |

```rust panic
fn main() {
    let s = "naïve café";
    println!("{} bytes, {} chars", s.len(), s.chars().count());
    for (i, c) in s.char_indices() {
        print!("{i}:{c} ");
    }
    println!();
    println!("bytes: {:?}", &s.as_bytes()[..6]);
    println!("{:?} {:?}", s.get(0..4), s.get(0..3));    // byte 3 is inside 'ï'
    println!("{}", &s[0..3]);                            // panics: not a char boundary
}
```

A `char` is a Unicode **scalar value**, which isn't always what a human calls a character: "é" may be one `char` (U+00E9) or two (`e` + a combining accent), and many emoji are several `char`s joined together. User-perceived characters are called **grapheme clusters**; counting them needs the `unicode-segmentation` crate.

:::quiz single
Why doesn't `let c = s[0];` compile for `s: &str`?
- [ ] Strings are immutable
- [x] Indexing would have to choose between a byte and a character; Rust makes you ask explicitly (`s.as_bytes()[0]` or `s.chars().next()`)
- [ ] Strings start at index 1
- [ ] Only `String` can be indexed
> It would also be misleading: indexing suggests O(1), but finding the n-th char is O(n).
:::

:::quiz multi
For `let s = "€5";` (the euro sign is 3 bytes), which are true?
- [x] `s.len() == 4`
- [x] `&s[3..]` is `"5"`
- [ ] `&s[1..]` is `"5"`
- [x] `s.get(1..)` is `None`
> Byte 1 is inside the euro sign, so `&s[1..]` panics and `get` returns `None`.
:::

:::exercise Truncate safely
Write `fn truncate_chars(s: &str, max: usize) -> &str` that returns at most the first `max` **characters** of `s` as a slice of it (no allocation). Find the byte offset of the char at position `max` with `s.char_indices().nth(max)`; if there is none, the whole string fits.
```rust starter
fn truncate_chars(s: &str, max: usize) -> &str {
    if s.len() <= max {
        s
    } else {
        &s[..max]
    }
}
```
```rust solution
fn truncate_chars(s: &str, max: usize) -> &str {
    match s.char_indices().nth(max) {
        Some((byte_index, _)) => &s[..byte_index],
        None => s,
    }
}
```
```rust tests
fn main() {
    check_eq!(truncate_chars("hello", 3), "hel");
    check_eq!(truncate_chars("hello", 10), "hello");
    check_eq!(truncate_chars("héllo", 2), "hé");
    check_eq!(truncate_chars("🦀🦀🦀", 1), "🦀");
    check_eq!(truncate_chars("abc", 0), "");
    check_eq!(truncate_chars("", 5), "");
    cm::done();
}
```
- **L2** `char_indices()` yields `(byte offset, char)` pairs; `nth(max)` skips to the char at position `max` — the first one that should be cut off.
- **L3** Its byte offset is exactly where the kept part ends, and it's guaranteed to be a char boundary. The starter treated `max` as a byte count: `"héllo"` with 2 cut through the middle of `é` and **panicked**, and for ASCII text it only worked by accident.
- **L4** Fewer than `max + 1` chars: return everything.
:::

## 7.4 A text-processing toolkit

Most text work combines a few dozen methods. All the searching and splitting methods return borrowed `&str` slices; only transformations that change the text (`replace`, `to_uppercase`, `repeat`) allocate a new `String`.

| Task | Methods |
|---|---|
| split | `split(',')`, `split_whitespace()`, `lines()`, `split_once('=')`, `splitn(2, ':')`, `rsplit` |
| trim | `trim()`, `trim_start()`, `trim_end_matches('/')`, `strip_prefix("0x")`, `strip_suffix` |
| search | `contains("ab")`, `starts_with`, `ends_with`, `find`, `rfind`, `matches("a").count()` |
| transform | `replace("a", "b")`, `to_uppercase()`, `to_lowercase()`, `repeat(3)` |
| convert | `"42".parse::<i32>()`, `n.to_string()`, `s.chars().rev().collect::<String>()` |
| build | `String::with_capacity`, `push`, `push_str`, `write!`, `[a, b].join(", ")`, `collect::<String>()` |

```rust
fn main() {
    let csv = "name, age, city\nAda, 36, London\nLinus,  54 ,Helsinki\n";
    for (n, line) in csv.lines().enumerate().skip(1) {
        let fields: Vec<&str> = line.split(',').map(|f| f.trim()).collect();
        let age: u32 = fields[1].parse().expect("age must be a number");
        println!("row {n}: {} is {age} and lives in {}", fields[0], fields[2]);
    }
    let path = "/usr/local/bin/";
    let parts: Vec<&str> = path.trim_matches('/').split('/').collect();
    println!("{parts:?} -> {}", parts.join(" > "));
    if let Some((key, value)) = "timeout=30s".split_once('=') {
        println!("{key} is {}", value.strip_suffix('s').unwrap_or(value));
    }
    let reversed: String = "stressed".chars().rev().collect();
    println!("{reversed} {}", "ab".repeat(3).replace("ba", "-"));
}
```

:::quiz single
Which of these allocates a new `String`?
- [ ] `s.trim()`
- [ ] `s.split(',').next()`
- [x] `s.replace("a", "b")`
- [ ] `s.strip_prefix("x")`
> Trimming, splitting and stripping only narrow the view; replacing changes the text, so it needs new storage.
:::

:::quiz multi
Which expressions evaluate to `Some(("k", "v=w"))`?
- [x] `"k=v=w".split_once('=')`
- [ ] `"k=v=w".rsplit_once('=')`
- [x] `"k=v=w".split_once("=")`
- [ ] `"k=v=w".split('=').next()`
> `rsplit_once` splits at the last `=`, giving `("k=v", "w")`; `split('=').next()` returns only `Some("k")`.
:::

:::exercise Run-length encoding
Write `fn rle(s: &str) -> String` that compresses runs of the same character: each run becomes the character followed by its length, with the length omitted when it's 1. `"aaabccdddd"` becomes `"a3bc2d4"`. It must work for any Unicode characters. Use `s.chars()` and keep the current char and its count.
```rust starter
fn rle(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = String::new();
    let mut i = 0;
    while i < bytes.len() {
        let mut j = i;
        while j < bytes.len() && bytes[j] == bytes[i] {
            j += 1;
        }
        out.push(bytes[i] as char);
        out.push_str(&(j - i).to_string());
        i = j;
    }
    out
}
```
```rust solution
fn rle(s: &str) -> String {
    let mut out = String::new();
    let mut chars = s.chars();
    let Some(mut current) = chars.next() else {
        return out;
    };
    let mut count = 1;
    for c in chars {
        if c == current {
            count += 1;
        } else {
            push_run(&mut out, current, count);
            current = c;
            count = 1;
        }
    }
    push_run(&mut out, current, count);
    out
}

fn push_run(out: &mut String, c: char, count: usize) {
    out.push(c);
    if count > 1 {
        out.push_str(&count.to_string());
    }
}
```
```rust tests
fn main() {
    check_eq!(rle("aaabccdddd"), "a3bc2d4");
    check_eq!(rle("abc"), "abc");
    check_eq!(rle(""), "");
    check_eq!(rle("ééé🦀🦀x"), "é3🦀2x");
    check_eq!(rle("zzzzzzzzzzzz"), "z12");
    cm::done();
}
```
- **L3–L6** Take the first character; for an empty string there's nothing to encode. `let … else` binds the pattern or runs the `else` block, which must leave the function.
- **L8–L16** Extend the current run, or flush it and start a new one when the character changes.
- **L17** The last run is flushed after the loop: forgetting this is the classic bug in run-length encoders.
- **L21–L26** A helper that writes one run, borrowing the output mutably. The starter worked on **bytes**: `'é'` is two bytes, and `bytes[i] as char` turned each byte into an unrelated Latin-1 character, scrambling the text. It also always wrote the count, even for runs of 1.
:::

## 7.5 Bytes and other string types

Not all text is UTF-8, and not all bytes are text. Rust keeps the types separate:

| Type | Holds | Use for |
|---|---|---|
| `&[u8]`, `Vec<u8>` | arbitrary bytes | file contents, network data, binary formats |
| `b"GET"` | a byte-string literal, type `&[u8; 3]` | protocols, magic numbers |
| `&str`, `String` | valid UTF-8 | text |
| `&OsStr`, `OsString` | whatever the OS uses for names | file names, environment variables |
| `&Path`, `PathBuf` | an `OsStr` with path methods | file system paths (Module 26) |
| `&CStr`, `CString` | NUL-terminated bytes | calling C code (Module 23) |

Converting bytes to text must check the UTF-8 encoding:

```rust
fn main() {
    let good = vec![0x52, 0x75, 0x73, 0x74];                 // "Rust"
    let bad = vec![0x52, 0xFF, 0x73, 0x74];                  // 0xFF is never valid UTF-8
    println!("{:?}", std::str::from_utf8(&good));            // Ok("Rust"), borrows
    println!("{:?}", std::str::from_utf8(&bad).is_err());    // the error says where it failed
    println!("{}", String::from_utf8_lossy(&bad));           // replaces bad bytes with U+FFFD �
    let owned: String = String::from_utf8(good).unwrap();   // takes the Vec, no copy
    println!("{owned} {:?}", "héllo".as_bytes());
    println!("{}", b"GET /index.html".starts_with(b"GET"));
}
```

:::quiz single
What does `String::from_utf8_lossy(&[0x61, 0xFF])` return?
- [ ] An error
- [x] `"a�"`, with the invalid byte replaced by U+FFFD
- [ ] `"a"`
- [ ] It panics
> Use `from_utf8` when invalid input should be an error, and `from_utf8_lossy` when you just need something printable.
:::

:::quiz multi
Which statements are true?
- [x] `String::from_utf8(v)` reuses the vector's buffer when the bytes are valid
- [x] `b"abc"` is a byte array, not a `&str`
- [ ] Every `&[u8]` can be used as a `&str`
- [x] File names on some operating systems aren't valid UTF-8, which is why `OsStr` exists
> Linux file names are arbitrary bytes (except `/` and NUL); Windows names are 16-bit units that may be unpaired surrogates.
:::

:::exercise Parse an HTTP header line
Network data arrives as bytes. Write `fn parse_header(line: &[u8]) -> Option<(&str, &str)>` that takes one header line such as `b"Content-Type: text/html\r\n"`, removes a trailing `\r\n` or `\n`, checks that the rest is valid UTF-8 (`std::str::from_utf8(…).ok()?`), splits at the first `:`, and returns the trimmed name and value as slices of the input. A line without `:`, or with an empty name, gives `None`.
```rust starter
fn parse_header(line: &[u8]) -> Option<(&str, &str)> {
    let text = std::str::from_utf8(line).ok()?;
    let (name, value) = text.split_once(':')?;
    Some((name, value))
}
```
```rust solution
fn parse_header(line: &[u8]) -> Option<(&str, &str)> {
    let line = line.strip_suffix(b"\n").unwrap_or(line);
    let line = line.strip_suffix(b"\r").unwrap_or(line);
    let text = std::str::from_utf8(line).ok()?;
    let (name, value) = text.split_once(':')?;
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    Some((name, value.trim()))
}
```
```rust tests
fn main() {
    check_eq!(parse_header(b"Content-Type: text/html\r\n"), Some(("Content-Type", "text/html")));
    check_eq!(parse_header(b"Host:example.com\n"), Some(("Host", "example.com")));
    check_eq!(parse_header(b"X-Time: 12:30:00"), Some(("X-Time", "12:30:00")));
    check_eq!(parse_header(b"no colon here\r\n"), None);
    check_eq!(parse_header(b": value"), None);
    check_eq!(parse_header(b"Bad: \xFF\xFE\r\n"), None);
    cm::done();
}
```
- **L2–L3** Strip the line ending at the **byte** level; slices of `u8` have the same `strip_suffix` as `str`. Removing `\n` and then `\r` handles both `\r\n` and a bare `\n`.
- **L4** Validate UTF-8; `?` turns a failed check into `None`. The result borrows the input bytes.
- **L5** Split at the first colon, so values like times can contain colons.
- **L6–L9** Trim and validate the name. The starter didn't strip the line ending or trim, so it returned `" text/html\r\n"` as the value.
:::

## 7.6 Searching text: a small grep

A program that prints the matching lines of a text is a favourite exercise in Rust books, because it needs nothing but slices: no line is ever copied.

```rust
fn search<'a>(pattern: &str, text: &'a str) -> Vec<(usize, &'a str)> {
    let mut hits = Vec::new();
    for (i, line) in text.lines().enumerate() {
        if line.contains(pattern) {
            hits.push((i + 1, line));
        }
    }
    hits
}

fn main() {
    let poem = "Safe\nfast\nproductive.\nPick three.";
    for (n, line) in search("t", poem) {
        println!("{n}: {line}");
    }
}
```

(The `'a` says that the results point into `text`, not into `pattern`. Module 11 explains it.)

**What counts as a pattern?** The searching methods of `str` take more than strings:

| Pattern | Example | Finds |
|---|---|---|
| `&str` | `s.find("ab")` | the text |
| `char` | `s.split(',')` | one character |
| array or slice of `char` | `s.split([',', ';'])` | any of them |
| closure | `s.trim_matches(\|c: char\| c.is_ascii_punctuation())` | characters for which it returns true |

**Where does `find` point?** It returns a **byte** position, always on a character boundary, so you may slice with it directly. A position from `chars().enumerate()` counts characters and may *not* be used for slicing. Use `char_indices` when you need both.

```rust
fn main() {
    let s = "naïve café";
    let at = s.find("café").unwrap();
    println!("byte {at}, {:?}", &s[at..]);
    println!("character {}", s[..at].chars().count());
    println!("{:?}", s.char_indices().filter(|(_, c)| !c.is_ascii()).collect::<Vec<_>>());
}
```

**Two strings can look the same and differ.** `é` can be stored as one code point, or as `e` followed by a combining accent. Rust compares bytes, so these are unequal. If your users type text on different systems, normalise it first (the `unicode-normalization` crate).

:::quiz single
`"naïve".find('v')` returns which value?
- [ ] `Some(3)`
- [x] `Some(4)`
- [ ] `None`, because the text isn't ASCII
- [ ] It panics
> `ï` takes two bytes, so `v` starts at byte 4 although it's the fourth character.
:::

:::exercise Search with context
Write `fn first_match<'a>(text: &'a str, word: &str, around: usize) -> Option<&'a str>`. Find the first place where `word` occurs and return it with up to `around` **characters** (not bytes) on each side. It must never panic, whatever the language of the text.
:::hint Hint
For the left edge, take the `around`-th character back from the match: `text[..start].char_indices().rev().nth(around - 1)`. Mind `around == 0`.
:::
```rust starter
fn first_match<'a>(text: &'a str, word: &str, around: usize) -> Option<&'a str> {
    let start = text.find(word)?;
    let end = start + word.len();
    text.get(start.saturating_sub(around)..(end + around).min(text.len()))
}
```
```rust solution
fn first_match<'a>(text: &'a str, word: &str, around: usize) -> Option<&'a str> {
    let start = text.find(word)?;
    let end = start + word.len();
    if around == 0 {
        return Some(&text[start..end]);
    }
    let left = text[..start].char_indices().rev().nth(around - 1).map_or(0, |(i, _)| i);
    let right = text[end..].char_indices().nth(around).map_or(text.len(), |(i, _)| end + i);
    Some(&text[left..right])
}
```
```rust tests
fn main() {
    check_eq!(first_match("one two three", "two", 2), Some("e two t"));
    check_eq!(first_match("one two three", "two", 0), Some("two"));
    check_eq!(first_match("éé two éé", "two", 2), Some("é two é"));
    check_eq!(first_match("two", "two", 50), Some("two"));
    check_eq!(first_match("日本語テキスト", "語", 1), Some("本語テ"));
    check_eq!(first_match("abc", "x", 1), None);
    cm::done();
}
```
- **L2–L3** `find` and the word's length give byte positions that are certain to be boundaries.
- **L4–L6** With no context there's nothing to walk.
- **L7** Walk backwards over whole characters. If there are fewer than `around`, start at 0.
- **L8** Walk forwards: the character *after* the last wanted one starts where the window ends. The starter counted bytes, so it cut `é` in half and got `None`.
:::

## This module on one page

- A slice is a pointer and a length. It borrows, and owns nothing.
- Write parameters as `&[T]` and `&str`: they accept nearly everything.
- `String` is a growable, owned buffer. `&str` is a view.
- Text is UTF-8: `len()` counts bytes, `chars().count()` counts characters.
- Slicing in the middle of a character panics; `get(a..b)` returns `None` instead.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `s[0]` | `s.chars().next()` or `s.as_bytes()[0]` |
| `s = s + &t` in a loop | `s.push_str(&t)`, or collect at the end |
| Cutting at a fixed byte position | `s.floor_char_boundary(n)` or `char_indices` |

## Module project: a zero-copy text analyser

**Goal.** Analyse a passage of text — counts of bytes, characters, words, lines and sentences; the most frequent words; the longest words; and every line containing a search term — **without copying the text**: words are `&str` slices into the original, and only the case-folded keys used for counting are allocated. Every function takes `&str` and returns borrowed results whose lifetimes are tied to the input.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::HashMap;

const TEXT: &str = "The crab walked along the shore. The tide was low, and the crab was happy!
Did the gull see the crab? The gull saw everything: the shore, the tide, the crab.
Crabs are not fish; a crab walks sideways.";

fn words(text: &str) -> Vec<&str> {
    text.split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|w| !w.is_empty())
        .collect()
}

fn sentence_count(text: &str) -> usize {
    text.split(['.', '!', '?']).filter(|s| !s.trim().is_empty()).count()
}

fn frequencies<'a>(ws: &[&'a str]) -> Vec<(String, usize)> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for w in ws {
        *counts.entry(w.to_lowercase()).or_insert(0) += 1;
    }
    let mut list: Vec<(String, usize)> = counts.into_iter().collect();
    list.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    list
}

fn longest<'a>(ws: &[&'a str], n: usize) -> Vec<&'a str> {
    let mut sorted: Vec<&'a str> = ws.to_vec();
    sorted.sort_by(|a, b| b.chars().count().cmp(&a.chars().count()).then(a.cmp(b)));
    sorted.dedup();
    sorted.truncate(n);
    sorted
}

fn lines_containing<'a>(text: &'a str, needle: &str) -> Vec<(usize, &'a str)> {
    let needle = needle.to_lowercase();
    text.lines()
        .enumerate()
        .filter(|(_, line)| line.to_lowercase().contains(&needle))
        .map(|(i, line)| (i + 1, line.trim()))
        .collect()
}

fn main() {
    let ws = words(TEXT);
    println!("bytes: {}  chars: {}  words: {}  lines: {}  sentences: {}",
             TEXT.len(), TEXT.chars().count(), ws.len(), TEXT.lines().count(), sentence_count(TEXT));

    println!("\nmost frequent:");
    for (word, n) in frequencies(&ws).iter().take(5) {
        println!("  {word:<8} {}", "#".repeat(*n));
    }

    println!("\nlongest: {:?}", longest(&ws, 4));

    println!("\nlines mentioning 'gull':");
    for (n, line) in lines_containing(TEXT, "GULL") {
        println!("  {n}: {line}");
    }

    let first = ws[0];
    let offset = first.as_ptr() as usize - TEXT.as_ptr() as usize;
    println!("\nthe first word {first:?} is a view into TEXT at byte offset {offset}, not a copy");
}
```
- **L1** `HashMap` counts the words; Module 12 covers it properly.
- **L3–L5** A string literal spanning three lines; it lives in the program's read-only data for the whole run.
- **L7–L11** `split` with a closure splits at every character that isn't a letter, digit or apostrophe; empty pieces (between `. ` and the next word) are filtered out. The result is a `Vec<&str>` of slices into `text`: no word is copied. The output type borrows from the input — the elision rule from §6.4.
- **L13–L15** `split` also accepts an array of chars. Sentences are the non-blank pieces between `.`, `!` and `?`.
- **L17–L25** Counting needs a case-insensitive key ("The" and "the" are one word), so this is where allocation happens: `to_lowercase()` creates a `String` per word. `entry(…).or_insert(0)` gets the counter, creating it if needed. The list is sorted by count (descending) and then alphabetically, so the output is deterministic.
- **L27–L33** `ws.to_vec()` copies the **slices** (16 bytes each), not the text. Sorting by character count, then alphabetically, and `dedup` removes adjacent duplicates. The explicit `'a` says the returned words borrow from the same text as the input words (Module 11 explains annotations).
- **L35–L42** Search line by line, case-insensitively; `enumerate` provides line numbers, `trim` returns a narrowed slice.
- **L45–L47** The headline numbers. `len()` counts bytes and `chars().count()` counts characters; they're equal here only because the text is plain ASCII.
- **L49–L52** The five most frequent words, with a bar of `#`s for each.
- **L56–L59** Every line mentioning the search term, with its number.
- **L61–L63** The proof of zero copying: the address of the first word is inside `TEXT`'s own bytes, at offset 0.

Output:

```text
bytes: 200  chars: 200  words: 39  lines: 3  sentences: 5

most frequent:
  the      ##########
  crab     #####
  gull     ##
  shore    ##
  tide     ##

longest: ["everything", "sideways", "walked", "Crabs"]

lines mentioning 'gull':
  2: Did the gull see the crab? The gull saw everything: the shore, the tide, the crab.

the first word "The" is a view into TEXT at byte offset 0, not a copy
```
:::

## Five books, one chapter

:::merge
all: Take slices, return owned strings, and never assume that one character is one byte.
trpl | finds the first word of a sentence, and lets the borrow checker catch the bug in the naive version.
progrust | has the fullest treatment: Unicode, every search method, formatting, regular expressions and normalisation.
inaction | grows a small `grep` step by step, up to regular expressions and files.
differ: *The Rust Book* splits the subject over two chapters (slices, then `String` as a collection). *Programming Rust* gives text a chapter of its own, close to a reference: read the first, look things up in the second.
:::

**Further reading on this topic**

:::books
cmdline | Chapters 5 to 9 | `wc`, `uniq`, `find`, `cut` and `grep`, each as a tested program
rbe | Strings (in Std library types) | Literals, escapes and byte strings
:::
