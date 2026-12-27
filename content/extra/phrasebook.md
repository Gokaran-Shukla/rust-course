You already speak another language? Then this is the quickest way in: on the left what you know, on the right how Rust says it. Read only your own part, and *What's really different* at the end.

## From Python

| Python | Rust |
|---|---|
| `x = 5` | `let mut x = 5;` (without `mut` it can't be changed) |
| `print(f"{x} {y:.2f}")` | `println!("{x} {y:.2}");` |
| `def f(a, b=1): return a + b` | `fn f(a: i32, b: i32) -> i32 { a + b }` (no default values) |
| `[1, 2, 3]`, `a.append(4)`, `len(a)` | `vec![1, 2, 3]`, `a.push(4)`, `a.len()` |
| `a[-1]` | `a.last()` → `Option` |
| `a[1:3]` | `&a[1..3]` |
| `{"a": 1}`, `d.get("a", 0)` | `HashMap::from([("a", 1)])`, `d.get("a").copied().unwrap_or(0)` |
| `for i in range(10):` | `for i in 0..10 {` |
| `for i, x in enumerate(a):` | `for (i, x) in a.iter().enumerate() {` |
| `for x, y in zip(a, b):` | `for (x, y) in a.iter().zip(&b) {` |
| `[x * 2 for x in a if x > 0]` | `a.iter().filter(\|x\| **x > 0).map(\|x\| x * 2).collect::<Vec<_>>()` |
| `sum(a)`, `max(a)` | `a.iter().sum::<i32>()`, `a.iter().max()` → `Option` |
| `x is None` | `x.is_none()`, or `match` |
| `try: … except E as e:` | `match f() { Ok(v) => …, Err(e) => … }` |
| `raise ValueError("…")` | `return Err("…".into());` |
| `with open(p) as f: t = f.read()` | `let t = std::fs::read_to_string(p)?;` |
| `lambda x: x + 1` | `\|x\| x + 1` |
| `class Dog: def __init__(self, n)` | `struct Dog { … }` + `impl Dog { fn new(n: …) -> Self { … } }` |
| `__str__`, `__eq__`, `__add__` | the traits `Display`, `PartialEq`, `Add` |
| `pip install x`, `requirements.txt` | `cargo add x`, `Cargo.toml` |
| `b = a` (both the same list!) | `let b = a;` **moves**: `a` is gone. `let b = &a;` looks, `a.clone()` copies |

The same program, twice:

```python
def word_lengths(text):
    result = {}
    for w in text.lower().split():
        result.setdefault(len(w), []).append(w)
    return result

for n, words in sorted(word_lengths("the quick brown fox").items()):
    print(n, words)
```

```rust
use std::collections::BTreeMap;

fn word_lengths(text: &str) -> BTreeMap<usize, Vec<String>> {
    let mut result: BTreeMap<usize, Vec<String>> = BTreeMap::new();
    for w in text.to_lowercase().split_whitespace() {
        result.entry(w.len()).or_default().push(w.to_string());
    }
    result
}

fn main() {
    for (n, words) in word_lengths("the quick brown fox") {
        println!("{n} {words:?}");
    }
}
```

**What will annoy you at first:** types in every function, and the compiler that says no. **What you get for it:** 10 to 100 times the speed, no errors in the middle of the night because a name was misspelt, and real threads.

## From C and C++

| C / C++ | Rust |
|---|---|
| `const int x = 5;` / `int x = 5;` | `let x = 5;` / `let mut x = 5;` |
| `int`, `long long`, `size_t`, `double`, `uint8_t` | `i32`, `i64`, `usize`, `f64`, `u8` |
| `const T&`, `T&`, `T*` | `&T`, `&mut T`, `*mut T` (only in `unsafe`) |
| `std::string`, `std::string_view` | `String`, `&str` |
| `std::vector<T>`, `std::span<T>` | `Vec<T>`, `&[T]` |
| `std::unique_ptr<T>` | `Box<T>` |
| `std::shared_ptr<T>`, `weak_ptr` | `Arc<T>` (or `Rc<T>` within one thread), `Weak<T>` |
| `std::optional`, `std::expected`, `std::variant` | `Option`, `Result`, `enum` |
| `nullptr` | doesn't exist: `Option<&T>`, of the same size as a pointer |
| `std::move(x)` | `x`: moving is normal, and the old name can't be used any more |
| copy constructor | nothing is copied secretly: `.clone()` is visible |
| destructor | `impl Drop for T` |
| `template<typename T>` + concepts | `<T: Trait>`: errors appear at the definition, not deep inside |
| virtual functions | `dyn Trait`: the table is in the pointer, not in the object |
| inheritance | traits + composition |
| `#include`, header files | `mod`, `use`; no headers |
| exceptions | `Result` and `?` |
| `std::mutex` beside the data | `Mutex<T>` *contains* the data: no access without a lock |
| CMake, vcpkg, clang-format, gtest | `cargo` |
| undefined behaviour | in safe Rust there's none |

```cpp
// compiles, and is wrong: push_back may move the elements
std::vector<int> v{1, 2, 3};
int& first = v[0];
v.push_back(4);
std::cout << first;
```

```rust error E0502
fn main() {
    let mut v = vec![1, 2, 3];
    let first = &v[0];
    v.push(4);
    println!("{first}");
}
```

**What will annoy you:** graphs and lists with pointers in both directions. Use indices into a `Vec` (Module 17). **What you get:** the mistakes for which one needs sanitisers and long nights are compile errors.

## From Java, C# or Kotlin

| Java | Rust |
|---|---|
| `final var x = 5;` | `let x = 5;` |
| `class`, constructor | `struct` + `impl`, by convention `fn new(…) -> Self` |
| `interface` | `trait` |
| `extends` | doesn't exist: put the other struct inside, and share behaviour through traits |
| `null`, `Optional<T>` | `Option<T>`, and nothing else |
| `throws`, `try`/`catch` | `Result<T, E>`, `?`, `match` |
| `List<T>`, `Map<K, V>` | `Vec<T>`, `HashMap<K, V>` |
| `list.stream().filter(…).map(…).toList()` | `list.iter().filter(…).map(…).collect()` |
| `switch` with patterns, `sealed` | `match`, `enum` |
| `record Point(int x, int y)` | `#[derive(Debug, Clone, PartialEq)] struct Point { x: i32, y: i32 }` |
| `toString`, `equals`, `hashCode`, `compareTo` | `Display`, `PartialEq`, `Hash`, `Ord` |
| garbage collector | ownership: freed at the closing brace |
| `synchronized` | `Mutex<T>` |
| `CompletableFuture`, `async` | `async`/`await` with a runtime such as Tokio |
| Maven, Gradle | `cargo` |

**What will annoy you:** no inheritance, and references that end. **What you get:** programs that start at once, use a tenth of the memory, and never pause to collect garbage.

## From JavaScript or TypeScript

| JavaScript / TypeScript | Rust |
|---|---|
| `const` / `let` | `let` / `let mut` |
| `number` | `f64`, or `i32`, `u64`, … for whole numbers |
| `` `hi ${name}` `` | `format!("hi {name}")` |
| `a.map(x => x * 2)` | `a.iter().map(\|x\| x * 2).collect::<Vec<_>>()` (nothing happens until you collect) |
| `a?.b ?? 0` | `a.map(\|a\| a.b).unwrap_or(0)` |
| `type Shape = {kind: "circle", r: number} \| …` | `enum Shape { Circle { r: f64 }, … }` |
| `throw`, `try`/`catch` | `Result`, `?` |
| `await fetch(…)` | `reqwest::get(…).await?` |
| `JSON.parse(s)` | `serde_json::from_str::<T>(&s)?`: checked against your type |
| `npm install`, `package.json` | `cargo add`, `Cargo.toml` |
| in the browser | compile to WebAssembly |

## What's really different

1. **One owner.** `let b = a;` gives the value away. ([Lesson 7](start/07-ownership.html), [Module 5](modules/05-ownership.html))
2. **Many look, or one changes.** ([Lesson 8](start/08-borrowing.html), [Module 6](modules/06-borrowing-and-references.html))
3. **No null, no exceptions.** Whatever can be missing or fail says so in its type. ([Module 10](modules/10-error-handling.html))
4. **No inheritance.** Traits describe what something *can do*, not what it *is*. ([Module 13](modules/13-generics-and-traits.html))
5. **Everything is an expression**: `let x = if a { 1 } else { 2 };`
6. **Nothing expensive happens secretly.** Copying, allocating, locking: you can see it in the text.

**The best advice for people with experience:** don't write your old language in Rust. If you fight the compiler for more than half an hour, the design is usually the problem, not the syntax: ask "who owns this?", and the answer often makes the program simpler.
