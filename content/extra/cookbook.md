Short answers to questions that come up every day. Every program is complete: press ▶ Run, change it, take it with you. Type a word into the filter, for example *sort* or *file*.


## Text

### Join texts together



```rust
fn main() {
    let first = "Ada";
    let last = "Lovelace";
    let full = format!("{first} {last}");
    let mut s = String::new();
    s.push_str(first);
    s.push('-');                                  // one character: single quotes
    s += last;
    println!("{full} | {s}");
}
```

### Split a text, and put it together again



```rust
fn main() {
    let line = "red, green,blue";
    let parts: Vec<&str> = line.split(',').map(|p| p.trim()).collect();
    println!("{parts:?}");
    println!("{}", parts.join(" + "));
    println!("{:?}", "a  b\tc".split_whitespace().collect::<Vec<_>>());
    println!("{:?}", "key=value=x".split_once('='));       // only at the first one
}
```

### Turn text into a number, and back



```rust
fn main() {
    let n: i32 = " 42 ".trim().parse().unwrap_or(-1);
    let x: f64 = "2.5".parse().unwrap_or(f64::NAN);
    println!("{} {}", n + 1, x * 2.0);
    println!("{}", 255.to_string() + "!");
    println!("{:?} {:x} {:b}", i64::from_str_radix("ff", 16), 255, 5);   // hexadecimal, binary
}
```

### Search and replace



```rust
fn main() {
    let s = "the cat sat on the mat";
    println!("{} {}", s.contains("cat"), s.starts_with("the"));
    println!("{:?}", s.find("sat"));                       // position in bytes, or None
    println!("{}", s.replace("the", "a"));
    println!("{}", s.matches("at").count());
}
```

### Get single characters

Letters aren't bytes. `chars()` handles all the languages of the world.

```rust
fn main() {
    let s = "héllo";
    println!("{:?} {:?}", s.chars().next(), s.chars().nth(1));
    println!("{}", s.chars().rev().collect::<String>());
    println!("{} characters, {} bytes", s.chars().count(), s.len());
    let capital: String = s.chars().take(1).flat_map(char::to_uppercase).chain(s.chars().skip(1)).collect();
    println!("{capital}");
}
```

### Format numbers nicely



```rust
fn main() {
    let x = 1234.56789;
    println!("[{x:.2}] [{x:10.1}] [{x:<10.1}] [{x:^10.1}] [{:+}]", 5);
    println!("[{:05}] [{:>6}] [{:-<6}]", 42, "ab", "ab");
    println!("{:.1} %", 0.256 * 100.0);
    let digits = 1234567.to_string();
    let grouped: Vec<String> = digits.as_bytes().rchunks(3).rev().map(|c| String::from_utf8_lossy(c).into_owned()).collect();
    println!("{}", grouped.join(" "));
}
```

### Go through a text line by line



```rust
fn main() {
    let text = "name: Ada\nage: 36\n\n# comment\ncity: London";
    for (nr, line) in text.lines().enumerate() {
        if line.is_empty() || line.starts_with('#') { continue; }
        if let Some((key, value)) = line.split_once(": ") {
            println!("line {}: {key} -> {value}", nr + 1);
        }
    }
}
```

### Compare texts without caring for capitals



```rust
fn main() {
    let (a, b) = ("Rust", "RUST");
    println!("{}", a.eq_ignore_ascii_case(b));
    println!("{}", a.to_lowercase() == b.to_lowercase());  // for all alphabets
}
```

## Lists

### Make a list



```rust
fn main() {
    let a = vec![1, 2, 3];
    let zeros = vec![0; 5];
    let squares: Vec<i32> = (1..=5).map(|x| x * x).collect();
    let mut b = Vec::with_capacity(100);                  // room for 100, no copying while it grows
    b.push("x");
    println!("{a:?} {zeros:?} {squares:?} {b:?}");
}
```

### Add, insert, remove



```rust
fn main() {
    let mut v = vec![10, 20, 30];
    v.push(40);
    v.insert(1, 15);                                      // slow for long lists: all others move
    let last = v.pop();                                   // Option: the list may be empty
    let second = v.remove(1);
    v.extend([1, 2]);
    println!("{v:?} {last:?} {second}");
    v.truncate(2);
    v.clear();
    println!("{}", v.is_empty());
}
```

### Sort



```rust
fn main() {
    let mut v = vec![3, 1, 2];
    v.sort();
    println!("{v:?}");
    v.sort_by(|a, b| b.cmp(a));                           // the other way round
    println!("{v:?}");
    let mut words = vec!["pear", "fig", "apple"];
    words.sort_by_key(|w| w.len());
    println!("{words:?}");
    let mut x: Vec<f64> = vec![2.5, -1.0, 9.0];
    x.sort_by(|a, b| a.total_cmp(b));                     // decimal numbers
    println!("{x:?}");
}
```

### Sort structs by two criteria



```rust
#[derive(Debug)]
struct Person { name: &'static str, age: u32 }

fn main() {
    let mut p = vec![Person { name: "Cid", age: 30 }, Person { name: "Ann", age: 30 }, Person { name: "Bob", age: 25 }];
    p.sort_by(|a, b| b.age.cmp(&a.age).then(a.name.cmp(b.name)));     // oldest first, then by name
    for x in &p { println!("{} {}", x.name, x.age); }
}
```

### Find something



```rust
fn main() {
    let v = [4, 8, 15, 16, 23, 42];
    println!("{} {}", v.contains(&15), v.iter().any(|x| x % 2 == 1));
    println!("{:?}", v.iter().find(|x| **x > 10));        // the first one that fits
    println!("{:?}", v.iter().position(|&x| x == 16));    // where
    println!("{:?}", v.binary_search(&23));               // fast, for sorted lists
}
```

### Sum, minimum, maximum, average



```rust
fn main() {
    let v = [3, 9, 2];
    let sum: i32 = v.iter().sum();
    println!("{sum} {:?} {:?}", v.iter().min(), v.iter().max());
    println!("{:.2}", sum as f64 / v.len() as f64);
    let x = [2.5, 7.0, 1.5];
    println!("{}", x.iter().copied().fold(f64::NEG_INFINITY, f64::max));   // decimal numbers
}
```

### Filter and change



```rust
fn main() {
    let v = [1, 2, 3, 4, 5, 6];
    let r: Vec<i32> = v.iter().filter(|x| *x % 2 == 0).map(|x| x * 10).collect();
    println!("{r:?}");
    let numbers: Vec<i32> = ["1", "x", "3"].iter().filter_map(|s| s.parse().ok()).collect();
    println!("{numbers:?}");                              // what isn't a number is left out
}
```

### Remove duplicates



```rust
use std::collections::HashSet;

fn main() {
    let v = vec![3, 1, 3, 2, 1];
    let mut sorted = v.clone();
    sorted.sort();
    sorted.dedup();
    println!("{sorted:?}");
    let mut seen = HashSet::new();                        // keeps the order
    let unique: Vec<i32> = v.into_iter().filter(|x| seen.insert(*x)).collect();
    println!("{unique:?}");
}
```

### Take parts of a list



```rust
fn main() {
    let v = [1, 2, 3, 4, 5, 6, 7];
    println!("{:?} {:?} {:?}", &v[..2], &v[2..5], &v[5..]);
    for c in v.chunks(3) { print!("{c:?} "); }
    println!();
    for w in v.windows(2) { print!("{} ", w[1] - w[0]); }     // neighbours
    println!();
    println!("{:?}", v.iter().rev().step_by(2).collect::<Vec<_>>());
}
```

### Go through two lists at the same time



```rust
fn main() {
    let names = ["Ann", "Bob"];
    let ages = [30, 25];
    for (n, a) in names.iter().zip(ages) { println!("{n} {a}"); }
    for (i, n) in names.iter().enumerate() { println!("{i}: {n}"); }
}
```

### A table (list of lists)



```rust
fn main() {
    let (rows, cols) = (3, 4);
    let mut t = vec![vec![0; cols]; rows];
    t[1][2] = 7;
    for row in &t {
        println!("{}", row.iter().map(|x| format!("{x:2}")).collect::<String>());
    }
}
```

## Dictionaries and sets

### Look things up by name



```rust
use std::collections::HashMap;

fn main() {
    let mut age = HashMap::from([("Ann", 30), ("Bob", 25)]);
    age.insert("Cid", 41);
    println!("{:?} {}", age.get("Bob"), age.get("Zoe").copied().unwrap_or(0));
    if let Some(a) = age.get_mut("Ann") { *a += 1; }
    age.remove("Bob");
    println!("{} {}", age["Ann"], age.contains_key("Bob"));
}
```

### Count how often things occur



```rust
use std::collections::HashMap;

fn main() {
    let mut count = HashMap::new();
    for c in "mississippi".chars() {
        *count.entry(c).or_insert(0) += 1;                // not there yet? then begin with 0
    }
    let mut v: Vec<_> = count.into_iter().collect();
    v.sort_by_key(|&(c, n)| (std::cmp::Reverse(n), c));
    println!("{v:?}");
}
```

### Make groups



```rust
use std::collections::BTreeMap;

fn main() {
    let mut groups: BTreeMap<usize, Vec<&str>> = BTreeMap::new();
    for w in ["fig", "pear", "kiwi", "plum", "nut"] {
        groups.entry(w.len()).or_default().push(w);
    }
    for (len, words) in &groups { println!("{len}: {words:?}"); }
}
```

### A dictionary that's always sorted



```rust
use std::collections::BTreeMap;

fn main() {
    let m = BTreeMap::from([(3, "c"), (1, "a"), (7, "g")]);
    println!("{m:?} {:?}", m.first_key_value());
    println!("{:?}", m.range(2..=7).collect::<Vec<_>>());
}
```

### What do two sets have in common?



```rust
use std::collections::BTreeSet;

fn main() {
    let a = BTreeSet::from([1, 2, 3, 4]);
    let b = BTreeSet::from([3, 4, 5]);
    println!("{:?} {:?} {:?}", &a & &b, &a | &b, &a - &b);
}
```

### Always take the most important one (priority queue)



```rust
use std::{cmp::Reverse, collections::BinaryHeap};

fn main() {
    let mut jobs = BinaryHeap::from([(2, "wash"), (9, "fire!"), (5, "cook")]);
    while let Some((p, what)) = jobs.pop() { println!("{p} {what}"); }
    let mut small = BinaryHeap::from([Reverse(5), Reverse(1)]);       // smallest first
    println!("{:?}", small.pop());
}
```

## Files and the system

### Read and write a whole file



```rust
use std::fs;

fn main() -> std::io::Result<()> {
    let path = std::env::temp_dir().join("cookbook.txt");
    fs::write(&path, "first line\nsecond line\n")?;
    let text = fs::read_to_string(&path)?;
    println!("{} lines", text.lines().count());
    fs::remove_file(&path)
}
```

### Read a large file line by line



```rust
use std::{fs::File, io::{BufRead, BufReader, BufWriter, Write}};

fn main() -> std::io::Result<()> {
    let path = std::env::temp_dir().join("cookbook_big.txt");
    {
        let mut out = BufWriter::new(File::create(&path)?);
        for i in 0..1000 { writeln!(out, "{i}")?; }
    }                                                     // written and closed here
    let mut sum = 0;
    for line in BufReader::new(File::open(&path)?).lines() {
        sum += line?.parse::<i32>().unwrap_or(0);
    }
    println!("{sum}");
    std::fs::remove_file(&path)
}
```

### Add something at the end of a file



```rust
use std::{fs::{self, OpenOptions}, io::Write};

fn main() -> std::io::Result<()> {
    let path = std::env::temp_dir().join("cookbook_log.txt");
    for what in ["started", "finished"] {
        let mut f = OpenOptions::new().create(true).append(true).open(&path)?;
        writeln!(f, "{what}")?;
    }
    print!("{}", fs::read_to_string(&path)?);
    fs::remove_file(&path)
}
```

### List the files of a folder



```rust
use std::fs;

fn main() -> std::io::Result<()> {
    let dir = std::env::temp_dir().join("cookbook_dir");
    fs::create_dir_all(dir.join("sub"))?;
    fs::write(dir.join("a.txt"), "hi")?;
    let mut names: Vec<_> = fs::read_dir(&dir)?.filter_map(|e| e.ok()).map(|e| e.path()).collect();
    names.sort();
    for p in &names {
        println!("{:?} {} {:?}", p.file_name(), p.is_dir(), p.extension());
    }
    fs::remove_dir_all(&dir)
}
```

### Read from the keyboard

The Playground has no keyboard input, so this only shows how it goes on your computer.

```rust noexec
use std::io::{self, Write};

fn main() -> io::Result<()> {
    print!("Your name? ");
    io::stdout().flush()?;                                // show the question at once
    let mut name = String::new();
    io::stdin().read_line(&mut name)?;
    println!("Hello, {}!", name.trim());
    Ok(())
}
```

### Read the arguments of the command line



```rust
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();       // 0 is the program itself
    match args.as_slice() {
        [] => println!("usage: prog FILE [COUNT]"),
        [file] => println!("{file}, once"),
        [file, count, ..] => println!("{file}, {count} times"),
    }
}
```

### Start another program



```rust
use std::process::Command;

fn main() -> std::io::Result<()> {
    let out = Command::new("echo").args(["hello", "from outside"]).output()?;
    println!("{} {}", out.status.success(), String::from_utf8_lossy(&out.stdout).trim());
    Ok(())
}
```

### Environment variables



```rust
fn main() {
    let level = std::env::var("LOG_LEVEL").unwrap_or_else(|_| "info".to_string());
    println!("{level}");
}
```

## Time and chance

### Measure how long something takes

Always with `--release`; otherwise you measure the slow test version.

```rust
use std::time::Instant;

fn main() {
    let start = Instant::now();
    let s: u64 = (0..1_000_000u64).map(|x| x ^ (x >> 3)).sum();
    println!("{s} in {:?}", start.elapsed());
}
```

### Wait for a moment



```rust
use std::{thread, time::Duration};

fn main() {
    for n in (1..=3).rev() {
        println!("{n}");
        thread::sleep(Duration::from_millis(100));
    }
    println!("go");
}
```

### Random numbers

Rust's standard library has none; everybody uses `rand` (`cargo add rand`).

```rust crates
use rand::{Rng, seq::{IndexedRandom, SliceRandom}};

fn main() {
    let mut rng = rand::rng();
    let dice = rng.random_range(1..=6);
    let x: f64 = rng.random();
    let mut cards: Vec<i32> = (1..=10).collect();
    cards.shuffle(&mut rng);
    println!("{} {} {}", (1..=6).contains(&dice), x < 1.0, cards.len());
    println!("{:?}", ["red", "blue"].choose(&mut rng).is_some());
}
```

### Random numbers without a library

Good enough for games and tests, never for passwords.

```rust
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {                           // xorshift
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn range(&mut self, n: u64) -> u64 { self.next() % n }
}

fn main() {
    let mut r = Rng(0x2545F4914F6CDD1D);
    println!("{:?}", (0..8).map(|_| r.range(6) + 1).collect::<Vec<_>>());
}
```

## Errors

### Return different kinds of errors from one function



```rust
use std::{error::Error, fs};

fn total(path: &str) -> Result<i32, Box<dyn Error>> {
    let text = fs::read_to_string(path)?;                 // an io::Error
    let mut sum = 0;
    for l in text.lines() { sum += l.trim().parse::<i32>()?; }      // a ParseIntError
    if sum < 0 { return Err("the sum is negative".into()); }        // a text
    Ok(sum)
}

fn main() {
    match total("/no/such/file") {
        Ok(s) => println!("{s}"),
        Err(e) => println!("that didn't work: {e}"),
    }
}
```

### Make my own error type



```rust
use std::fmt;

#[derive(Debug, PartialEq)]
enum PayError { NoMoney { missing: u32 }, Blocked }

impl fmt::Display for PayError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            PayError::NoMoney { missing } => write!(f, "{missing} too little"),
            PayError::Blocked => write!(f, "the card is blocked"),
        }
    }
}
impl std::error::Error for PayError {}

fn pay(balance: u32, price: u32, blocked: bool) -> Result<u32, PayError> {
    if blocked { return Err(PayError::Blocked); }
    balance.checked_sub(price).ok_or(PayError::NoMoney { missing: price - balance.min(price) })
}

fn main() {
    println!("{:?}", pay(10, 4, false));
    for r in [pay(10, 15, false), pay(10, 1, true)] {
        if let Err(e) = r { println!("{e}"); }
    }
}
```

### Errors with context, in two lines

For programs (not libraries): `anyhow` (`cargo add anyhow`).

```rust crates
use anyhow::{Context, Result, bail};

fn port(text: &str) -> Result<u16> {
    let p: u16 = text.parse().with_context(|| format!("'{text}' isn't a port"))?;
    if p < 1024 { bail!("port {p} is reserved"); }
    Ok(p)
}

fn main() {
    println!("{:?}", port("8080").ok());
    for t in ["abc", "80"] { println!("{:#}", port(t).unwrap_err()); }
}
```

### Collect many results: all or nothing



```rust
fn main() {
    let good: Result<Vec<i32>, _> = "1 2 3".split(' ').map(str::parse).collect();
    let bad: Result<Vec<i32>, std::num::ParseIntError> = "1 x 3".split(' ').map(str::parse).collect();
    println!("{good:?} {}", bad.is_err());
    let (ok, wrong): (Vec<_>, Vec<_>) = "1 x 3".split(' ').map(str::parse::<i32>).partition(|r| r.is_ok());
    println!("{} good, {} bad", ok.len(), wrong.len());
}
```

## Structs, enums, traits

### Print my own type



```rust
use std::fmt;

#[derive(Debug, Clone, Copy)]
struct Time { h: u8, m: u8 }

impl fmt::Display for Time {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{:02}:{:02}", self.h, self.m)
    }
}

fn main() {
    let t = Time { h: 9, m: 5 };
    println!("{t} {t:?}");
    println!("{t:#?}");                                   // spread over several lines
}
```

### Calculate with my own type: +, -, *



```rust
use std::ops::{Add, Mul};

#[derive(Debug, Clone, Copy, PartialEq)]
struct Vec2 { x: f64, y: f64 }

impl Add for Vec2 {
    type Output = Vec2;
    fn add(self, o: Vec2) -> Vec2 { Vec2 { x: self.x + o.x, y: self.y + o.y } }
}
impl Mul<f64> for Vec2 {
    type Output = Vec2;
    fn mul(self, k: f64) -> Vec2 { Vec2 { x: self.x * k, y: self.y * k } }
}

fn main() {
    let (a, b) = (Vec2 { x: 1.0, y: 2.0 }, Vec2 { x: 0.5, y: 0.0 });
    println!("{:?}", a + b * 2.0);
}
```

### Turn a text into my own type (parse)



```rust
use std::str::FromStr;

#[derive(Debug, PartialEq)]
struct Rgb(u8, u8, u8);

impl FromStr for Rgb {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, String> {
        let h = s.strip_prefix('#').filter(|h| h.len() == 6 && h.is_ascii()).ok_or("expected #rrggbb")?;
        let part = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).map_err(|e| e.to_string());
        Ok(Rgb(part(0)?, part(2)?, part(4)?))
    }
}

fn main() {
    println!("{:?}", "#ff8000".parse::<Rgb>());
    println!("{:?} {:?}", "ff".parse::<Rgb>(), "#gg0000".parse::<Rgb>());
}
```

### Convert one type into another (From, into)



```rust
struct Celsius(f64);
struct Fahrenheit(f64);

impl From<Celsius> for Fahrenheit {
    fn from(c: Celsius) -> Self { Fahrenheit(c.0 * 1.8 + 32.0) }
}

fn main() {
    let f: Fahrenheit = Celsius(100.0).into();
    println!("{}", f.0);
    let wide: i64 = 5i32.into();
    println!("{wide} {:?} {:?}", u8::try_from(300), u8::try_from(30));     // may fail
}
```

### Default values, and only change some of them



```rust
#[derive(Debug, Clone)]
struct Config { port: u16, name: String, verbose: bool }

impl Default for Config {
    fn default() -> Self { Config { port: 8080, name: "app".into(), verbose: false } }
}

fn main() {
    let c = Config { verbose: true, ..Default::default() };
    println!("{c:?} {} {} {}", c.port, c.name, c.verbose);
}
```

### Different types in one list

If you know all the types beforehand: an `enum`. Otherwise `Box<dyn Trait>`.

```rust
trait Shape { fn area(&self) -> f64; }
struct Circle(f64);
struct Rect(f64, f64);
impl Shape for Circle { fn area(&self) -> f64 { 3.14 * self.0 * self.0 } }
impl Shape for Rect { fn area(&self) -> f64 { self.0 * self.1 } }

fn main() {
    let list: Vec<Box<dyn Shape>> = vec![Box::new(Circle(1.0)), Box::new(Rect(2.0, 3.0))];
    println!("{:.2}", list.iter().map(|s| s.area()).sum::<f64>());
}
```

### Go through all variants of an enum



```rust
#[derive(Debug, Clone, Copy, PartialEq)]
enum Day { Mon, Tue, Wed }

impl Day {
    const ALL: [Day; 3] = [Day::Mon, Day::Tue, Day::Wed];
    fn next(self) -> Day { Self::ALL[(self as usize + 1) % Self::ALL.len()] }
}

fn main() {
    for d in Day::ALL { println!("{d:?} -> {:?}", d.next()); }
}
```

### Build something step by step (builder)



```rust
#[derive(Debug, Default)]
struct Mail { to: String, subject: String, urgent: bool }

impl Mail {
    fn to(who: &str) -> Self { Mail { to: who.into(), ..Default::default() } }
    fn subject(mut self, s: &str) -> Self { self.subject = s.into(); self }
    fn urgent(mut self) -> Self { self.urgent = true; self }
}

fn main() {
    let m = Mail::to("ann@example.org").subject("Lunch?").urgent();
    println!("{} | {} | {}", m.to, m.subject, m.urgent);
}
```

## Functions and closures

### Give a function to a function



```rust
fn twice(f: impl Fn(i32) -> i32, x: i32) -> i32 { f(f(x)) }

fn square(x: i32) -> i32 { x * x }

fn main() {
    let add = 10;
    println!("{} {}", twice(square, 3), twice(|x| x + add, 1));
}
```

### Return a function



```rust
fn multiplier(k: i32) -> impl Fn(i32) -> i32 { move |x| x * k }

fn main() {
    let triple = multiplier(3);
    println!("{}", triple(14));
    let table: Vec<(&str, Box<dyn Fn(f64, f64) -> f64>)> = vec![("+", Box::new(|a, b| a + b)), ("*", Box::new(|a, b| a * b))];
    for (name, f) in &table { println!("6 {name} 7 = {}", f(6.0, 7.0)); }
}
```

### Return several values



```rust
fn min_max(v: &[i32]) -> Option<(i32, i32)> {
    Some((*v.iter().min()?, *v.iter().max()?))
}

fn main() {
    if let Some((lo, hi)) = min_max(&[4, 1, 9]) { println!("{lo} to {hi}"); }
}
```

### Remember results of an expensive function



```rust
use std::collections::HashMap;

fn paths(r: u64, c: u64, memo: &mut HashMap<(u64, u64), u64>) -> u64 {
    if r == 0 || c == 0 { return 1; }
    if let Some(&x) = memo.get(&(r, c)) { return x; }
    let x = paths(r - 1, c, memo) + paths(r, c - 1, memo);
    memo.insert((r, c), x);
    x
}

fn main() { println!("{}", paths(16, 16, &mut HashMap::new())); }
```

### Make my own iterator



```rust
struct Countdown(u32);

impl Iterator for Countdown {
    type Item = u32;
    fn next(&mut self) -> Option<u32> {
        self.0 = self.0.checked_sub(1)?;                  // None ends it
        Some(self.0)
    }
}

fn main() {
    println!("{:?}", Countdown(5).collect::<Vec<_>>());
    let powers: Vec<u32> = std::iter::successors(Some(1u32), |x| x.checked_mul(10)).collect();
    println!("{powers:?}");
}
```

## Several things at the same time

### Do work in several threads



```rust
use std::thread;

fn main() {
    let v: Vec<u64> = (1..=1000).collect();
    let total: u64 = thread::scope(|s| {
        let handles: Vec<_> = v.chunks(250).map(|part| s.spawn(move || part.iter().sum::<u64>())).collect();
        handles.into_iter().map(|h| h.join().unwrap()).sum()
    });
    println!("{total}");
}
```

### The same with one word more (rayon)

`cargo add rayon`, and `iter()` becomes `par_iter()`.

```rust crates
use rayon::prelude::*;

fn main() {
    let v: Vec<u64> = (1..=100_000).collect();
    let s: u64 = v.par_iter().map(|x| x * x % 7).sum();
    println!("{s}");
}
```

### Send messages between threads



```rust
use std::{sync::mpsc, thread};

fn main() {
    let (tx, rx) = mpsc::channel();
    for id in 0..3 {
        let tx = tx.clone();
        thread::spawn(move || tx.send(id * 10).unwrap());
    }
    drop(tx);                                             // otherwise rx would wait for ever
    let mut got: Vec<i32> = rx.iter().collect();
    got.sort();
    println!("{got:?}");
}
```

### Change the same value from several threads



```rust
use std::{sync::{Arc, Mutex}, thread};

fn main() {
    let n = Arc::new(Mutex::new(0));
    let hs: Vec<_> = (0..4).map(|_| {
        let n = Arc::clone(&n);
        thread::spawn(move || for _ in 0..100 { *n.lock().unwrap() += 1; })
    }).collect();
    for h in hs { h.join().unwrap(); }
    println!("{}", *n.lock().unwrap());
}
```

### Wait for several things with async



```rust crates
use tokio::time::{Duration, sleep};

async fn fetch(name: &str, ms: u64) -> String {
    sleep(Duration::from_millis(ms)).await;               // here one would ask a web server
    format!("{name} is here")
}

#[tokio::main]
async fn main() {
    let start = std::time::Instant::now();
    let (a, b) = tokio::join!(fetch("first", 80), fetch("second", 80));
    println!("{a}, {b}, together: {}", start.elapsed() < Duration::from_millis(150));
}
```

## Data formats

### Read and write JSON

`cargo add serde --features derive` and `cargo add serde_json`.

```rust crates
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug)]
struct Person {
    name: String,
    age: u32,
    #[serde(default)]
    tags: Vec<String>,
}

fn main() -> serde_json::Result<()> {
    let p: Person = serde_json::from_str(r#"{"name": "Ada", "age": 36}"#)?;
    println!("{} {} {}", p.name, p.age, p.tags.len());
    println!("{}", serde_json::to_string_pretty(&p)?);
    let v: serde_json::Value = serde_json::from_str(r#"{"a": [1, {"b": true}]}"#)?;   // unknown shape
    println!("{}", v["a"][1]["b"]);
    Ok(())
}
```

### Read simple CSV

For files with quotation marks and commas inside fields, take the library `csv`.

```rust
fn main() {
    let data = "name,age\nAnn,30\nBob,25\n";
    let mut lines = data.lines();
    let header: Vec<&str> = lines.next().unwrap_or("").split(',').collect();
    let ages: Vec<u32> = lines.filter_map(|l| l.split(',').nth(1)?.parse().ok()).collect();
    println!("{header:?} {ages:?}");
}
```

### Search with patterns (regex)



```rust crates
use regex::Regex;

fn main() {
    let re = Regex::new(r"(\d{4})-(\d{2})-(\d{2})").unwrap();
    let text = "from 2026-01-15 to 2026-12-24";
    for c in re.captures_iter(text) { println!("{} / {} / {}", &c[3], &c[2], &c[1]); }
    println!("{}", re.replace_all(text, "<date>"));
}
```

## Testing and quality

### Write a test

Put it into the same file. `cargo test` runs all of them.

```rust
fn add(a: i32, b: i32) -> i32 { a + b }

fn main() { println!("{}", add(2, 2)); }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_numbers() { assert_eq!(add(2, 2), 4); }

    #[test]
    #[should_panic]
    fn too_large() { add(i32::MAX, 1); }
}
```

### See what a value is while searching for a mistake

`dbg!` prints file, line, expression and value, and gives the value back.

```rust
fn main() {
    let x = 3;
    let y = dbg!(x * 2) + 1;
    dbg!(&y);
}
```

### Which type does this have?



```rust
fn type_of<T>(_: &T) -> &'static str { std::any::type_name::<T>() }

fn main() {
    let v = [1, 2].iter().map(|x| x * 2).collect::<Vec<i32>>();
    println!("{} {}", type_of(&v), type_of(&2.5));
}
```
