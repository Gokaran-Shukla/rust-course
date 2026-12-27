Small tasks, five to fifteen minutes each. Read, change the code, press **▶ Run tests**. Every solution is explained line by line. ★ is for the first weeks, ★★ needs a bit of thought, ★★★ is a small riddle. You needn't do them in order: take the topic that you've just learned.


## Numbers and decisions

:::exercise 1. Celsius to Fahrenheit ★
Fahrenheit = Celsius × 1.8 + 32.
```rust starter
fn fahrenheit(c: f64) -> f64 {
    c
}
```
```rust solution
fn fahrenheit(c: f64) -> f64 {
    c * 1.8 + 32.0
}
```
```rust tests
fn main() {
    check_approx!(fahrenheit(0.0), 32.0, 1e-9);
    check_approx!(fahrenheit(100.0), 212.0, 1e-9);
    check_approx!(fahrenheit(-40.0), -40.0, 1e-9);
    cm::done();
}
```
- **L2** `32.0`, not `32`: decimal numbers need the point.
:::

:::exercise 2. Hours, minutes, seconds ★
Turn seconds into `(hours, minutes, seconds)`.
```rust starter
fn split(s: u32) -> (u32, u32, u32) {
    (0, 0, s)
}
```
```rust solution
fn split(s: u32) -> (u32, u32, u32) {
    (s / 3600, s / 60 % 60, s % 60)
}
```
```rust tests
fn main() {
    check_eq!(split(59), (0, 0, 59));
    check_eq!(split(3661), (1, 1, 1));
    check_eq!(split(86399), (23, 59, 59));
    cm::done();
}
```
- **L2** Dividing whole numbers drops the rest, `%` keeps only the rest. `s / 60` are all the minutes; `% 60` removes those that already count as hours.
:::

:::exercise 3. The largest of three ★
Without a list: only `if`, or the method `max`.
```rust starter
fn largest(a: i32, b: i32, c: i32) -> i32 {
    a
}
```
```rust solution
fn largest(a: i32, b: i32, c: i32) -> i32 {
    a.max(b).max(c)
}
```
```rust tests
fn main() {
    check_eq!(largest(1, 2, 3), 3);
    check_eq!(largest(9, 2, 3), 9);
    check_eq!(largest(-5, -2, -3), -2);
    cm::done();
}
```
- **L2** `a.max(b)` is the larger of two, and its result is compared with `c`. With `if` it takes seven lines and does the same.
:::

:::exercise 4. Triangle or not? ★★
Three lengths form a triangle if each two together are longer than the third.
```rust starter
fn triangle(a: u32, b: u32, c: u32) -> bool {
    a + b > c
}
```
```rust solution
fn triangle(a: u32, b: u32, c: u32) -> bool {
    a + b > c && a + c > b && b + c > a
}
```
```rust tests
fn main() {
    check!(triangle(3, 4, 5));
    check!(!triangle(1, 2, 3));
    check!(!triangle(10, 2, 3));
    check!(!triangle(2, 10, 3));
    cm::done();
}
```
- **L2** All three conditions must hold: `&&`. The starter only tested one of them.
:::

:::exercise 5. Digit sum ★★
1234 → 1 + 2 + 3 + 4 = 10.
```rust starter
fn digit_sum(n: u64) -> u64 {
    n % 10
}
```
```rust solution
fn digit_sum(mut n: u64) -> u64 {
    let mut sum = 0;
    while n > 0 {
        sum += n % 10;
        n /= 10;
    }
    sum
}
```
```rust tests
fn main() {
    check_eq!(digit_sum(0), 0);
    check_eq!(digit_sum(1234), 10);
    check_eq!(digit_sum(999_999), 54);
    cm::done();
}
```
- **L1** `mut n`: our own copy of the number may be used up.
- **L4** The last digit.
- **L5** Cut it off. When nothing is left, we're done.
:::

:::exercise 6. Is it a prime? ★★
A prime number is larger than 1 and can only be divided by 1 and itself.
```rust starter
fn is_prime(n: u32) -> bool {
    n % 2 == 1
}
```
```rust solution
fn is_prime(n: u32) -> bool {
    if n < 2 { return false; }
    let mut d = 2;
    while d * d <= n {
        if n % d == 0 { return false; }
        d += 1;
    }
    true
}
```
```rust tests
fn main() {
    check_eq!((1..30).filter(|&n| is_prime(n)).collect::<Vec<u32>>(), vec![2, 3, 5, 7, 11, 13, 17, 19, 23, 29]);
    check!(!is_prime(0));
    check!(!is_prime(49));
    check!(is_prime(7919));
    cm::done();
}
```
- **L2** 0 and 1 are the exceptions.
- **L4** It's enough to go up to the square root: if `a * b == n`, one of the two is at most that large.
- **L5** Found a divisor: the answer is known, leave.
- **L8** Nobody could divide it.
:::

## Text

:::exercise 7. Initials ★
`"Ada King Lovelace"` → `"AKL"`.
```rust starter
fn initials(name: &str) -> String {
    name.to_string()
}
```
```rust solution
fn initials(name: &str) -> String {
    name.split_whitespace().filter_map(|w| w.chars().next()).collect()
}
```
```rust tests
fn main() {
    check_eq!(initials("Ada King Lovelace"), "AKL");
    check_eq!(initials("Plato"), "P");
    check_eq!(initials("  "), "");
    cm::done();
}
```
- **L2** Words → first character of each (`next` gives an `Option`, `filter_map` unpacks it) → `collect` glues characters into a `String`.
:::

:::exercise 8. Is it a palindrome? ★
The same from both sides, not caring for blanks and capitals: `"Never odd or even"`.
```rust starter
fn palindrome(s: &str) -> bool {
    s == s.chars().rev().collect::<String>()
}
```
```rust solution
fn palindrome(s: &str) -> bool {
    let c: Vec<char> = s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect();
    c.iter().eq(c.iter().rev())
}
```
```rust tests
fn main() {
    check!(palindrome("Never odd or even"));
    check!(palindrome("Otto"));
    check!(!palindrome("Rust"));
    check!(palindrome(""));
    cm::done();
}
```
- **L2** Keep letters and digits, all in small letters.
- **L3** `eq` compares two iterators item by item: forwards and backwards.
:::

:::exercise 9. Count the vowels ★
How many of the letters are a, e, i, o or u (large or small)?
```rust starter
fn vowels(s: &str) -> usize {
    s.len()
}
```
```rust solution
fn vowels(s: &str) -> usize {
    s.chars().filter(|c| "aeiouAEIOU".contains(*c)).count()
}
```
```rust tests
fn main() {
    check_eq!(vowels("Hello World"), 3);
    check_eq!(vowels("AEIOU"), 5);
    check_eq!(vowels("rhythm"), 0);
    cm::done();
}
```
- **L2** `filter` hands out `&char`; `*c` follows the reference. `contains` accepts a character too.
:::

:::exercise 10. Caesar's secret ★★
Shift each letter by `k` places in the alphabet, z goes on with a. Everything else stays.
```rust starter
fn caesar(s: &str, k: u8) -> String {
    s.to_string()
}
```
```rust solution
fn caesar(s: &str, k: u8) -> String {
    let shift = |c: char, a: u8| ((c as u8 - a + k) % 26 + a) as char;
    s.chars()
        .map(|c| match c {
            'a'..='z' => shift(c, b'a'),
            'A'..='Z' => shift(c, b'A'),
            _ => c,
        })
        .collect()
}
```
```rust tests
fn main() {
    check_eq!(caesar("Hello, World!", 3), "Khoor, Zruog!");
    check_eq!(caesar("xyz", 3), "abc");
    check_eq!(caesar(&caesar("Round trip", 7), 19), "Round trip");
    cm::done();
}
```
- **L2** Place in the alphabet (0–25), plus `k`, `% 26` brings it round, plus the start again.
- **L5–L7** `match` with ranges of characters.
:::

:::exercise 11. Shorten it ★★
Pack equal neighbours: `"aaabcc"` → `"3a1b2c"`.
```rust starter
fn pack(s: &str) -> String {
    s.to_string()
}
```
```rust solution
fn pack(s: &str) -> String {
    let mut out = String::new();
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        let mut n = 1;
        while it.next_if_eq(&c).is_some() {
            n += 1;
        }
        out += &format!("{n}{c}");
    }
    out
}
```
```rust tests
fn main() {
    check_eq!(pack("aaabcc"), "3a1b2c");
    check_eq!(pack("a"), "1a");
    check_eq!(pack(""), "");
    check_eq!(pack("zzzzzzzzzzzz"), "12z");
    cm::done();
}
```
- **L3** `peekable`: an iterator that can look one step ahead.
- **L6** Take the next one only if it's the same.
:::

:::exercise 12. Bracket check ★★★
Are all brackets `()[]{}` closed, in the right order?
```rust starter
fn balanced(s: &str) -> bool {
    s.matches('(').count() == s.matches(')').count()
}
```
```rust solution
fn balanced(s: &str) -> bool {
    let mut open = Vec::new();
    for c in s.chars() {
        match c {
            '(' => open.push(')'),
            '[' => open.push(']'),
            '{' => open.push('}'),
            ')' | ']' | '}' if open.pop() != Some(c) => return false,
            _ => {}
        }
    }
    open.is_empty()
}
```
```rust tests
fn main() {
    check!(balanced("f(a[1], {2})"));
    check!(!balanced("(]"));
    check!(!balanced(")("));
    check!(!balanced("(("));
    check!(balanced(""));
    cm::done();
}
```
- **L2** A pile of the closing brackets that we expect.
- **L5–L7** An opening one: put its partner on the pile.
- **L8** A closing one must be the one on top. `pop` on an empty pile gives `None`, which isn't equal either.
- **L12** Nothing may be left.
:::

## Lists and loops

:::exercise 13. Only the even ones ★

```rust starter
fn evens(v: &[i32]) -> Vec<i32> {
    v.to_vec()
}
```
```rust solution
fn evens(v: &[i32]) -> Vec<i32> {
    v.iter().copied().filter(|x| x % 2 == 0).collect()
}
```
```rust tests
fn main() {
    check_eq!(evens(&[1, 2, 3, 4]), vec![2, 4]);
    check_eq!(evens(&[-2, 0, 7]), vec![-2, 0]);
    check_eq!(evens(&[]), Vec::<i32>::new());
    cm::done();
}
```
- **L2** `copied` turns `&i32` into `i32`; then filter and collect.
:::

:::exercise 14. Second largest ★★
Of different values! `[5, 5, 3]` → 3. `None` if there isn't one.
```rust starter
fn second(v: &[i32]) -> Option<i32> {
    v.iter().copied().max()
}
```
```rust solution
fn second(v: &[i32]) -> Option<i32> {
    let top = v.iter().copied().max()?;
    v.iter().copied().filter(|&x| x < top).max()
}
```
```rust tests
fn main() {
    check_eq!(second(&[1, 9, 4]), Some(4));
    check_eq!(second(&[5, 5, 3]), Some(3));
    check_eq!(second(&[7]), None);
    check_eq!(second(&[]), None);
    cm::done();
}
```
- **L2** The largest; `?` leaves with `None` if the list is empty.
- **L3** The largest of all the smaller ones.
:::

:::exercise 15. Turn it around in place ★★
Reverse the list without making a new one, and without `reverse()`.
```rust starter
fn turn(v: &mut [i32]) {
}
```
```rust solution
fn turn(v: &mut [i32]) {
    let n = v.len();
    for i in 0..n / 2 {
        v.swap(i, n - 1 - i);
    }
}
```
```rust tests
fn main() {
    let mut a = [1, 2, 3, 4, 5];
    turn(&mut a);
    check_eq!(a, [5, 4, 3, 2, 1]);
    let mut b: [i32; 0] = [];
    turn(&mut b);
    check_eq!(b.len(), 0);
    cm::done();
}
```
- **L3** Only to the middle; otherwise everything would be swapped twice.
- **L4** `swap` exchanges two places without any borrow trouble.
:::

:::exercise 16. Running total ★
`[1, 2, 3]` → `[1, 3, 6]`.
```rust starter
fn running(v: &[i32]) -> Vec<i32> {
    v.to_vec()
}
```
```rust solution
fn running(v: &[i32]) -> Vec<i32> {
    let mut sum = 0;
    v.iter().map(|x| { sum += x; sum }).collect()
}
```
```rust tests
fn main() {
    check_eq!(running(&[1, 2, 3]), vec![1, 3, 6]);
    check_eq!(running(&[5, -5, 5]), vec![5, 0, 5]);
    check_eq!(running(&[]), Vec::<i32>::new());
    cm::done();
}
```
- **L3** The closure changes `sum`, and gives back its present value each time.
:::

:::exercise 17. Merge two sorted lists ★★★
Both are sorted already. Don't sort again: always take the smaller head.
```rust starter
fn merge(a: &[i32], b: &[i32]) -> Vec<i32> {
    [a, b].concat()
}
```
```rust solution
fn merge(a: &[i32], b: &[i32]) -> Vec<i32> {
    let (mut i, mut j) = (0, 0);
    let mut out = Vec::with_capacity(a.len() + b.len());
    while i < a.len() && j < b.len() {
        if a[i] <= b[j] {
            out.push(a[i]);
            i += 1;
        } else {
            out.push(b[j]);
            j += 1;
        }
    }
    out.extend_from_slice(&a[i..]);
    out.extend_from_slice(&b[j..]);
    out
}
```
```rust tests
fn main() {
    check_eq!(merge(&[1, 4, 9], &[2, 3, 10, 11]), vec![1, 2, 3, 4, 9, 10, 11]);
    check_eq!(merge(&[], &[5]), vec![5]);
    check_eq!(merge(&[2, 2], &[2]), vec![2, 2, 2]);
    cm::done();
}
```
- **L2** Two fingers, one in each list.
- **L4** As long as both have something.
- **L13–L14** One of them is empty now; the rest of the other one follows as it is.
:::

:::exercise 18. Spiral ★★★
Read a table clockwise from outside to inside.
```rust starter
fn spiral(m: Vec<Vec<i32>>) -> Vec<i32> {
    m.concat()
}
```
```rust solution
fn spiral(mut m: Vec<Vec<i32>>) -> Vec<i32> {
    let mut out = Vec::new();
    while !m.is_empty() {
        out.extend(m.remove(0));
        let cols = m.first().map_or(0, |r| r.len());
        m = (0..cols).rev().map(|c| m.iter().map(|row| row[c]).collect()).collect();
    }
    out
}
```
```rust tests
fn main() {
    check_eq!(spiral(vec![vec![1, 2, 3], vec![4, 5, 6], vec![7, 8, 9]]), vec![1, 2, 3, 6, 9, 8, 7, 4, 5]);
    check_eq!(spiral(vec![vec![1, 2], vec![3, 4], vec![5, 6]]), vec![1, 2, 4, 6, 5, 3]);
    check_eq!(spiral(vec![vec![7]]), vec![7]);
    cm::done();
}
```
- **L4** Take the top row off.
- **L6** Turn the rest a quarter to the left: the last column becomes the top row.
- The trick: instead of four directions with borders, always do the same thing and turn the table.
:::

## Ownership and lending

:::exercise 19. Don't take, look ★
`shout` should only borrow. Change the type so that the tests can still use `s` afterwards.
```rust starter
fn shout(s: &str) -> String {
    s.to_string()
}
```
```rust solution
fn shout(s: &str) -> String {
    s.to_uppercase() + "!"
}
```
```rust tests
fn main() {
    let s = String::from("hey");
    check_eq!(shout(&s), "HEY!");
    check_eq!(shout(&s), "HEY!");
    check_eq!(s, "hey");
    cm::done();
}
```
- **L1** `&str` looks at a text without taking it: any kind of text fits.
- **L2** `to_uppercase` makes a new `String`, which we own and can lengthen with `+`.
:::

:::exercise 20. Swap two values ★
Exchange what two references point at.
```rust starter
fn exchange(a: &mut String, b: &mut String) {
}
```
```rust solution
fn exchange(a: &mut String, b: &mut String) {
    std::mem::swap(a, b);
}
```
```rust tests
fn main() {
    let (mut x, mut y) = (String::from("left"), String::from("right"));
    exchange(&mut x, &mut y);
    check_eq!(x, "right");
    check_eq!(y, "left");
    cm::done();
}
```
- **L2** Three machine words are exchanged; the texts themselves stay where they are. By hand it would fail: `let t = *a` would leave a hole in `a`.
:::

:::exercise 21. Take the longest out ★★
Remove the longest text from the list and return it. No `clone`.
```rust starter
fn take_longest(v: &mut Vec<String>) -> Option<String> {
    v.pop()
}
```
```rust solution
fn take_longest(v: &mut Vec<String>) -> Option<String> {
    let i = (0..v.len()).max_by_key(|&i| v[i].len())?;
    Some(v.swap_remove(i))
}
```
```rust tests
fn main() {
    let mut v: Vec<String> = ["a", "ccc", "bb"].map(String::from).to_vec();
    let p = v[1].as_ptr();
    let got = take_longest(&mut v);
    check_eq!(got.as_deref(), Some("ccc"));
    let text = got.unwrap();
    check!(text.as_ptr() == p);
    check_eq!(v.len(), 2);
    check_eq!(take_longest(&mut Vec::new()), None);
    cm::done();
}
```
- **L2** Look for the *position*: a number doesn't keep the list borrowed.
- **L3** `swap_remove` moves the text out, and fills the gap with the last one. The test compares addresses: it's really the same text.
:::

:::exercise 22. First word, no copy ★★
Return a view into the given text.
```rust starter
fn first_word(s: &str) -> &str {
    s
}
```
```rust solution
fn first_word(s: &str) -> &str {
    s.split_whitespace().next().unwrap_or("")
}
```
```rust tests
fn main() {
    let s = String::from("  hello world");
    check_eq!(first_word(&s), "hello");
    check!(first_word(&s).as_ptr() == s[2..].as_ptr());
    check_eq!(first_word(""), "");
    cm::done();
}
```
- **L2** `split_whitespace` hands out views into `s`. Nothing is copied.
:::

:::exercise 23. Leave something behind ★★
Empty the mailbox and return all the letters. The mailbox itself remains usable.
```rust starter
struct Mailbox { letters: Vec<String> }

impl Mailbox {
    fn empty(&mut self) -> Vec<String> {
        self.letters.clone()
    }
}
```
```rust solution
struct Mailbox { letters: Vec<String> }

impl Mailbox {
    fn empty(&mut self) -> Vec<String> {
        std::mem::take(&mut self.letters)
    }
}
```
```rust tests
fn main() {
    let mut m = Mailbox { letters: vec!["bill".into(), "card".into()] };
    check_eq!(m.empty(), vec!["bill", "card"]);
    check_eq!(m.letters.len(), 0);
    m.letters.push("ad".into());
    check_eq!(m.empty().len(), 1);
    cm::done();
}
```
- **L5** `take` moves the list out and leaves an empty one. With `&mut self` you can't simply move it: that would leave a hole.
:::

:::exercise 24. The longer of two ★★
Return a reference to the longer list. The signature needs a lifetime.
```rust starter
fn longer<'a>(a: &'a [i32], b: &'a [i32]) -> &'a [i32] {
    a
}
```
```rust solution
fn longer<'a>(a: &'a [i32], b: &'a [i32]) -> &'a [i32] {
    if b.len() > a.len() { b } else { a }
}
```
```rust tests
fn main() {
    check_eq!(longer(&[1], &[2, 3]), &[2, 3]);
    check_eq!(longer(&[1, 1], &[2, 3]), &[1, 1]);
    check_eq!(longer(&[], &[]).len(), 0);
    cm::done();
}
```
- **L1** `'a` on all three: the answer is valid as long as both inputs are, since it may be either of them.
:::

## Structs and enums

:::exercise 25. Rectangle ★
Give it `area` and `fits_into`: does it fit into the other one, also when turned?
```rust starter
struct Rect { w: u32, h: u32 }

impl Rect {
    fn area(&self) -> u32 { 0 }
    fn fits_into(&self, o: &Rect) -> bool { false }
}
```
```rust solution
struct Rect { w: u32, h: u32 }

impl Rect {
    fn area(&self) -> u32 { self.w * self.h }
    fn fits_into(&self, o: &Rect) -> bool {
        (self.w <= o.w && self.h <= o.h) || (self.w <= o.h && self.h <= o.w)
    }
}
```
```rust tests
fn main() {
    let a = Rect { w: 2, h: 5 };
    let b = Rect { w: 6, h: 3 };
    check_eq!(a.area(), 10);
    check!(a.fits_into(&b));
    check!(!b.fits_into(&a));
    check!(a.fits_into(&a));
    cm::done();
}
```
- **L4** `&self`: only looking.
- **L6** Two ways to lay it; the brackets make clear what belongs together.
:::

:::exercise 26. Traffic light ★
Red → Green → Yellow → Red.
```rust starter
#[derive(Debug, PartialEq, Clone, Copy)]
enum Light { Red, Yellow, Green }

impl Light {
    fn next(self) -> Light { self }
}
```
```rust solution
#[derive(Debug, PartialEq, Clone, Copy)]
enum Light { Red, Yellow, Green }

impl Light {
    fn next(self) -> Light {
        match self {
            Light::Red => Light::Green,
            Light::Green => Light::Yellow,
            Light::Yellow => Light::Red,
        }
    }
}
```
```rust tests
fn main() {
    check_eq!(Light::Red.next(), Light::Green);
    check_eq!(Light::Green.next(), Light::Yellow);
    check_eq!(Light::Red.next().next().next(), Light::Red);
    cm::done();
}
```
- **L5** `self` without `&` is fine: the type is `Copy`.
- **L6–L10** Forget one, and it doesn't compile.
:::

:::exercise 27. Pocket calculator ★★
Work off a list of keys, beginning with 0. Dividing by 0 gives `None`.
```rust starter
enum Key { Add(i64), Sub(i64), Mul(i64), Div(i64), Clear }

fn run(keys: &[Key]) -> Option<i64> {
    Some(0)
}
```
```rust solution
enum Key { Add(i64), Sub(i64), Mul(i64), Div(i64), Clear }

fn run(keys: &[Key]) -> Option<i64> {
    let mut x: i64 = 0;
    for k in keys {
        x = match k {
            Key::Add(n) => x + n,
            Key::Sub(n) => x - n,
            Key::Mul(n) => x * n,
            Key::Div(n) => x.checked_div(*n)?,
            Key::Clear => 0,
        };
    }
    Some(x)
}
```
```rust tests
fn main() {
    check_eq!(run(&[Key::Add(8), Key::Mul(5), Key::Sub(4), Key::Div(6)]), Some(6));
    check_eq!(run(&[Key::Add(8), Key::Div(0)]), None);
    check_eq!(run(&[Key::Add(8), Key::Clear, Key::Add(1)]), Some(1));
    check_eq!(run(&[]), Some(0));
    cm::done();
}
```
- **L6** The whole `match` is a value: the new number.
- **L10** `checked_div` gives `None` for zero, and `?` passes it on at once.
:::

:::exercise 28. A stack of your own ★★
`push`, `pop`, `peek` (look at the top one), for any type.
```rust starter
struct Stack<T> { items: Vec<T> }

impl<T> Stack<T> {
    fn new() -> Self { Stack { items: Vec::new() } }
    fn push(&mut self, x: T) {}
    fn pop(&mut self) -> Option<T> { None }
    fn peek(&self) -> Option<&T> { None }
}
```
```rust solution
struct Stack<T> { items: Vec<T> }

impl<T> Stack<T> {
    fn new() -> Self { Stack { items: Vec::new() } }
    fn push(&mut self, x: T) { self.items.push(x); }
    fn pop(&mut self) -> Option<T> { self.items.pop() }
    fn peek(&self) -> Option<&T> { self.items.last() }
}
```
```rust tests
fn main() {
    let mut s = Stack::new();
    check!(s.peek().is_none());
    s.push("a"); s.push("b");
    check_eq!(s.peek(), Some(&"b"));
    check_eq!(s.pop(), Some("b"));
    check_eq!(s.pop(), Some("a"));
    check_eq!(s.pop(), None);
    cm::done();
}
```
- **L6** `pop` gives the thing itself (`T`): it leaves the stack.
- **L7** `peek` only shows it (`&T`): it stays inside.
:::

:::exercise 29. A tree that adds ★★★
An expression is a number, or a sum or product of two expressions. Calculate it.
```rust starter
enum Expr {
    Num(i64),
    Sum(Box<Expr>, Box<Expr>),
    Product(Box<Expr>, Box<Expr>),
}

fn eval(e: &Expr) -> i64 {
    0
}
```
```rust solution
enum Expr {
    Num(i64),
    Sum(Box<Expr>, Box<Expr>),
    Product(Box<Expr>, Box<Expr>),
}

fn eval(e: &Expr) -> i64 {
    match e {
        Expr::Num(n) => *n,
        Expr::Sum(a, b) => eval(a) + eval(b),
        Expr::Product(a, b) => eval(a) * eval(b),
    }
}
```
```rust tests
fn main() {
    let n = |x| Box::new(Expr::Num(x));
    check_eq!(eval(&n(7)), 7);
    let e = Expr::Sum(n(1), Box::new(Expr::Product(n(2), n(3))));
    check_eq!(eval(&e), 7);
    let f = Expr::Product(Box::new(e), n(-2));
    check_eq!(eval(&f), -14);
    cm::done();
}
```
- **L3** `Box`: the inner expressions lie somewhere else; otherwise the type would be infinitely large.
- **L10** The function calls itself for both halves. A shape that contains itself is best handled by a function that calls itself.
:::

:::exercise 30. Matrix as a type ★★★
Store it as one long list. Implement `get` (with check of the borders) and `transposed`.
```rust starter
#[derive(Debug, PartialEq)]
struct Matrix { rows: usize, cols: usize, data: Vec<i32> }

impl Matrix {
    fn get(&self, r: usize, c: usize) -> Option<i32> {
        self.data.get(r + c).copied()
    }
    fn transposed(&self) -> Matrix {
        Matrix { rows: self.rows, cols: self.cols, data: self.data.clone() }
    }
}
```
```rust solution
#[derive(Debug, PartialEq)]
struct Matrix { rows: usize, cols: usize, data: Vec<i32> }

impl Matrix {
    fn get(&self, r: usize, c: usize) -> Option<i32> {
        (r < self.rows && c < self.cols).then(|| self.data[r * self.cols + c])
    }
    fn transposed(&self) -> Matrix {
        let data = (0..self.cols).flat_map(|c| (0..self.rows).map(move |r| self.data[r * self.cols + c])).collect();
        Matrix { rows: self.cols, cols: self.rows, data }
    }
}
```
```rust tests
fn main() {
    let m = Matrix { rows: 2, cols: 3, data: vec![1, 2, 3, 4, 5, 6] };
    check_eq!(m.get(1, 0), Some(4));
    check_eq!(m.get(0, 3), None);
    check_eq!(m.transposed().data, vec![1, 4, 2, 5, 3, 6]);
    check_eq!(m.transposed().transposed(), m);
    cm::done();
}
```
- **L6** Row number × row length + column. Without the check, `get(0, 3)` would silently give the first one of the next row. `then` makes `Some` of a true condition.
- **L9** Column by column; `move` takes `c` into the inner closure.
- **L10** Rows and columns change places.
:::

## Option and Result

:::exercise 31. Safe division ★

```rust starter
fn div(a: f64, b: f64) -> Option<f64> {
    Some(a / b)
}
```
```rust solution
fn div(a: f64, b: f64) -> Option<f64> {
    if b == 0.0 { None } else { Some(a / b) }
}
```
```rust tests
fn main() {
    check_eq!(div(6.0, 2.0), Some(3.0));
    check_eq!(div(1.0, 0.0), None);
    check_eq!(div(0.0, 5.0), Some(0.0));
    cm::done();
}
```
- **L2** Decimal numbers don't panic at 0, they give `inf`. So ask yourself.
:::

:::exercise 32. Add two maybe-numbers ★
Only if both are there. Use `?`.
```rust starter
fn add(a: Option<i32>, b: Option<i32>) -> Option<i32> {
    a
}
```
```rust solution
fn add(a: Option<i32>, b: Option<i32>) -> Option<i32> {
    Some(a? + b?)
}
```
```rust tests
fn main() {
    check_eq!(add(Some(2), Some(3)), Some(5));
    check_eq!(add(None, Some(3)), None);
    check_eq!(add(Some(2), None), None);
    cm::done();
}
```
- **L2** Each `?` leaves the function with `None` if there's nothing.
:::

:::exercise 33. Parse a point ★★
`"3,4"` → `Ok((3, 4))`. Otherwise an error text: `"no comma"` or `"not a number"`.
```rust starter
fn point(s: &str) -> Result<(i32, i32), String> {
    Ok((0, 0))
}
```
```rust solution
fn point(s: &str) -> Result<(i32, i32), String> {
    let (a, b) = s.split_once(',').ok_or("no comma")?;
    let num = |t: &str| t.trim().parse::<i32>().map_err(|_| "not a number".to_string());
    Ok((num(a)?, num(b)?))
}
```
```rust tests
fn main() {
    check_eq!(point("3,4"), Ok((3, 4)));
    check_eq!(point(" -1 , 5"), Ok((-1, 5)));
    check_eq!(point("34"), Err("no comma".to_string()));
    check_eq!(point("3,x"), Err("not a number".to_string()));
    cm::done();
}
```
- **L2** `ok_or` turns nothing into an error; `?` also changes the `&str` into a `String`.
- **L3** `map_err` replaces the technical message by our own.
:::

:::exercise 34. Sum of all good lines ★★
Add up all lines that are numbers; return also how many weren't.
```rust starter
fn total(text: &str) -> (i64, usize) {
    (0, 0)
}
```
```rust solution
fn total(text: &str) -> (i64, usize) {
    let mut sum = 0;
    let mut bad = 0;
    for line in text.lines() {
        match line.trim().parse::<i64>() {
            Ok(n) => sum += n,
            Err(_) => bad += 1,
        }
    }
    (sum, bad)
}
```
```rust tests
fn main() {
    check_eq!(total("1\n2\n3"), (6, 0));
    check_eq!(total("10\nx\n-4\n\n"), (6, 2));
    check_eq!(total(""), (0, 0));
    cm::done();
}
```
- **L5–L8** Both cases are part of normal life here, so there's no reason to stop.
:::

:::exercise 35. An error with reasons ★★★
Check a password: at least 8 characters, at least one digit. Return *all* the problems.
```rust starter
#[derive(Debug, PartialEq)]
enum Problem { TooShort { missing: usize }, NoDigit }

fn check_password(p: &str) -> Result<(), Vec<Problem>> {
    if p.len() < 8 { return Err(vec![Problem::NoDigit]); }
    Ok(())
}
```
```rust solution
#[derive(Debug, PartialEq)]
enum Problem { TooShort { missing: usize }, NoDigit }

fn check_password(p: &str) -> Result<(), Vec<Problem>> {
    let mut problems = Vec::new();
    let n = p.chars().count();
    if n < 8 { problems.push(Problem::TooShort { missing: 8 - n }); }
    if !p.chars().any(|c| c.is_ascii_digit()) { problems.push(Problem::NoDigit); }
    if problems.is_empty() { Ok(()) } else { Err(problems) }
}
```
```rust tests
fn main() {
    check_eq!(check_password("secret123"), Ok(()));
    check_eq!(check_password("abc1"), Err(vec![Problem::TooShort { missing: 4 }]));
    check_eq!(check_password("éééé"), Err(vec![Problem::TooShort { missing: 4 }, Problem::NoDigit]));
    cm::done();
}
```
- **L6** Characters, not bytes: `é` counts once.
- **L7–L8** Collect, instead of leaving at the first problem: people don't like to be told one thing at a time.
:::

## Dictionaries and sets

:::exercise 36. Word count ★
How often does each word occur? Small and capital letters count as equal.
```rust starter
use std::collections::HashMap;

fn count(text: &str) -> HashMap<String, u32> {
    HashMap::new()
}
```
```rust solution
use std::collections::HashMap;

fn count(text: &str) -> HashMap<String, u32> {
    let mut m = HashMap::new();
    for w in text.split_whitespace() {
        *m.entry(w.to_lowercase()).or_insert(0) += 1;
    }
    m
}
```
```rust tests
fn main() {
    let m = count("The cat and the dog and THE bird");
    check_eq!(m["the"], 3);
    check_eq!(m["and"], 2);
    check_eq!(m.len(), 5);
    cm::done();
}
```
- **L6** `entry` finds the place; if it's empty, 0 is put in. You get an `&mut`, and `*… += 1` counts up.
:::

:::exercise 37. Two that make ten ★★
Find the positions of two numbers whose sum is `goal`. Go through the list only once.
```rust starter
use std::collections::HashMap;

fn pair(v: &[i32], goal: i32) -> Option<(usize, usize)> {
    None
}
```
```rust solution
use std::collections::HashMap;

fn pair(v: &[i32], goal: i32) -> Option<(usize, usize)> {
    let mut seen = HashMap::new();
    for (j, x) in v.iter().enumerate() {
        if let Some(&i) = seen.get(&(goal - x)) {
            return Some((i, j));
        }
        seen.insert(*x, j);
    }
    None
}
```
```rust tests
fn main() {
    check_eq!(pair(&[1, 7, 4, 3], 10), Some((1, 3)));
    check_eq!(pair(&[5, 5], 10), Some((0, 1)));
    check_eq!(pair(&[5, 1], 10), None);
    cm::done();
}
```
- **L6** Which partner would I need? Have I met it already?
- **L9** Only now remember the number itself: so it can't be its own partner.
:::

:::exercise 38. Anagrams ★★
Group words with the same letters. Each group sorted, the groups sorted too.
```rust starter
use std::collections::BTreeMap;

fn groups(words: &[&str]) -> Vec<Vec<String>> {
    Vec::new()
}
```
```rust solution
use std::collections::BTreeMap;

fn groups(words: &[&str]) -> Vec<Vec<String>> {
    let mut m: BTreeMap<Vec<char>, Vec<String>> = BTreeMap::new();
    for w in words {
        let mut key: Vec<char> = w.chars().collect();
        key.sort();
        m.entry(key).or_default().push(w.to_string());
    }
    let mut out: Vec<Vec<String>> = m.into_values().collect();
    for g in &mut out { g.sort(); }
    out.sort();
    out
}
```
```rust tests
fn main() {
    check_eq!(groups(&["tea", "eat", "tan", "ate", "nat", "bat"]), vec![vec!["ate", "eat", "tea"], vec!["bat"], vec!["nat", "tan"]]);
    check_eq!(groups(&[]).len(), 0);
    cm::done();
}
```
- **L6–L7** The sorted letters are the same for all anagrams: a perfect key.
- **L8** `or_default` begins a new group with an empty list.
:::

:::exercise 39. What's missing? ★
Which numbers from 1 to `n` aren't in the list?
```rust starter
use std::collections::HashSet;

fn missing(v: &[u32], n: u32) -> Vec<u32> {
    Vec::new()
}
```
```rust solution
use std::collections::HashSet;

fn missing(v: &[u32], n: u32) -> Vec<u32> {
    let have: HashSet<u32> = v.iter().copied().collect();
    (1..=n).filter(|x| !have.contains(x)).collect()
}
```
```rust tests
fn main() {
    check_eq!(missing(&[1, 3, 5], 6), vec![2, 4, 6]);
    check_eq!(missing(&[2, 1], 2), Vec::<u32>::new());
    check_eq!(missing(&[], 2), vec![1, 2]);
    cm::done();
}
```
- **L4** In a set the question "is it there?" is answered at once, however large it is.
:::

:::exercise 40. Friends of friends ★★★
Everybody who can be reached from `start` through friendships (in both directions), sorted, without `start`.
```rust starter
use std::collections::{BTreeSet, HashMap};

fn reach(pairs: &[(u32, u32)], start: u32) -> Vec<u32> {
    Vec::new()
}
```
```rust solution
use std::collections::{BTreeSet, HashMap};

fn reach(pairs: &[(u32, u32)], start: u32) -> Vec<u32> {
    let mut friends: HashMap<u32, Vec<u32>> = HashMap::new();
    for &(a, b) in pairs {
        friends.entry(a).or_default().push(b);
        friends.entry(b).or_default().push(a);
    }
    let mut seen = BTreeSet::from([start]);
    let mut todo = vec![start];
    while let Some(p) = todo.pop() {
        for &f in friends.get(&p).into_iter().flatten() {
            if seen.insert(f) {
                todo.push(f);
            }
        }
    }
    seen.remove(&start);
    seen.into_iter().collect()
}
```
```rust tests
fn main() {
    check_eq!(reach(&[(1, 2), (2, 3), (4, 5)], 1), vec![2, 3]);
    check_eq!(reach(&[(1, 2), (2, 3), (3, 1)], 3), vec![1, 2]);
    check_eq!(reach(&[(1, 2)], 9), Vec::<u32>::new());
    cm::done();
}
```
- **L9–L10** Whom do I know already, and whom must I still visit?
- **L12** `get` gives an `Option`; `into_iter().flatten()` makes "no list" into "no rounds".
- **L13** `insert` says `true` only for new ones: so circles don't go on for ever.
:::

## Closures and iterators

:::exercise 41. Apply it n times ★

```rust starter
fn repeat(f: impl Fn(i32) -> i32, n: u32, x: i32) -> i32 {
    f(x)
}
```
```rust solution
fn repeat(f: impl Fn(i32) -> i32, n: u32, x: i32) -> i32 {
    (0..n).fold(x, |y, _| f(y))
}
```
```rust tests
fn main() {
    check_eq!(repeat(|x| x * 2, 5, 1), 32);
    check_eq!(repeat(|x| x + 3, 0, 7), 7);
    cm::done();
}
```
- **L2** `fold` carries a value through all rounds, and `f` changes it each time. A `for` loop does the same.
:::

:::exercise 42. A counter in a closure ★★
Return a closure that gives 1, 2, 3 … with each call.
```rust starter
fn counter() -> impl FnMut() -> u32 {
    || 1
}
```
```rust solution
fn counter() -> impl FnMut() -> u32 {
    let mut n = 0;
    move || {
        n += 1;
        n
    }
}
```
```rust tests
fn main() {
    let mut c = counter();
    check_eq!((c(), c(), c()), (1, 2, 3));
    let mut d = counter();
    check_eq!(d(), 1);
    cm::done();
}
```
- **L1** `FnMut`: the closure changes something inside.
- **L3** `move`: it takes `n` with it. Otherwise `n` would be gone when `counter` ends.
:::

:::exercise 43. The best customers ★★
From (name, amount) pairs: names with a total of at least `min`, largest total first.
```rust starter
fn best(sales: &[(&str, u32)], min: u32) -> Vec<String> {
    Vec::new()
}
```
```rust solution
fn best(sales: &[(&str, u32)], min: u32) -> Vec<String> {
    let mut m = std::collections::BTreeMap::new();
    for (name, x) in sales {
        *m.entry(name).or_insert(0) += x;
    }
    let mut v: Vec<_> = m.into_iter().filter(|&(_, t)| t >= min).collect();
    v.sort_by_key(|&(_, t)| std::cmp::Reverse(t));
    v.into_iter().map(|(n, _)| n.to_string()).collect()
}
```
```rust tests
fn main() {
    let s = [("Ann", 50), ("Bob", 20), ("Ann", 30), ("Cid", 90)];
    check_eq!(best(&s, 50), vec!["Cid", "Ann"]);
    check_eq!(best(&s, 100), Vec::<String>::new());
    cm::done();
}
```
- **L2–L5** Totals per name.
- **L6** Only the large ones.
- **L7** `Reverse` turns the order round.
:::

:::exercise 44. Fibonacci as an iterator ★★

```rust starter
struct Fib { a: u64, b: u64 }

impl Iterator for Fib {
    type Item = u64;
    fn next(&mut self) -> Option<u64> {
        None
    }
}
```
```rust solution
struct Fib { a: u64, b: u64 }

impl Iterator for Fib {
    type Item = u64;
    fn next(&mut self) -> Option<u64> {
        let out = self.a;
        (self.a, self.b) = (self.b, self.a + self.b);
        Some(out)
    }
}
```
```rust tests
fn main() {
    let f = || Fib { a: 0, b: 1 };
    check_eq!(f().take(8).collect::<Vec<_>>(), vec![0, 1, 1, 2, 3, 5, 8, 13]);
    check_eq!(f().take_while(|&x| x < 4_000_000).filter(|x| x % 2 == 0).sum::<u64>(), 4_613_732);
    cm::done();
}
```
- **L7** Both change at the same time, so no helper variable is needed.
- **L8** Always `Some`: it never ends. `take` and `take_while` limit it from outside, and all the other iterator methods come for free.
:::

:::exercise 45. Two lists into pairs of partners ★
Multiply two lists element by element and add everything (scalar product). `None` if the lengths differ.
```rust starter
fn dot(a: &[f64], b: &[f64]) -> Option<f64> {
    Some(0.0)
}
```
```rust solution
fn dot(a: &[f64], b: &[f64]) -> Option<f64> {
    (a.len() == b.len()).then(|| a.iter().zip(b).map(|(x, y)| x * y).sum())
}
```
```rust tests
fn main() {
    check_eq!(dot(&[1.0, 2.0], &[3.0, 4.0]), Some(11.0));
    check_eq!(dot(&[1.0], &[3.0, 4.0]), None);
    check_eq!(dot(&[], &[]), Some(0.0));
    cm::done();
}
```
- **L2** `zip` would silently stop at the shorter one, hence the check. `then` runs the closure only if it's true.
:::

:::exercise 46. My own map method ★★★
Give every iterator a method `every(n)` that hands out each `n`th element, beginning with the first.
```rust starter
trait Every: Iterator + Sized {
    fn every(self, n: usize) -> Vec<Self::Item> {
        self.collect()
    }
}

impl<I: Iterator> Every for I {}
```
```rust solution
trait Every: Iterator + Sized {
    fn every(self, n: usize) -> Vec<Self::Item> {
        self.enumerate().filter(|(i, _)| i % n == 0).map(|(_, x)| x).collect()
    }
}

impl<I: Iterator> Every for I {}
```
```rust tests
fn main() {
    check_eq!((0..10).every(3), vec![0, 3, 6, 9]);
    check_eq!("abcdef".chars().every(2), vec!['a', 'c', 'e']);
    check_eq!((0..3).every(1), vec![0, 1, 2]);
    cm::done();
}
```
- **L1** An extension trait: it builds on `Iterator`.
- **L3** Number, filter, drop the number.
- **L7** One line, and *all* iterators of the world have the method. (`step_by` in the standard library does this without collecting.)
:::

## Traits and generics

:::exercise 47. Describe yourself ★
Implement `Describe` for `i32` ("the number 5") and for `bool` ("yes" / "no").
```rust starter
trait Describe { fn describe(&self) -> String; }

impl Describe for i32 {
    fn describe(&self) -> String { String::new() }
}
impl Describe for bool {
    fn describe(&self) -> String { String::new() }
}
```
```rust solution
trait Describe { fn describe(&self) -> String; }

impl Describe for i32 {
    fn describe(&self) -> String { format!("the number {self}") }
}
impl Describe for bool {
    fn describe(&self) -> String { if *self { "yes" } else { "no" }.to_string() }
}
```
```rust tests
fn main() {
    check_eq!(5.describe(), "the number 5");
    check_eq!(true.describe(), "yes");
    check_eq!(false.describe(), "no");
    cm::done();
}
```
- **L4** With your own trait you may extend foreign types, even numbers.
- **L7** `self` is a `&bool` here, so `*self`.
:::

:::exercise 48. Money with + and Display ★★
`Money(1250) + Money(5)` shows as `12.55`.
```rust starter
use std::{fmt, ops::Add};

#[derive(Debug, Clone, Copy, PartialEq)]
struct Money(i64);

impl Add for Money {
    type Output = Money;
    fn add(self, o: Money) -> Money { self }
}
impl fmt::Display for Money {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, "{}", self.0) }
}
```
```rust solution
use std::{fmt, ops::Add};

#[derive(Debug, Clone, Copy, PartialEq)]
struct Money(i64);

impl Add for Money {
    type Output = Money;
    fn add(self, o: Money) -> Money { Money(self.0 + o.0) }
}
impl fmt::Display for Money {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        let sign = if self.0 < 0 { "-" } else { "" };
        write!(f, "{sign}{}.{:02}", self.0.abs() / 100, self.0.abs() % 100)
    }
}
```
```rust tests
fn main() {
    check_eq!((Money(1250) + Money(5)).to_string(), "12.55");
    check_eq!(Money(7).to_string(), "0.07");
    check_eq!(Money(-150).to_string(), "-1.50");
    cm::done();
}
```
- **L4** Whole cents: decimal numbers would make rounding errors with money.
- **L13** `{:02}`: always two digits. The sign needs care: −7 cents would otherwise show no minus.
:::

:::exercise 49. Largest by any measure ★★
Return a reference to the element for which `f` gives the largest value.
```rust starter
fn best_by<T, K: PartialOrd>(v: &[T], f: impl Fn(&T) -> K) -> Option<&T> {
    v.first()
}
```
```rust solution
fn best_by<T, K: PartialOrd>(v: &[T], f: impl Fn(&T) -> K) -> Option<&T> {
    let mut best = v.first()?;
    for x in v {
        if f(x) > f(best) { best = x; }
    }
    Some(best)
}
```
```rust tests
fn main() {
    check_eq!(best_by(&["a", "ccc", "bb"], |s| s.len()), Some(&"ccc"));
    check_eq!(best_by(&[1.5, -9.0, 3.0], |x| x * x), Some(&-9.0));
    check_eq!(best_by(&[] as &[i32], |x| *x), None);
    cm::done();
}
```
- **L1** Two type parameters: what's in the list, and what's compared. `PartialOrd` allows decimal numbers too.
- **L2** Nothing there: `?` returns `None`.
:::

:::exercise 50. Plug-ins ★★
Run a text through a list of steps, each a `Box<dyn Step>`.
```rust starter
trait Step { fn apply(&self, s: String) -> String; }

struct Upper;
struct Append(String);

impl Step for Upper { fn apply(&self, s: String) -> String { s } }
impl Step for Append { fn apply(&self, s: String) -> String { s } }

fn run(steps: &[Box<dyn Step>], s: &str) -> String {
    s.to_string()
}
```
```rust solution
trait Step { fn apply(&self, s: String) -> String; }

struct Upper;
struct Append(String);

impl Step for Upper { fn apply(&self, s: String) -> String { s.to_uppercase() } }
impl Step for Append { fn apply(&self, s: String) -> String { s + &self.0 } }

fn run(steps: &[Box<dyn Step>], s: &str) -> String {
    steps.iter().fold(s.to_string(), |s, step| step.apply(s))
}
```
```rust tests
fn main() {
    let steps: Vec<Box<dyn Step>> = vec![Box::new(Append("!".into())), Box::new(Upper), Box::new(Append("?".into()))];
    check_eq!(run(&steps, "hey"), "HEY!?");
    check_eq!(run(&[], "x"), "x");
    cm::done();
}
```
- **L9** `Box<dyn Step>`: different types behind the same curtain.
- **L10** The text wanders from step to step. Each one takes it and gives a new one back.
:::

:::exercise 51. A type that can't be mixed up ★★★
Lengths in metres and feet. Adding different units must not compile; `to_metres` converts (1 ft = 0.3048 m).
```rust starter
use std::{marker::PhantomData, ops::Add};

struct Metre;
struct Foot;
struct Length<U> { value: f64, unit: PhantomData<U> }

impl<U> Length<U> {
    fn new(value: f64) -> Self { Length { value, unit: PhantomData } }
}
impl<U> Add for Length<U> {
    type Output = Length<U>;
    fn add(self, o: Self) -> Self { self }
}
impl Length<Foot> {
    fn to_metres(&self) -> Length<Metre> { Length::new(self.value) }
}
```
```rust solution
use std::{marker::PhantomData, ops::Add};

struct Metre;
struct Foot;
struct Length<U> { value: f64, unit: PhantomData<U> }

impl<U> Length<U> {
    fn new(value: f64) -> Self { Length { value, unit: PhantomData } }
}
impl<U> Add for Length<U> {
    type Output = Length<U>;
    fn add(self, o: Self) -> Self { Length::new(self.value + o.value) }
}
impl Length<Foot> {
    fn to_metres(&self) -> Length<Metre> { Length::new(self.value * 0.3048) }
}
```
```rust tests
fn main() {
    let a = Length::<Foot>::new(10.0) + Length::<Foot>::new(5.0);
    check_approx!(a.value, 15.0, 1e-9);
    let m = a.to_metres() + Length::<Metre>::new(1.0);
    check_approx!(m.value, 5.572, 1e-9);
    check_eq!(std::mem::size_of::<Length<Foot>>(), 8);
    cm::done();
}
```
- **L5** `PhantomData` is an empty note for the compiler: "this belongs to unit U". It takes no space, as the last test shows.
- **L12** Only the same `U` can be added. In 1999 a Mars probe was lost because of exactly this mix-up.
- **L15** Exists only for feet.
:::

## Shared ownership and threads

:::exercise 52. Two owners ★★
A family shares one car (`Rc<RefCell<Car>>`). `drive` adds kilometres; everybody sees them.
```rust starter
use std::{cell::RefCell, rc::Rc};

struct Car { km: u32 }
struct Person { car: Rc<RefCell<Car>> }

impl Person {
    fn drive(&self, km: u32) {
    }
}

fn family(n: usize) -> Vec<Person> {
    (0..n).map(|_| Person { car: Rc::new(RefCell::new(Car { km: 0 })) }).collect()
}
```
```rust solution
use std::{cell::RefCell, rc::Rc};

struct Car { km: u32 }
struct Person { car: Rc<RefCell<Car>> }

impl Person {
    fn drive(&self, km: u32) {
        self.car.borrow_mut().km += km;
    }
}

fn family(n: usize) -> Vec<Person> {
    let car = Rc::new(RefCell::new(Car { km: 0 }));
    (0..n).map(|_| Person { car: Rc::clone(&car) }).collect()
}
```
```rust tests
fn main() {
    let f = family(3);
    f[0].drive(100);
    f[2].drive(50);
    check_eq!(f[1].car.borrow().km, 150);
    check_eq!(Rc::strong_count(&f[0].car), 3);
    cm::done();
}
```
- **L8** `borrow_mut` allows changing although `self` is only `&self`; the rule is checked while running.
- **L13–L14** *One* car, and further owners through `Rc::clone`. The starter gave everybody a car of their own.
:::

:::exercise 53. Count in parallel ★★
Count the primes below `n` with 4 threads, using `thread::scope`.
```rust starter
fn is_prime(n: u32) -> bool {
    n >= 2 && (2..).take_while(|d| d * d <= n).all(|d| n % d != 0)
}

fn primes(n: u32) -> usize {
    0
}
```
```rust solution
fn is_prime(n: u32) -> bool {
    n >= 2 && (2..).take_while(|d| d * d <= n).all(|d| n % d != 0)
}

fn primes(n: u32) -> usize {
    std::thread::scope(|s| {
        let parts: Vec<_> = (0..4)
            .map(|t| s.spawn(move || (t..n).step_by(4).filter(|&x| is_prime(x)).count()))
            .collect();
        parts.into_iter().map(|h| h.join().unwrap()).sum()
    })
}
```
```rust tests
fn main() {
    check_eq!(primes(100), 25);
    check_eq!(primes(10_000), 1229);
    check_eq!(primes(2), 0);
    cm::done();
}
```
- **L8** Thread `t` takes the numbers `t`, `t+4`, `t+8` …: so each gets small and large ones, and all are busy about equally long.
- **L9** Important: *first* start all of them, *then* wait. Without this `collect`, one thread after the other would run.
- **L10** Add up the partial results.
:::

:::exercise 54. Bank with a Mutex ★★★
Transfer between two accounts from many threads. Never into the red, and no deadlock.
```rust starter
use std::sync::Mutex;

struct Bank { accounts: Vec<Mutex<i64>> }

impl Bank {
    fn transfer(&self, from: usize, to: usize, amount: i64) -> bool {
        false
    }
    fn total(&self) -> i64 { self.accounts.iter().map(|a| *a.lock().unwrap()).sum() }
}
```
```rust solution
use std::sync::Mutex;

struct Bank { accounts: Vec<Mutex<i64>> }

impl Bank {
    fn transfer(&self, from: usize, to: usize, amount: i64) -> bool {
        if from == to { return true; }
        let (lo, hi) = (from.min(to), from.max(to));
        let mut a = self.accounts[lo].lock().unwrap();
        let mut b = self.accounts[hi].lock().unwrap();
        let (src, dst) = if from == lo { (&mut *a, &mut *b) } else { (&mut *b, &mut *a) };
        if *src < amount { return false; }
        *src -= amount;
        *dst += amount;
        true
    }
    fn total(&self) -> i64 { self.accounts.iter().map(|a| *a.lock().unwrap()).sum() }
}
```
```rust tests
fn main() {
    let b = Bank { accounts: vec![Mutex::new(100), Mutex::new(100)] };
    check!(b.transfer(0, 1, 30));
    check!(!b.transfer(0, 1, 71));
    check!(b.transfer(0, 0, 5));
    std::thread::scope(|s| {
        for t in 0..4 {
            let b = &b;
            s.spawn(move || for i in 0..500 { b.transfer((t + i) % 2, (t + i + 1) % 2, 7); });
        }
    });
    check_eq!(b.total(), 200);
    check!(b.accounts.iter().all(|a| *a.lock().unwrap() >= 0));
    cm::done();
}
```
- **L7** The same account twice would lock itself for ever.
- **L8–L10** Always lock in the same order: the smaller number first. Otherwise two threads could each hold one lock and wait for the other's: a deadlock.
- **L12** The check happens while both locks are held, so nobody can come in between.
:::
