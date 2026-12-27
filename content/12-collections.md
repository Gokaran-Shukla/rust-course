---
title: ★ Collections
part: Part II · Ownership and Memory
focus: ★★★ Essential
time: 12 h
summary: The standard library's data structures and their costs. Vec in depth - growth, capacity and amortised O(1) pushes, and the operations that are secretly O(n); VecDeque as a ring buffer; HashMap and HashSet - hashing, the entry API, borrowed lookups and unspecified order; BTreeMap and BTreeSet for ordered data and range queries; BinaryHeap as a priority queue; and how to choose. Project: a stock-exchange limit order book with a matching engine.
tag: Vec, HashMap and friends: which one to pick, and what each operation costs.
first: 1,2,4,5
---

Choosing the right collection is the biggest single performance decision in most programs. The standard library offers a small, excellent set. All of them **own** their elements — dropping the collection drops everything in it — and all of them store their elements on the heap.

| Collection | Is | Use for |
|---|---|---|
| `Vec<T>` | growable array | the default: lists, stacks, buffers |
| `VecDeque<T>` | ring buffer | queues, sliding windows |
| `HashMap<K, V>` / `HashSet<T>` | hash table | lookup by key, membership, counting |
| `BTreeMap<K, V>` / `BTreeSet<T>` | B-tree, sorted | ordered iteration, range queries, nearest key |
| `BinaryHeap<T>` | binary max-heap | priority queues, top-k |
| `LinkedList<T>` | doubly linked list | almost never (Module 17 explains why) |

:::start
plain: A list, a phone book, a pile and a queue at a counter all store things, but each is quick at something different. Picking the right one is often the easiest way to make a program fast.
can: choose a collection for a task
can: use the `entry` API to count and group
can: state the cost of the common operations
words: vector, capacity, amortised, hash map, hash function, B-tree, hash set, priority queue, iterator invalidation
:::

## 12.1 Vec in depth

A `Vec<T>` is a pointer to a heap buffer, a length and a capacity. When a `push` finds `len == capacity`, the vector allocates a buffer roughly **twice** as large, moves the elements over and frees the old one. Doubling makes pushes **amortised O(1)**: a vector built from n pushes copies fewer than 2n elements in total.

:::mem A Vec grows by reallocating: the old buffer is freed and the elements move
```rust
fn main() {
    let mut v = Vec::with_capacity(2);
    v.push(10);
    v.push(20);
    v.push(30);
}
```
@ 2 | an empty Vec with room for 2 elements
stack main
  v : Vec<i32> = ptr->#b1 | len=0 | cap=2 *
heap
  #b1 : [i32; 2] = ? | ?
@ 4 | two pushes fill the buffer
stack main
  v : Vec<i32> = ptr->#b1 | len=2 | cap=2 *
heap
  #b1 : [i32; 2] = 10 | 20 *
@ 5 | the third push needs more room: a 4-element buffer is allocated, the elements are copied, the old buffer freed
stack main
  v : Vec<i32> = ptr->#b2 | len=3 | cap=4 *
heap
  #b1 (freed) : [i32; 2] = ? | ?
  #b2 : [i32; 4] = 10 | 20 | 30 | ? *
:::

```rust
fn main() {
    let mut v: Vec<u32> = Vec::new();               // no allocation yet
    let mut last_cap = 0;
    for i in 0..100 {
        v.push(i);
        if v.capacity() != last_cap {
            print!("{} ", v.capacity());            // watch the capacity jump
            last_cap = v.capacity();
        }
    }
    println!();

    let mut w = vec![5, 1, 4, 1, 5, 9, 2, 6];
    w.sort_unstable();                               // in place, no allocation
    w.dedup();                                       // remove consecutive duplicates
    w.retain(|&x| x != 4);                           // keep only what passes
    w.insert(0, 100);                                // O(n): shifts everything right
    let removed = w.remove(1);                       // O(n): shifts everything left
    let drained: Vec<i32> = w.drain(..2).collect();  // remove a range, getting the items
    w.extend([7, 8, 9]);
    w.truncate(4);
    println!("{w:?} removed {removed} drained {drained:?}");
    println!("{:?} {:?}", w.binary_search(&6), w.iter().position(|&x| x == 9));
    w.clear();                                       // len 0, capacity kept
    w.shrink_to_fit();                               // give memory back
    println!("len {} cap {}", w.len(), w.capacity());
}
```

| Operation | Cost |
|---|---|
| `push`, `pop`, `v[i]`, `last` | O(1) (push amortised) |
| `insert(i, x)`, `remove(i)` | O(n − i): elements after `i` shift |
| `swap_remove(i)` | O(1): the last element fills the gap (order changes) |
| `contains`, `position` | O(n) linear scan |
| `binary_search` | O(log n), on sorted data |
| `sort` (stable), `sort_unstable` | O(n log n) |
| `retain`, `dedup`, `extend` | O(n) |

Tip: when the final size is known, `Vec::with_capacity(n)` (or `reserve`) avoids every reallocation.

:::quiz single
Why is `Vec::push` described as *amortised* O(1)?
- [ ] It's always O(1)
- [x] Occasionally a push is O(n) (when the buffer is reallocated), but doubling makes the average cost per push constant
- [ ] It's O(log n)
- [ ] The CPU caches the result
> With capacities 1, 2, 4, 8 … n, the total number of element copies is 1 + 2 + 4 + … < 2n.
:::

:::quiz multi
Which operations on a 1 000 000-element `Vec` are O(1)?
- [x] `v.pop()`
- [x] `v.swap_remove(0)`
- [ ] `v.remove(0)`
- [ ] `v.insert(0, x)`
> `remove(0)` and `insert(0, …)` move almost a million elements each. For a queue, use `VecDeque`.
:::

:::exercise Merge two sorted vectors
Write `fn merge(a: &[i32], b: &[i32]) -> Vec<i32>` that merges two sorted slices into one sorted `Vec` in O(n + m), allocating the result once with `Vec::with_capacity`. Walk both inputs with two indices; when one runs out, append the rest of the other with `extend_from_slice`.
```rust starter
fn merge(a: &[i32], b: &[i32]) -> Vec<i32> {
    let mut out = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i] < b[j] {
            out.push(a[i]);
            i += 1;
        } else {
            out.push(b[j]);
            j += 1;
        }
    }
    out
}
```
```rust solution
fn merge(a: &[i32], b: &[i32]) -> Vec<i32> {
    let mut out = Vec::with_capacity(a.len() + b.len());
    let (mut i, mut j) = (0, 0);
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
    check_eq!(merge(&[], &[1, 2]), vec![1, 2]);
    check_eq!(merge(&[5, 5], &[5]), vec![5, 5, 5]);
    let big: Vec<i32> = (0..1000).collect();
    let m = merge(&big, &big);
    check_eq!(m.len(), 2000);
    check!(m.windows(2).all(|w| w[0] <= w[1]));
    check!(m.capacity() >= 2000);
    cm::done();
}
```
- **L2** One allocation of exactly the right size: no reallocation during the merge.
- **L5** `<=` takes from `a` on ties, which keeps the merge **stable** (equal elements keep their relative order) — that matters when sorting records by a key.
- **L13–L14** When one input is exhausted, the rest of the other is already sorted: copy it in one go. The starter stopped at the end of the shorter input and silently lost the tail of the other.
:::

## 12.2 VecDeque: a double-ended queue

`VecDeque<T>` is a **ring buffer**: a `Vec`-like buffer plus a start index, with elements allowed to wrap around the end (like the ring buffer in Module 8, but growable). Pushing and popping at **both** ends is O(1).

```rust
use std::collections::VecDeque;

fn main() {
    let mut q: VecDeque<&str> = VecDeque::new();
    q.push_back("first");
    q.push_back("second");
    q.push_front("urgent");          // jumps the queue
    while let Some(job) = q.pop_front() {
        println!("processing {job}");
    }

    // A fixed-size history: keep only the last 3 items
    let mut history = VecDeque::with_capacity(3);
    for cmd in ["ls", "cd src", "cargo build", "cargo test", "git status"] {
        if history.len() == 3 {
            history.pop_front();
        }
        history.push_back(cmd);
    }
    println!("{history:?}, newest {:?}", history.back());
    let (front, back) = history.as_slices();   // the two contiguous parts of the ring
    println!("{front:?} {back:?}");
}
```

:::quiz single
Which structure gives O(1) `push_back` **and** O(1) `pop_front`?
- [ ] `Vec`
- [x] `VecDeque`
- [ ] `BTreeSet`
- [ ] `BinaryHeap`
> A `Vec` can only pop cheaply from the back.
:::

:::quiz multi
Which statements about `VecDeque` are true?
- [x] Its elements may wrap around the end of the buffer
- [x] `as_slices()` returns up to two slices covering all elements
- [x] It supports indexing with `q[i]`
- [ ] Its elements are always in one contiguous slice
> `make_contiguous()` rearranges the buffer when you need a single slice.
:::

:::exercise Sliding window maximum
Write `fn window_max(v: &[i32], k: usize) -> Vec<i32>` returning the maximum of every window of length `k` (for `k` ≥ 1), in O(n) total. Keep a `VecDeque<usize>` of **indices** whose values are in decreasing order: before pushing index `i`, pop from the back every index whose value is ≤ `v[i]` (it can never be a maximum again); pop from the front an index that has slid out of the window; the front is then the current maximum.
```rust starter
use std::collections::VecDeque;

fn window_max(v: &[i32], k: usize) -> Vec<i32> {
    let mut dq: VecDeque<usize> = VecDeque::new();
    let mut out = Vec::new();
    for i in 0..v.len() {
        while let Some(&f) = dq.front() {
            if v[f] <= v[i] { dq.pop_front(); } else { break; }
        }
        dq.push_back(i);
        if i + 1 >= k {
            out.push(v[*dq.front().unwrap()]);
        }
    }
    out
}
```
```rust solution
use std::collections::VecDeque;

fn window_max(v: &[i32], k: usize) -> Vec<i32> {
    let mut dq: VecDeque<usize> = VecDeque::new();
    let mut out = Vec::with_capacity(v.len().saturating_sub(k) + 1);
    for i in 0..v.len() {
        while let Some(&b) = dq.back() {
            if v[b] <= v[i] { dq.pop_back(); } else { break; }
        }
        dq.push_back(i);
        if let Some(&f) = dq.front() {
            if f + k <= i {
                dq.pop_front();
            }
        }
        if i + 1 >= k {
            out.push(v[dq[0]]);
        }
    }
    out
}
```
```rust tests
fn brute(v: &[i32], k: usize) -> Vec<i32> { v.windows(k).map(|w| *w.iter().max().unwrap()).collect() }

fn main() {
    let v = [1, 3, -1, -3, 5, 3, 6, 7];
    check_eq!(window_max(&v, 3), vec![3, 3, 5, 5, 6, 7]);
    check_eq!(window_max(&[9, 8, 7, 6, 5], 2), vec![9, 8, 7, 6]);
    check_eq!(window_max(&[4, 2], 5), Vec::<i32>::new());
    let long: Vec<i32> = (0..500).map(|i| (i * 7919 % 101) as i32 - 50).collect();
    check_eq!(window_max(&long, 17), brute(&long, 17));
    cm::done();
}
```
- **L7–L9** Remove from the **back** all smaller-or-equal values: they're older than `v[i]` and not larger, so they can never be a window's maximum again. The deque's values stay in decreasing order. The starter removed from the front, destroying that invariant.
- **L11–L15** The front index leaves the window once it's `k` or more positions behind `i`. The starter never expired old indices, so for the descending input it reported 9 for every window.
- **L16–L18** The front holds the maximum of the current window. Each index is pushed and popped at most once: O(n) overall.
:::

## 12.3 HashMap and HashSet

A `HashMap<K, V>` stores key-value pairs in a **hash table**: a hash function turns each key into a number that picks a slot, so lookups, inserts and removals are **O(1) on average**. Keys must implement `Eq` and `Hash` (derive both for your own types). The standard map uses **SipHash-1-3**, a hash function resistant to attackers who craft keys that all collide; for trusted keys, faster hashers (like the `rustc-hash` or `ahash` crates) can be plugged in.

```rust
use std::collections::{HashMap, HashSet};

fn main() {
    let mut stock: HashMap<String, u32> = HashMap::new();
    stock.insert("apple".to_string(), 3);
    stock.insert("pear".to_string(), 7);
    stock.insert("apple".to_string(), 5);            // replaces: returns Some(3)

    if let Some(n) = stock.get("pear") {             // look up a String key with a &str
        println!("pears: {n}");
    }
    *stock.get_mut("pear").unwrap() -= 1;

    // The entry API: one lookup to read-or-insert-then-modify
    let text = "the cat and the hat and the bat";
    let mut freq: HashMap<&str, usize> = HashMap::new();
    for w in text.split_whitespace() {
        *freq.entry(w).or_insert(0) += 1;
    }
    let mut pairs: Vec<_> = freq.iter().collect();   // iteration order is unspecified…
    pairs.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));   // …so sort for stable output
    println!("{pairs:?}");

    stock.entry("plum".into()).or_insert_with(|| 10);
    stock.entry("apple".into()).and_modify(|n| *n += 1).or_insert(1);
    println!("{} items, apple={:?}, kiwi={:?}", stock.len(), stock.get("apple"), stock.get("kiwi"));

    let a: HashSet<i32> = [1, 2, 3, 4].into_iter().collect();
    let b: HashSet<i32> = [3, 4, 5].into_iter().collect();
    let mut both: Vec<_> = a.intersection(&b).collect();
    both.sort();
    let mut either: Vec<_> = a.union(&b).collect();
    either.sort();
    println!("both {both:?} either {either:?} only-a {}", a.difference(&b).count());
}
```

Things to know:

- **Iteration order is unspecified** and differs between runs (the hasher is randomly seeded). Sort or use a `BTreeMap` when order matters.
- `get` takes a **borrowed** form of the key: a `HashMap<String, V>` can be queried with a `&str`, without allocating a `String`.
- `insert` **moves** the key and value into the map; `get` returns `Option<&V>`.
- **The entry API** (`entry(k).or_insert(v)`, `or_insert_with`, `or_default`, `and_modify`) does "find or create" with a single hash lookup, and avoids the borrow-checker trouble of `if !map.contains_key(k) { map.insert(k, …) }`.
- A `HashSet<T>` is a `HashMap<T, ()>`: fast membership tests, plus set operations.

:::quiz single
Why does `freq.iter()` print the words in a different order on each run?
- [ ] HashMap sorts by value
- [x] The iteration order of a hash table depends on the hashes, and the standard hasher is randomly seeded per process
- [ ] It's a bug
- [ ] HashMap stores entries in insertion order
> If insertion order matters, use a `Vec` of pairs or the `indexmap` crate; for sorted order, a `BTreeMap`.
:::

:::quiz multi
Which statements about `HashMap<String, u32>` are true?
- [x] `map.get("key")` works without creating a `String`
- [x] `*map.entry(k).or_insert(0) += 1` counts occurrences with one lookup per key
- [x] Keys must implement `Eq` and `Hash`
- [ ] Keys are stored in sorted order
> `f64` can't be a key directly: it implements neither `Eq` nor `Hash`.
:::

:::exercise Group anagrams
Write `fn group_anagrams<'a>(words: &[&'a str]) -> Vec<Vec<&'a str>>` that groups words that are anagrams of each other (same letters, in any order, case-insensitive). Use a `HashMap` keyed by the word's letters, lower-cased and sorted. For deterministic output, sort each group alphabetically and sort the groups by their first word.
```rust starter
use std::collections::HashMap;

fn group_anagrams<'a>(words: &[&'a str]) -> Vec<Vec<&'a str>> {
    let mut groups: HashMap<usize, Vec<&'a str>> = HashMap::new();
    for &w in words {
        groups.entry(w.len()).or_default().push(w);
    }
    groups.into_values().collect()
}
```
```rust solution
use std::collections::HashMap;

fn group_anagrams<'a>(words: &[&'a str]) -> Vec<Vec<&'a str>> {
    let mut groups: HashMap<Vec<char>, Vec<&'a str>> = HashMap::new();
    for &w in words {
        let mut key: Vec<char> = w.to_lowercase().chars().collect();
        key.sort_unstable();
        groups.entry(key).or_default().push(w);
    }
    let mut out: Vec<Vec<&'a str>> = groups.into_values().collect();
    for g in &mut out {
        g.sort_unstable();
    }
    out.sort_unstable_by(|a, b| a[0].cmp(b[0]));
    out
}
```
```rust tests
fn main() {
    let words = ["listen", "enlist", "google", "Silent", "inlets", "banana", "gooegl"];
    check_eq!(group_anagrams(&words), vec![
        vec!["Silent", "enlist", "inlets", "listen"],
        vec!["banana"],
        vec!["gooegl", "google"],
    ]);
    check_eq!(group_anagrams(&[]), Vec::<Vec<&str>>::new());
    check_eq!(group_anagrams(&["ab", "ba", "ab"]), vec![vec!["ab", "ab", "ba"]]);
    cm::done();
}
```
- **L4** The key is the **sorted letters**: all anagrams share it. `Vec<char>` implements `Hash` and `Eq`, so it works as a key. The starter grouped by length, putting `"banana"` with `"google"`.
- **L6–L7** Lower-case first, so `"Silent"` joins the `listen` group; then sort the characters.
- **L8** `or_default()` inserts an empty `Vec` the first time a key is seen. The `&'a str`s are copied into the groups; the words themselves stay where they are.
- **L10–L14** `into_values()` consumes the map; then sort within and across groups, because hash-map order is unspecified. Uppercase letters sort before lowercase in Unicode order, so `"Silent"` comes first.
:::

## 12.4 BTreeMap and BTreeSet

A `BTreeMap<K, V>` keeps its keys **sorted** (keys need `Ord`). Operations are O(log n), and it's cache-friendly: each tree node holds up to 11 keys in a small array, so a lookup touches few memory locations. Choose it over `HashMap` when you need:

- iteration in key order, deterministically;
- **range queries**: all keys between two values, the first key ≥ x, the last key < y;
- the smallest or largest key (`first_key_value`, `last_key_value`, `pop_first`, `pop_last`).

```rust
use std::collections::{BTreeMap, BTreeSet};

fn main() {
    let mut temps: BTreeMap<u32, f64> = BTreeMap::new();     // hour -> temperature
    for (h, t) in [(6, 11.5), (9, 15.0), (12, 21.5), (15, 23.0), (18, 18.5), (21, 13.0)] {
        temps.insert(h, t);
    }
    for (h, t) in &temps {                                     // always in hour order
        print!("{h}h={t} ");
    }
    println!();
    let afternoon: Vec<_> = temps.range(12..=18).collect();
    println!("afternoon {afternoon:?}");
    let next_after_10 = temps.range(10..).next();
    let last_before_10 = temps.range(..10).next_back();
    println!("after 10h: {next_after_10:?}, before 10h: {last_before_10:?}");
    println!("first {:?} last {:?}", temps.first_key_value(), temps.last_key_value());

    let mut seen: BTreeSet<char> = "mississippi".chars().collect();
    println!("{seen:?}");                                      // sorted, deduplicated
    seen.retain(|&c| c != 'i');
    println!("{seen:?} smallest {:?}", seen.first());
}
```

:::quiz single
Which query is a `BTreeMap` good at and a `HashMap` bad at?
- [ ] Inserting a key
- [ ] Checking whether a key exists
- [x] Finding all keys between 100 and 200
- [ ] Counting entries
> A hash map would have to scan every entry; a B-tree walks straight to 100 and iterates in order.
:::

:::quiz multi
Which statements about `BTreeMap` are true?
- [x] Iteration is always in ascending key order
- [x] Keys must implement `Ord`
- [x] `map.range(a..b).next_back()` gives the largest key below `b` that is at least `a`
- [ ] Lookups are O(1)
> Lookups are O(log n), with a small constant thanks to wide nodes.
:::

:::exercise Query an event log
A log maps timestamps (seconds) to event names: `BTreeMap<u64, String>`. Write `fn between(log: &BTreeMap<u64, String>, from: u64, to: u64) -> Vec<&str>` returning the events with `from <= t < to` in time order, and `fn latest_before(log: &BTreeMap<u64, String>, t: u64) -> Option<(u64, &str)>` returning the last event strictly before `t`. Use `range`, without scanning the whole map.
```rust starter
use std::collections::BTreeMap;

fn between(log: &BTreeMap<u64, String>, from: u64, to: u64) -> Vec<&str> {
    log.range(from..=to).map(|(_, e)| e.as_str()).collect()
}

fn latest_before(log: &BTreeMap<u64, String>, t: u64) -> Option<(u64, &str)> {
    log.range(..t).next().map(|(&k, e)| (k, e.as_str()))
}
```
```rust solution
use std::collections::BTreeMap;

fn between(log: &BTreeMap<u64, String>, from: u64, to: u64) -> Vec<&str> {
    if from >= to {
        return Vec::new();
    }
    log.range(from..to).map(|(_, e)| e.as_str()).collect()
}

fn latest_before(log: &BTreeMap<u64, String>, t: u64) -> Option<(u64, &str)> {
    log.range(..t).next_back().map(|(&k, e)| (k, e.as_str()))
}
```
```rust tests
fn main() {
    let mut log = BTreeMap::new();
    for (t, e) in [(10, "boot"), (25, "login"), (40, "build"), (55, "test"), (70, "deploy")] {
        log.insert(t, e.to_string());
    }
    check_eq!(between(&log, 20, 55), vec!["login", "build"]);
    check_eq!(between(&log, 0, 11), vec!["boot"]);
    check_eq!(between(&log, 60, 50), Vec::<&str>::new());
    check_eq!(latest_before(&log, 55), Some((40, "build")));
    check_eq!(latest_before(&log, 10), None);
    check_eq!(latest_before(&log, 1000), Some((70, "deploy")));
    cm::done();
}
```
- **L4–L6** `range(a..b)` **panics** if `a > b` (and for an empty-but-inverted range), so handle that case explicitly.
- **L7** A half-open range, matching the specification `from <= t < to`. The starter's `..=` also included the event at exactly `to`.
- **L11** The latest event before `t` is the **last** element of `range(..t)`; `next_back()` gets it in O(log n). The starter took `next()`, the earliest event in the log.
:::

## 12.5 BinaryHeap and choosing a collection

A `BinaryHeap<T>` is a **max-heap** stored in a `Vec`: `push` and `pop` are O(log n), and `peek` returns the largest element in O(1). It's the standard priority queue. For a min-heap, wrap elements in `std::cmp::Reverse`.

```rust
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn main() {
    let mut tasks = BinaryHeap::new();
    tasks.push((2, "write docs"));          // tuples compare by the first field first
    tasks.push((9, "fix outage"));
    tasks.push((5, "review PR"));
    while let Some((prio, task)) = tasks.pop() {
        println!("{prio}: {task}");          // highest priority first
    }

    let mut mins = BinaryHeap::new();
    for x in [7, 3, 9, 1, 4] {
        mins.push(Reverse(x));               // reversed ordering: a min-heap
    }
    let Reverse(smallest) = mins.peek().copied().unwrap();
    println!("smallest {smallest}, sorted {:?}", mins.into_sorted_vec().into_iter().map(|Reverse(x)| x).collect::<Vec<_>>());
}
```

How to choose:

| You need | Use |
|---|---|
| a list, a stack, a buffer, the default | `Vec` |
| a FIFO queue, or both ends | `VecDeque` |
| lookup by key, counting, deduplication, no ordering | `HashMap` / `HashSet` |
| sorted iteration, ranges, min/max key | `BTreeMap` / `BTreeSet` |
| repeatedly take the largest/smallest | `BinaryHeap` |
| a fixed small set of keys | an array or `Vec` of pairs (faster than hashing for a handful) |

:::quiz single
How do you turn `BinaryHeap<u32>` into a min-heap?
- [ ] `BinaryHeap::new_min()`
- [x] Push `Reverse(x)` values
- [ ] Sort it after every push
- [ ] It's already a min-heap
> `Reverse<T>` inverts `T`'s ordering, so the largest `Reverse` holds the smallest value.
:::

:::quiz multi
Which statements about `BinaryHeap` are true?
- [x] `peek` is O(1)
- [x] `push` and `pop` are O(log n)
- [ ] Iterating over it yields elements in sorted order
- [x] `into_sorted_vec` returns the elements in ascending order
> Plain iteration visits the internal array order, which is only partially ordered.
:::

:::exercise The k smallest values
Write `fn k_smallest(v: &[i32], k: usize) -> Vec<i32>` returning the `k` smallest values in ascending order (all of them if `k >= v.len()`), using O(n log k) time and O(k) extra memory: keep a **max-heap** of at most `k` values; for each new value, push it and, if the heap grows beyond `k`, pop the largest. At the end, `into_sorted_vec()`.
```rust starter
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn k_smallest(v: &[i32], k: usize) -> Vec<i32> {
    let mut heap = BinaryHeap::new();
    for &x in v {
        heap.push(Reverse(x));
        if heap.len() > k {
            heap.pop();
        }
    }
    heap.into_iter().map(|Reverse(x)| x).collect()
}
```
```rust solution
use std::collections::BinaryHeap;

fn k_smallest(v: &[i32], k: usize) -> Vec<i32> {
    if k == 0 {
        return Vec::new();
    }
    let mut heap = BinaryHeap::with_capacity(k + 1);
    for &x in v {
        heap.push(x);
        if heap.len() > k {
            heap.pop();
        }
    }
    heap.into_sorted_vec()
}
```
```rust tests
fn main() {
    check_eq!(k_smallest(&[7, 2, 9, 4, 1, 8], 3), vec![1, 2, 4]);
    check_eq!(k_smallest(&[5, 5, 1], 2), vec![1, 5]);
    check_eq!(k_smallest(&[3, 1], 10), vec![1, 3]);
    check_eq!(k_smallest(&[3, 1], 0), Vec::<i32>::new());
    let big: Vec<i32> = (0..1000).rev().collect();
    check_eq!(k_smallest(&big, 4), vec![0, 1, 2, 3]);
    cm::done();
}
```
- **L4–L6** With `k == 0` nothing is kept.
- **L7–L13** A **max**-heap of the k smallest values seen so far: whenever it grows past `k`, `pop` throws away the largest, which can't be among the k smallest. The starter used `Reverse` (a min-heap), so `pop` threw away the **smallest** values and it computed the k largest instead.
- **L14** `into_sorted_vec` returns ascending order; the starter's plain iteration returned the heap's internal order.
:::

## 12.6 Your own type as a key

A `HashMap` key needs `Eq` and `Hash`, a `BTreeMap` key needs `Ord`. Deriving is usually right:

```rust
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct Cell { x: i32, y: i32 }

fn main() {
    let mut visits: HashMap<Cell, u32> = HashMap::new();
    for step in [(0, 0), (1, 0), (0, 0)] {
        *visits.entry(Cell { x: step.0, y: step.1 }).or_default() += 1;
    }
    println!("{:?}", visits[&Cell { x: 0, y: 0 }]);
}
```

There's one law: **if two keys are equal, their hashes must be equal.** A map finds the bucket by hash first and compares only inside that bucket. Break the law and a key you've stored can't be found again. So if you write `PartialEq` by hand, write `Hash` by hand too, over the same data:

```rust
use std::collections::HashSet;
use std::hash::{Hash, Hasher};

#[derive(Debug, Clone)]
struct Email(String);                       // equal without regard to case

impl PartialEq for Email {
    fn eq(&self, o: &Self) -> bool { self.0.eq_ignore_ascii_case(&o.0) }
}
impl Eq for Email {}
impl Hash for Email {
    fn hash<H: Hasher>(&self, state: &mut H) {
        for b in self.0.bytes() { state.write_u8(b.to_ascii_lowercase()); }
        state.write_u8(0xff);               // marks the end, so ("ab","c") differs from ("a","bc")
    }
}

fn main() {
    let mut seen = HashSet::new();
    println!("{}", seen.insert(Email("Ada@Example.org".into())));
    println!("{}", seen.insert(Email("ada@example.org".into())));
}
```

**Floats can't be keys**, because NaN isn't equal to itself. Use an integer (a scaled value, or `to_bits` if you know what you're doing).

**Which hasher?** The standard one resists attackers who send keys chosen to collide. That costs time. For trusted small keys, a crate such as `rustc-hash` can be noticeably faster. Measure first (Module 19).

:::quiz single
You derive `Hash` but write a `PartialEq` that ignores case. What goes wrong?
- [ ] It doesn't compile
- [x] "Ada" and "ada" are equal but usually hash differently, so a lookup can miss
- [ ] All lookups become slow, but they stay correct
- [ ] Only `BTreeMap` is affected
> The compiler can't check the law. (Clippy warns about this combination.)
:::

:::exercise Undirected edges
In an undirected graph, the edge 1–2 is the same as 2–1. Make `Edge` behave like that as a key: implement `PartialEq` and `Hash` by hand so that the order of the ends doesn't matter.
:::hint Hint
Compare and hash the pair (smaller, larger).
:::
```rust starter
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct Edge(u32, u32);
```
```rust solution
use std::hash::{Hash, Hasher};

#[derive(Debug, Clone, Copy)]
struct Edge(u32, u32);

impl Edge {
    fn key(&self) -> (u32, u32) {
        (self.0.min(self.1), self.0.max(self.1))
    }
}

impl PartialEq for Edge {
    fn eq(&self, other: &Edge) -> bool {
        self.key() == other.key()
    }
}

impl Eq for Edge {}

impl Hash for Edge {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.key().hash(state);
    }
}
```
```rust tests
use std::collections::HashSet;
fn main() {
    check_eq!(Edge(1, 2), Edge(2, 1));
    check!(Edge(1, 2) != Edge(1, 3));
    let set: HashSet<Edge> = [Edge(1, 2), Edge(2, 1), Edge(3, 3), Edge(2, 3)].into_iter().collect();
    check_eq!(set.len(), 3);
    check!((0..50).all(|i| set.contains(&Edge(2, 1)) || i > 50));
    cm::done();
}
```
- **L6–L10** One function defines the normal form of an edge.
- **L14, L22** Equality and hash both use it, so they can never disagree.
- **L18** `Eq` has no methods. It's a promise that every value equals itself.
:::

## This module on one page

- Start with `Vec`. It wins surprisingly often, because its elements lie side by side.
- `HashMap` for lookups by key, `BTreeMap` when you need order or ranges.
- `VecDeque` for queues, `BinaryHeap` for "always the largest next".
- `entry(k).or_default()` counts and groups with one lookup.
- `HashMap` has no order, and its order differs between runs.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `v.remove(0)` in a loop | `VecDeque::pop_front` |
| `if m.contains_key(&k) { … m[&k] … }` | `if let Some(v) = m.get(&k)` |
| Relying on the order of a `HashMap` | `BTreeMap`, or sort the keys |

## Module project: a limit order book

**Goal.** Build the core of a stock exchange: a **limit order book** with a matching engine. Buy orders (bids) and sell orders (asks) rest in the book at their limit prices; an incoming order trades against the best opposite prices first and, at each price, against the oldest orders first (**price-time priority**). Whatever isn't filled rests in the book. Orders can be cancelled by id.

The data structures: each side is a `BTreeMap<price, VecDeque<Order>>` — sorted price levels, each a FIFO queue — and a `HashMap<id, (side, price)>` finds any order for cancellation without scanning. Prices are integers (cents), never floats.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::{BTreeMap, HashMap, VecDeque};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Side { Buy, Sell }

#[derive(Debug)]
struct Order { id: u64, qty: u64 }

#[derive(Debug)]
struct Trade { buy_id: u64, sell_id: u64, price: u64, qty: u64 }

#[derive(Default)]
struct Book {
    bids: BTreeMap<u64, VecDeque<Order>>,
    asks: BTreeMap<u64, VecDeque<Order>>,
    index: HashMap<u64, (Side, u64)>,
    next_id: u64,
}

impl Book {
    fn submit(&mut self, side: Side, price: u64, mut qty: u64) -> (u64, Vec<Trade>) {
        self.next_id += 1;
        let id = self.next_id;
        let mut trades = Vec::new();
        while qty > 0 {
            let best = match side {
                Side::Buy => self.asks.first_key_value().map(|(&p, _)| p).filter(|&p| p <= price),
                Side::Sell => self.bids.last_key_value().map(|(&p, _)| p).filter(|&p| p >= price),
            };
            let Some(level_price) = best else { break };
            let book_side = match side { Side::Buy => &mut self.asks, Side::Sell => &mut self.bids };
            let level = book_side.get_mut(&level_price).expect("level exists");
            while qty > 0 {
                let Some(resting) = level.front_mut() else { break };
                let fill = qty.min(resting.qty);
                qty -= fill;
                resting.qty -= fill;
                let (buy_id, sell_id) = match side { Side::Buy => (id, resting.id), Side::Sell => (resting.id, id) };
                trades.push(Trade { buy_id, sell_id, price: level_price, qty: fill });
                if resting.qty == 0 {
                    let done = level.pop_front().unwrap();
                    self.index.remove(&done.id);
                }
            }
            if level.is_empty() {
                book_side.remove(&level_price);
            }
        }
        if qty > 0 {
            let book_side = match side { Side::Buy => &mut self.bids, Side::Sell => &mut self.asks };
            book_side.entry(price).or_default().push_back(Order { id, qty });
            self.index.insert(id, (side, price));
        }
        (id, trades)
    }

    fn cancel(&mut self, id: u64) -> bool {
        let Some((side, price)) = self.index.remove(&id) else { return false };
        let book_side = match side { Side::Buy => &mut self.bids, Side::Sell => &mut self.asks };
        if let Some(level) = book_side.get_mut(&price) {
            level.retain(|o| o.id != id);
            if level.is_empty() {
                book_side.remove(&price);
            }
        }
        true
    }

    fn print(&self) {
        println!("    {:>8} | {:>8}", "BID", "ASK");
        let asks: Vec<_> = self.asks.iter().map(|(p, q)| (*p, q.iter().map(|o| o.qty).sum::<u64>())).collect();
        let bids: Vec<_> = self.bids.iter().rev().map(|(p, q)| (*p, q.iter().map(|o| o.qty).sum::<u64>())).collect();
        for (price, qty) in asks.iter().rev() {
            println!("    {:>8} | {:>8} @ {}", "", qty, cents(*price));
        }
        for (price, qty) in &bids {
            println!("    {:>8} | {:>8}   @ {}", qty, "", cents(*price));
        }
        if let (Some((b, _)), Some((a, _))) = (self.bids.last_key_value(), self.asks.first_key_value()) {
            println!("    spread {}", cents(a - b));
        }
    }
}

fn cents(p: u64) -> String {
    format!("{}.{:02}", p / 100, p % 100)
}

fn main() {
    let mut book = Book::default();
    for (side, price, qty) in [
        (Side::Sell, 101_00, 50), (Side::Sell, 101_50, 30), (Side::Sell, 102_00, 80),
        (Side::Buy, 100_00, 40), (Side::Buy, 99_50, 60), (Side::Sell, 101_00, 20),
    ] {
        book.submit(side, price, qty);
    }
    println!("initial book:");
    book.print();

    let (id, trades) = book.submit(Side::Buy, 101_50, 90);
    println!("\nbuy 90 @ 101.50 (order #{id}) traded:");
    for t in &trades {
        println!("  #{} buys from #{}: {} @ {}", t.buy_id, t.sell_id, t.qty, cents(t.price));
    }
    book.print();

    println!("\ncancel #5: {}  cancel #5 again: {}", book.cancel(5), book.cancel(5));
    let (_, trades) = book.submit(Side::Sell, 98_00, 50);
    println!("sell 50 @ 98.00 traded {} times:", trades.len());
    for t in &trades {
        println!("  #{} buys from #{}: {} @ {}", t.buy_id, t.sell_id, t.qty, cents(t.price));
    }
    book.print();
}
```
- **L3–L10** A side, a resting order (only id and remaining quantity: its price is the key of the level it sits in), and a trade record.
- **L12–L18** Two sorted maps of price levels, each level a FIFO queue, plus an index from order id to its location. `#[derive(Default)]` builds an empty book.
- **L21–L23** Every order gets an id; `mut qty` is the quantity still to fill.
- **L25–L29** Inside the loop, find the best opposite price, if it crosses: the **lowest** ask for a buy (`first_key_value`), the **highest** bid for a sell (`last_key_value`). `filter` drops it if it's worse than our limit.
- **L30–L32** `let … else` stops matching when nothing crosses. We then take a mutable borrow of the opposite side and of that one price level.
- **L33–L44** Match against the queue front (the oldest order at that price) until either side is exhausted. `front_mut` gives a `&mut Order` so we can reduce its quantity in place; a fully filled order is popped and removed from the index.
- **L45–L47** An emptied price level is removed so that `first_key_value` stays meaningful.
- **L49–L53** Any remainder rests in the book on our own side; `entry(price).or_default()` creates the level if needed.
- **L57–L67** Cancellation: the index gives the side and price in O(1), then the level is searched. The map borrow ends before the next statement, so `book_side` can be borrowed mutably afterwards.
- **L69–L82** Printing: asks from high to low above the bids from high to low, like a trading screen, with the spread between the best bid and the best ask.
- **L85–L87** Prices are integer cents, formatted only for display: floating-point prices would make equality of price levels unreliable.
- **L90–L98** Build a book: three ask levels (two orders at 101.00, in time order) and two bid levels.
- **L100–L105** An aggressive buy for 90 up to 101.50 walks the book: it fills 50 and then 20 at 101.00 (oldest first), then 20 of the 30 at 101.50; nothing is left to rest.
- **L107–L113** Cancel order #5 (the bid at 99.50; the second cancel fails, since it's gone), then sell 50 down to 98.00: it fills 40 against the bid at 100.00, finds no other bid, and the remaining 10 rest as an ask at 98.00. The book has no bids left, so no spread is printed.

Output:

```text
initial book:
         BID |      ASK
             |       80 @ 102.00
             |       30 @ 101.50
             |       70 @ 101.00
          40 |            @ 100.00
          60 |            @ 99.50
    spread 1.00

buy 90 @ 101.50 (order #7) traded:
  #7 buys from #1: 50 @ 101.00
  #7 buys from #6: 20 @ 101.00
  #7 buys from #2: 20 @ 101.50
         BID |      ASK
             |       80 @ 102.00
             |       10 @ 101.50
          40 |            @ 100.00
          60 |            @ 99.50
    spread 1.50

cancel #5: true  cancel #5 again: false
sell 50 @ 98.00 traded 1 times:
  #4 buys from #8: 40 @ 100.00
         BID |      ASK
             |       80 @ 102.00
             |       10 @ 101.50
             |       10 @ 98.00
```
:::

## Twenty books, one chapter

:::merge
all: `Vec`, `String` and `HashMap` cover most needs. Know the cost of the rest before you reach for them.
trpl | teaches these three thoroughly and only mentions the others.
progrust | is the reference: every standard collection, every method worth knowing, and hashing your own types (section 12.6 here).
inaction | compares `HashMap` and `BTreeMap` while building an index for a database on disk.
codepro | compares the collections from the point of view of daily work.
perfbook | Faster hashers, and small habits that save time *(Hashing; Standard Library Types)*
rbe | Vectors, strings, maps and sets *(Std library types)*
differ: *The Rust Book* leaves out `BTreeMap`, `VecDeque` and `BinaryHeap`. Modules 17 and 18 here show what they look like inside.
:::
