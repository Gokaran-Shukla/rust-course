---
title: ★ Algorithms and Complexity
part: Part III · Abstraction and Real Programs
focus: ★★★ Essential
time: 14 h
summary: Reasoning about cost and writing classic algorithms in idiomatic, generic Rust. Big-O analysis and how growth rates compare; sorting - insertion sort, merge sort, quicksort on slices with split_at_mut, and the standard library's stable and unstable sorts; binary search, partition_point and binary search on the answer; dynamic programming with memoisation and tabulation; and graph algorithms - Dijkstra's shortest paths with a binary heap and topological sorting. Project: a grid route planner comparing Dijkstra and A*.
tag: The ideas that turn hours into milliseconds, written in idiomatic Rust.
first: 1,2,3
---

Choosing the right algorithm matters more than any micro-optimisation: a better algorithm can turn hours into milliseconds. This module covers the core algorithms every programmer should be able to write and analyse, and shows how Rust's slices, iterators, generics and standard collections express them cleanly.

:::start
plain: To find a name in a phone book you don't start at page one: you open it in the middle and halve the rest each time. A good algorithm is a trick like that. This module collects the most useful ones.
can: estimate how running time grows with the input
can: use sorting and binary search well
can: recognise when dynamic programming or a graph search fits
words: big-O, complexity, binary search, stable sort, dynamic programming, graph, breadth-first search, invariant
:::

## 18.1 Complexity

**Big-O notation** describes how an algorithm's cost grows with the input size n, ignoring constant factors: O(1) constant, O(log n) logarithmic, O(n) linear, O(n log n), O(n²) quadratic, O(2ⁿ) exponential. Drag the slider to feel the difference:

:::widget bigo
:::

Rules of thumb at about 10⁸ simple operations per second:

| n | O(n log n) | O(n²) | O(2ⁿ) |
|---|---|---|---|
| 1 000 | instant | 1 ms | never |
| 1 000 000 | 20 ms | 3 hours | never |
| 10⁹ | 30 s | centuries | never |

Analyse code by counting how many times the innermost operation runs. Watch for hidden costs: `v.contains(x)` and `v.remove(0)` are O(n), so calling them inside a loop makes the loop O(n²); `s.chars().nth(i)` is O(i); string concatenation in a loop can copy repeatedly. **Amortised** costs average expensive steps over many cheap ones (`Vec::push`).

```rust
use std::collections::HashSet;
use std::time::Instant;

fn has_duplicate_quadratic(v: &[u32]) -> bool {
    for i in 0..v.len() {
        for j in i + 1..v.len() {
            if v[i] == v[j] { return true; }
        }
    }
    false
}

fn has_duplicate_hash(v: &[u32]) -> bool {
    let mut seen = HashSet::with_capacity(v.len());
    v.iter().any(|x| !seen.insert(x))           // insert returns false if already present
}

fn main() {
    let v: Vec<u32> = (0..20_000).map(|i| i * 7 % 1_000_003).collect();   // all distinct
    let t = Instant::now();
    let a = has_duplicate_quadratic(&v);
    let quad = t.elapsed();
    let t = Instant::now();
    let b = has_duplicate_hash(&v);
    println!("{a} {b}: O(n²) took {quad:?}, O(n) took {:?}", t.elapsed());
}
```

:::quiz single
What is the complexity of `for x in &a { if b.contains(x) { … } }` with `a` and `b` vectors of length n?
- [ ] O(n)
- [ ] O(n log n)
- [x] O(n²)
- [ ] O(1)
> `contains` scans `b` each time. Put `b` in a `HashSet` first to make the whole thing O(n).
:::

:::quiz multi
Which operations are O(n) for a `Vec` of length n?
- [x] `v.contains(&x)`
- [x] `v.insert(0, x)`
- [ ] `v.push(x)` (amortised)
- [x] `v.iter().sum::<i64>()`
> `push` is amortised O(1).
:::

:::exercise Two-sum in linear time
Write `fn two_sum(v: &[i64], target: i64) -> Option<(usize, usize)>` returning indices `i < j` with `v[i] + v[j] == target` — the pair with the smallest `j`, and for that `j` the smallest `i` — in O(n), using a `HashMap<i64, usize>` from value to the first index where it appeared. Never pair an element with itself.
```rust starter
use std::collections::HashMap;

fn two_sum(v: &[i64], target: i64) -> Option<(usize, usize)> {
    let mut first: HashMap<i64, usize> = HashMap::new();
    for (i, &x) in v.iter().enumerate() {
        first.insert(x, i);
    }
    for (j, &x) in v.iter().enumerate() {
        if let Some(&i) = first.get(&(target - x)) {
            return Some((i.min(j), i.max(j)));
        }
    }
    None
}
```
```rust solution
use std::collections::HashMap;

fn two_sum(v: &[i64], target: i64) -> Option<(usize, usize)> {
    let mut first: HashMap<i64, usize> = HashMap::with_capacity(v.len());
    for (j, &x) in v.iter().enumerate() {
        if let Some(&i) = first.get(&(target - x)) {
            return Some((i, j));
        }
        first.entry(x).or_insert(j);
    }
    None
}
```
```rust tests
fn main() {
    check_eq!(two_sum(&[2, 7, 11, 15], 9), Some((0, 1)));
    check_eq!(two_sum(&[3, 3], 6), Some((0, 1)));
    check_eq!(two_sum(&[5, 1, 5], 10), Some((0, 2)));
    check_eq!(two_sum(&[4], 8), None);
    check_eq!(two_sum(&[1, 2, 3], 100), None);
    let big: Vec<i64> = (0..200_000).collect();
    check_eq!(two_sum(&big, 399_997), Some((199_998, 199_999)));
    cm::done();
}
```
- **L5–L8** One pass: for each position `j`, the partner value `target − x` must have appeared **earlier**, which guarantees `i < j` and that `j` is the smallest possible.
- **L9** Record a value's first index only **after** checking, so an element never pairs with itself, and `or_insert` keeps the earliest occurrence. The starter recorded the *last* index of every value up front, so for `[4]` with target 8 it paired the 4 with itself, and for `[5, 1, 5]` it returned `(0, 2)` only by accident.
:::

## 18.2 Sorting

Sorting algorithms are the classic study of trade-offs. Watch them work:

:::widget sortviz alg=merge n=32
:::

| Algorithm | Time (average / worst) | Extra memory | Stable? |
|---|---|---|---|
| insertion sort | O(n²) / O(n²) — O(n) on nearly sorted data | O(1) | yes |
| merge sort | O(n log n) / O(n log n) | O(n) | yes |
| quicksort | O(n log n) / O(n²) | O(log n) stack | no |
| heapsort | O(n log n) / O(n log n) | O(1) | no |
| `slice::sort` (driftsort) | O(n log n) / O(n log n), O(n) on runs | O(n) | **yes** |
| `slice::sort_unstable` (ipnsort) | O(n log n) / O(n log n) | O(1) | no |

A **stable** sort keeps equal elements in their original order, which matters when sorting records by one key after another. Rust's standard sorts are excellent hybrids; you'll rarely beat them, but implementing the classics teaches how to work with slices:

```rust
fn insertion_sort<T: Ord>(v: &mut [T]) {
    for i in 1..v.len() {
        let mut j = i;
        while j > 0 && v[j - 1] > v[j] {
            v.swap(j - 1, j);
            j -= 1;
        }
    }
}

fn quicksort<T: Ord>(v: &mut [T]) {
    if v.len() <= 16 {
        return insertion_sort(v);                     // small slices: insertion sort is faster
    }
    let mid = v.len() / 2;
    v.swap(mid, v.len() - 1);                         // middle element as pivot, moved to the end
    let mut store = 0;
    for i in 0..v.len() - 1 {
        if v[i] < v[v.len() - 1] {
            v.swap(i, store);
            store += 1;
        }
    }
    let last = v.len() - 1;
    v.swap(store, last);                              // pivot into its final place
    let (left, right) = v.split_at_mut(store);        // two disjoint halves
    quicksort(left);
    quicksort(&mut right[1..]);
}

fn main() {
    let mut a: Vec<i32> = (0..40).map(|i| (i * 37 + 11) % 41).collect();
    quicksort(&mut a);
    println!("{a:?}");
    let mut people = vec![("Zoe", 30), ("Ann", 25), ("Max", 30), ("Bob", 25)];
    people.sort_by_key(|&(_, age)| age);              // stable: Ann before Bob, Zoe before Max
    println!("{people:?}");
    let mut words = vec!["pear", "Fig", "apple"];
    words.sort_unstable_by_key(|w| w.to_lowercase());
    println!("{words:?}");
}
```

`split_at_mut` is what makes recursive in-place algorithms possible in safe Rust: it splits one mutable slice into two non-overlapping ones (Module 6).

:::quiz single
Why might you choose `sort` over `sort_unstable`?
- [ ] It's always faster
- [x] It preserves the relative order of equal elements
- [ ] It uses no extra memory
- [ ] It works on floats
> `sort_unstable` is usually a little faster and allocates nothing, so prefer it when stability doesn't matter.
:::

:::quiz multi
Which statements are true?
- [x] Quicksort's worst case is O(n²)
- [x] Merge sort is stable and O(n log n) in every case
- [x] Insertion sort is fast on small or nearly sorted inputs
- [ ] Rust's `sort` is a plain quicksort
> The standard sorts are hybrids that detect runs, switch algorithms by size and guarantee O(n log n).
:::

:::exercise A stable merge sort
Write `fn merge_sort_by_key<T: Clone, K: Ord>(v: &[T], key: impl Fn(&T) -> K + Copy) -> Vec<T>` returning a new vector sorted by `key`, **stably**. Split the slice in half, sort each half recursively, and merge; when keys are equal, take from the **left** half first.
```rust starter
fn merge_sort_by_key<T: Clone, K: Ord>(v: &[T], key: impl Fn(&T) -> K + Copy) -> Vec<T> {
    if v.len() <= 1 {
        return v.to_vec();
    }
    let (l, r) = v.split_at(v.len() / 2);
    let (l, r) = (merge_sort_by_key(l, key), merge_sort_by_key(r, key));
    let mut out = Vec::with_capacity(v.len());
    let (mut i, mut j) = (0, 0);
    while i < l.len() && j < r.len() {
        if key(&l[i]) < key(&r[j]) {
            out.push(l[i].clone());
            i += 1;
        } else {
            out.push(r[j].clone());
            j += 1;
        }
    }
    out.extend_from_slice(&l[i..]);
    out.extend_from_slice(&r[j..]);
    out
}
```
```rust solution
fn merge_sort_by_key<T: Clone, K: Ord>(v: &[T], key: impl Fn(&T) -> K + Copy) -> Vec<T> {
    if v.len() <= 1 {
        return v.to_vec();
    }
    let (l, r) = v.split_at(v.len() / 2);
    let (l, r) = (merge_sort_by_key(l, key), merge_sort_by_key(r, key));
    let mut out = Vec::with_capacity(v.len());
    let (mut i, mut j) = (0, 0);
    while i < l.len() && j < r.len() {
        if key(&l[i]) <= key(&r[j]) {
            out.push(l[i].clone());
            i += 1;
        } else {
            out.push(r[j].clone());
            j += 1;
        }
    }
    out.extend_from_slice(&l[i..]);
    out.extend_from_slice(&r[j..]);
    out
}
```
```rust tests
fn main() {
    let people = [("Zoe", 30), ("Ann", 25), ("Max", 30), ("Bob", 25), ("Eve", 22)];
    check_eq!(merge_sort_by_key(&people, |p| p.1), vec![("Eve", 22), ("Ann", 25), ("Bob", 25), ("Zoe", 30), ("Max", 30)]);
    let nums: Vec<i32> = (0..500).map(|i| (i * 7919) % 503 - 250).collect();
    let mut expected = nums.clone();
    expected.sort();
    check_eq!(merge_sort_by_key(&nums, |&x| x), expected);
    let tagged: Vec<(u8, usize)> = (0..200).map(|i| ((i % 3) as u8, i)).collect();
    let sorted = merge_sort_by_key(&tagged, |t| t.0);
    check!(sorted.windows(2).all(|w| w[0].0 < w[1].0 || (w[0].0 == w[1].0 && w[0].1 < w[1].1)));
    cm::done();
}
```
- **L2–L4** A slice of 0 or 1 elements is already sorted.
- **L5–L6** Divide and conquer: sort both halves. `key` is `Copy` (closures that capture only references, or nothing, are), so it can be passed to both recursive calls.
- **L10** `<=` is the whole difference between stable and unstable: on equal keys the left element — the one that came first in the input — wins. The starter's `<` took from the right on ties, so Ann/Bob and Zoe/Max came out swapped.
- **L18–L19** Append whatever remains of either half.
:::

## 18.3 Binary search

On sorted data, binary search halves the range each step: O(log n). Try it:

:::widget bsearch
:::

Rust's slices provide several forms:

| Method | Returns |
|---|---|
| `v.binary_search(&x)` | `Ok(index)` if found, `Err(insertion index)` if not |
| `v.binary_search_by_key(&k, \|e\| e.key)` | the same, comparing a key |
| `v.partition_point(\|e\| pred(e))` | the first index where `pred` becomes false (for a predicate true-then-false) |

`partition_point` is the most general: it finds the boundary of **any** monotone predicate. That enables a powerful technique, **binary search on the answer**: when you need the smallest value `x` such that `feasible(x)` holds, and feasibility is monotone (if `x` works, `x + 1` works too), binary-search `x` itself.

```rust
fn main() {
    let v = [1, 3, 3, 3, 7, 9, 12];
    println!("{:?} {:?}", v.binary_search(&7), v.binary_search(&5));
    let first_3 = v.partition_point(|&x| x < 3);          // lower bound
    let after_3 = v.partition_point(|&x| x <= 3);         // upper bound
    println!("3 occurs {} times starting at {first_3}", after_3 - first_3);

    // Integer square root by binary search on the answer: the largest r with r*r <= n.
    let n: u64 = 10_000_000_000;
    let (mut lo, mut hi) = (0u64, 1u64 << 32);
    while lo < hi {
        let mid = lo + (hi - lo + 1) / 2;
        if mid * mid <= n { lo = mid } else { hi = mid - 1 }
    }
    println!("isqrt({n}) = {lo}");
}
```

The classic bug is overflow in `(lo + hi) / 2` for large values; `lo + (hi - lo) / 2` avoids it.

:::quiz single
For `v = [1, 2, 4, 4, 8]`, what does `v.partition_point(|&x| x < 4)` return?
- [ ] 1
- [x] 2
- [ ] 3
- [ ] 4
> The predicate is true for 1 and 2 and false from index 2 on.
:::

:::quiz multi
When does binary search on the answer apply?
- [x] When the feasibility test is monotone in the answer
- [x] When checking a candidate answer is cheaper than constructing the optimum directly
- [ ] Only when the input array is sorted
- [x] For problems like "smallest capacity that ships everything in D days"
> The search is over the answer space, which is ordered even if the input isn't.
:::

:::exercise Smallest shipping capacity
Packages with weights `w` must be shipped **in order**, over at most `days` days; each day the ship carries consecutive packages whose total weight doesn't exceed its capacity. Write `fn min_capacity(w: &[u32], days: u32) -> u32` returning the smallest capacity that works (assume `days ≥ 1` and a non-empty `w`). The capacity lies between the heaviest package and the total weight; binary-search it with a helper `fn days_needed(w: &[u32], cap: u32) -> u32`.
```rust starter
fn days_needed(w: &[u32], cap: u32) -> u32 {
    let mut days = 1;
    let mut load = 0;
    for &x in w {
        load += x;
        if load > cap {
            days += 1;
            load = 0;
        }
    }
    days
}

fn min_capacity(w: &[u32], days: u32) -> u32 {
    let (mut lo, mut hi) = (*w.iter().max().unwrap(), w.iter().sum::<u32>());
    while lo < hi {
        let mid = (lo + hi) / 2;
        if days_needed(w, mid) <= days { hi = mid; } else { lo = mid + 1; }
    }
    lo
}
```
```rust solution
fn days_needed(w: &[u32], cap: u32) -> u32 {
    let mut days = 1;
    let mut load = 0;
    for &x in w {
        if load + x > cap {
            days += 1;
            load = 0;
        }
        load += x;
    }
    days
}

fn min_capacity(w: &[u32], days: u32) -> u32 {
    let mut lo = *w.iter().max().unwrap();
    let mut hi: u32 = w.iter().sum();
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        if days_needed(w, mid) <= days {
            hi = mid;
        } else {
            lo = mid + 1;
        }
    }
    lo
}
```
```rust tests
fn main() {
    check_eq!(min_capacity(&[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5), 15);
    check_eq!(min_capacity(&[3, 2, 2, 4, 1, 4], 3), 6);
    check_eq!(min_capacity(&[1, 2, 3, 1, 1], 4), 3);
    check_eq!(min_capacity(&[7], 1), 7);
    check_eq!(days_needed(&[5, 5, 5], 10), 2);
    cm::done();
}
```
- **L5–L9** Before loading a package, check whether it **fits**; if not, start a new day with this package as its first load. The starter added the package first and then reset the load to 0, silently dropping the package that overflowed: it under-counted days and the search found capacities that were too small.
- **L14–L15** The answer is at least the heaviest package (it must fit in one day) and at most everything in one day.
- **L16–L23** Find the smallest capacity that is feasible; feasibility is monotone, since a bigger ship never needs more days. `lo + (hi - lo) / 2` can't overflow.
:::

## 18.4 Dynamic programming

**Dynamic programming** solves problems whose answers combine answers to overlapping subproblems. Two styles:

- **Memoisation** (top-down): write the recursion, cache each subproblem's result.
- **Tabulation** (bottom-up): fill a table in an order where every dependency is already computed — no recursion, often less memory.

The **edit distance** between two strings — the minimum number of insertions, deletions and substitutions turning one into the other — is the textbook example. `d[i][j]` is the distance between the first `i` characters of `a` and the first `j` of `b`:

:::widget editdist a=kitten b=sitting
:::

```rust
fn lcs(a: &str, b: &str) -> String {                     // longest common subsequence, with reconstruction
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut t = vec![vec![0usize; b.len() + 1]; a.len() + 1];
    for i in 1..=a.len() {
        for j in 1..=b.len() {
            t[i][j] = if a[i - 1] == b[j - 1] { t[i - 1][j - 1] + 1 } else { t[i - 1][j].max(t[i][j - 1]) };
        }
    }
    let (mut i, mut j, mut out) = (a.len(), b.len(), Vec::new());
    while i > 0 && j > 0 {                                 // walk back through the table
        if a[i - 1] == b[j - 1] { out.push(a[i - 1]); i -= 1; j -= 1; }
        else if t[i - 1][j] >= t[i][j - 1] { i -= 1 } else { j -= 1 }
    }
    out.iter().rev().collect()
}

fn knapsack(items: &[(usize, u64)], capacity: usize) -> u64 {   // (weight, value), 0/1 knapsack
    let mut best = vec![0u64; capacity + 1];              // best[c] = max value with capacity c
    for &(w, v) in items {
        for c in (w..=capacity).rev() {                   // backwards: each item used at most once
            best[c] = best[c].max(best[c - w] + v);
        }
    }
    best[capacity]
}

fn main() {
    println!("{:?}", lcs("AGGTAB", "GXTXAYB"));
    println!("{}", knapsack(&[(1, 1), (3, 4), (4, 5), (5, 7)], 7));
}
```

:::quiz single
Why does the knapsack loop iterate capacities **backwards**?
- [ ] For speed
- [x] So that `best[c - w]` still holds the value *without* the current item, preventing it from being used twice
- [ ] Because the array is sorted descending
- [ ] It makes no difference
> Iterating forwards would solve the *unbounded* knapsack, where each item can be taken many times.
:::

:::quiz multi
Which statements about dynamic programming are true?
- [x] It applies when subproblems overlap
- [x] Memoisation caches the results of a recursive solution
- [x] Tabulation fills a table bottom-up without recursion
- [ ] It always uses exponential time
> Overlapping subproblems computed once each typically give polynomial time.
:::

:::exercise Edit distance with two rows
Write `fn edit_distance(a: &str, b: &str) -> usize` (insertions, deletions and substitutions each cost 1), counting **characters**, using only two rows of the table: `prev` (row `i − 1`) and `cur` (row `i`), each of length `b.chars().count() + 1`. Row 0 is `0, 1, 2, …`; `cur[0] = i`; and `cur[j] = min(prev[j] + 1, cur[j − 1] + 1, prev[j − 1] + cost)`, where `cost` is 0 if the characters match and 1 otherwise.
```rust starter
fn edit_distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut cur = vec![i + 1; b.len() + 1];
        for j in 1..=b.len() {
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1);
            if ca == b[j - 1] {
                cur[j] = cur[j].min(prev[j - 1]);
            }
        }
        prev = cur;
    }
    prev[b.len()]
}
```
```rust solution
fn edit_distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut cur = vec![0; b.len() + 1];
    for (i, ca) in a.chars().enumerate() {
        cur[0] = i + 1;
        for j in 1..=b.len() {
            let cost = if ca == b[j - 1] { 0 } else { 1 };
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
        }
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[b.len()]
}
```
```rust tests
fn main() {
    check_eq!(edit_distance("kitten", "sitting"), 3);
    check_eq!(edit_distance("", "abc"), 3);
    check_eq!(edit_distance("abc", ""), 3);
    check_eq!(edit_distance("flaw", "lawn"), 2);
    check_eq!(edit_distance("café", "cafe"), 1);
    check_eq!(edit_distance("same", "same"), 0);
    cm::done();
}
```
- **L2–L3** Index `b` by character; row 0 is the cost of building `b`'s prefixes from nothing: j insertions.
- **L4** One second row, reused.
- **L6** Column 0: turning `a`'s first `i + 1` characters into the empty string takes that many deletions.
- **L8–L9** Delete, insert, or substitute (free when the characters match). The starter only allowed a free match, never a **paid substitution**, so `kitten → sitting` came out as 5 (delete + insert instead of replace).
- **L11** Swapping the two rows is O(1) and reuses both allocations; memory is O(m) instead of O(n·m).
:::

## 18.5 Graph algorithms

**Dijkstra's algorithm** finds shortest paths from a source in a graph with non-negative edge weights. It repeatedly takes the unsettled node with the smallest tentative distance — a job for a priority queue (`BinaryHeap` with `Reverse` for a min-heap) — and relaxes its outgoing edges. With a heap it runs in O((V + E) log V).

```rust
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn dijkstra(adj: &[Vec<(usize, u64)>], src: usize) -> (Vec<u64>, Vec<Option<usize>>) {
    let mut dist = vec![u64::MAX; adj.len()];
    let mut prev = vec![None; adj.len()];
    let mut heap = BinaryHeap::new();
    dist[src] = 0;
    heap.push(Reverse((0, src)));
    while let Some(Reverse((d, u))) = heap.pop() {
        if d > dist[u] { continue; }                        // a stale entry: u was already settled
        for &(v, w) in &adj[u] {
            let nd = d + w;
            if nd < dist[v] {
                dist[v] = nd;
                prev[v] = Some(u);
                heap.push(Reverse((nd, v)));
            }
        }
    }
    (dist, prev)
}

fn topo_sort(n: usize, edges: &[(usize, usize)]) -> Option<Vec<usize>> {   // Kahn's algorithm
    let mut indeg = vec![0; n];
    let mut out = vec![vec![]; n];
    for &(a, b) in edges { out[a].push(b); indeg[b] += 1; }
    let mut ready: Vec<usize> = (0..n).filter(|&v| indeg[v] == 0).collect();
    let mut order = Vec::with_capacity(n);
    while let Some(v) = ready.pop() {
        order.push(v);
        for &w in &out[v] {
            indeg[w] -= 1;
            if indeg[w] == 0 { ready.push(w); }
        }
    }
    (order.len() == n).then_some(order)                    // None if there's a cycle
}

fn main() {
    let names = ["A", "B", "C", "D", "E"];
    let mut adj = vec![vec![]; 5];
    for (a, b, w) in [(0, 1, 4), (0, 2, 1), (2, 1, 2), (1, 3, 1), (2, 3, 5), (3, 4, 3)] {
        adj[a].push((b, w));
    }
    let (dist, prev) = dijkstra(&adj, 0);
    let mut path = vec![4];
    while let Some(p) = prev[*path.last().unwrap()] { path.push(p); }
    let route: Vec<&str> = path.iter().rev().map(|&i| names[i]).collect();
    println!("distances {dist:?}; A→E via {}", route.join("→"));
    println!("{:?} {:?}", topo_sort(4, &[(0, 1), (1, 2), (0, 3)]), topo_sort(2, &[(0, 1), (1, 0)]));
}
```

The heap may hold several entries for the same node (an old, larger distance and a newer, smaller one); the `d > dist[u]` check skips the stale ones — simpler and faster than a "decrease key" operation.

:::quiz single
Why does Dijkstra's algorithm require non-negative edge weights?
- [ ] Negative numbers can't be stored in a heap
- [x] It assumes a node's distance is final once it's popped, which a later negative edge could improve
- [ ] It would loop forever
- [ ] It's just a convention
> With negative weights, use Bellman-Ford (O(V·E)), which also detects negative cycles.
:::

:::quiz multi
Which statements about these graph algorithms are true?
- [x] `Reverse` turns `BinaryHeap` into a min-heap for Dijkstra
- [x] Stale heap entries can be skipped by comparing with the current best distance
- [x] Kahn's algorithm reports a cycle when not every node gets output
- [ ] Topological sorting works on any graph
> Only directed acyclic graphs have a topological order.
:::

:::exercise Shortest distances with Dijkstra
Write `fn shortest(n: usize, edges: &[(usize, usize, u64)], src: usize) -> Vec<Option<u64>>` for a **directed** graph with non-negative weights, returning the shortest distance from `src` to every node (`None` if unreachable). Build an adjacency list, then run Dijkstra with a `BinaryHeap<Reverse<(u64, usize)>>`.
```rust starter
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn shortest(n: usize, edges: &[(usize, usize, u64)], src: usize) -> Vec<Option<u64>> {
    let mut adj = vec![vec![]; n];
    for &(a, b, w) in edges { adj[a].push((b, w)); }
    let mut dist: Vec<Option<u64>> = vec![None; n];
    let mut heap = BinaryHeap::new();
    heap.push(Reverse((0, src)));
    while let Some(Reverse((d, u))) = heap.pop() {
        if dist[u].is_some() { continue; }
        dist[u] = Some(d);
        for &(v, _) in &adj[u] {
            heap.push(Reverse((d + 1, v)));
        }
    }
    dist
}
```
```rust solution
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn shortest(n: usize, edges: &[(usize, usize, u64)], src: usize) -> Vec<Option<u64>> {
    let mut adj = vec![vec![]; n];
    for &(a, b, w) in edges {
        adj[a].push((b, w));
    }
    let mut dist: Vec<Option<u64>> = vec![None; n];
    let mut heap = BinaryHeap::new();
    heap.push(Reverse((0u64, src)));
    while let Some(Reverse((d, u))) = heap.pop() {
        if dist[u].is_some() {
            continue;
        }
        dist[u] = Some(d);
        for &(v, w) in &adj[u] {
            if dist[v].is_none() {
                heap.push(Reverse((d + w, v)));
            }
        }
    }
    dist
}
```
```rust tests
fn main() {
    let e = [(0, 1, 4), (0, 2, 1), (2, 1, 2), (1, 3, 1), (2, 3, 5), (3, 4, 3)];
    check_eq!(shortest(6, &e, 0), vec![Some(0), Some(3), Some(1), Some(4), Some(7), None]);
    check_eq!(shortest(6, &e, 3), vec![None, None, None, Some(0), Some(3), None]);
    let chain: Vec<(usize, usize, u64)> = (0..999).map(|i| (i, i + 1, 2)).chain([(0, 999, 5000)]).collect();
    check_eq!(shortest(1000, &chain, 0)[999], Some(1998));
    cm::done();
}
```
- **L5–L8** An adjacency list of `(neighbour, weight)` pairs for a directed graph.
- **L12–L16** The first time a node is popped, its distance is final (that's the guarantee non-negative weights give); later, larger entries for it are skipped. Settling on pop, as here, is an equivalent alternative to comparing with a `dist` array of tentative values.
- **L17–L21** Push neighbours with the **edge weight** added. The starter added 1 per edge, which is BFS, not Dijkstra: it found the path with the fewest edges (A→B costs 4 directly) instead of the cheapest (A→C→B costs 3).
:::

## 18.6 Never look back: searching in a stream

To find a pattern of length m in a text of length n, the obvious way compares at every position: up to n·m steps, and after each failure it goes *back* in the text. For data that arrives once (a network stream, a pipe) you can't go back.

The method of **Knuth, Morris and Pratt** never does. When a mismatch comes after k matching bytes, we already know those k bytes: they're the start of the pattern. So the only question is how much of that start can be reused. A small table answers it: `fail[i]` is the length of the longest proper prefix of the pattern that's also a suffix of its first `i + 1` bytes.

| Pattern | a | b | a | b | c |
|---|---|---|---|---|---|
| `fail` | 0 | 0 | 1 | 2 | 0 |

After matching `abab` and then failing on `c`, two bytes (`ab`) are still good. Continue from there.

```rust
fn failure_table(p: &[u8]) -> Vec<usize> {
    let mut fail = vec![0; p.len()];
    let mut k = 0;
    for i in 1..p.len() {
        while k > 0 && p[i] != p[k] { k = fail[k - 1]; }
        if p[i] == p[k] { k += 1; }
        fail[i] = k;
    }
    fail
}

fn main() {
    println!("{:?}", failure_table(b"ababc"));
    println!("{:?}", failure_table(b"aabaaab"));
}
```

**Why is it linear?** There's a loop inside a loop, but `k` grows by at most one per step of the outer loop, and each turn of the inner one makes it smaller. It can't shrink more often than it has grown. Counting this way, over the whole run instead of per step, is called *amortised analysis*. It's the same argument that makes `Vec::push` cheap.

In daily work, use `str::find`, which is linear as well and well tuned. Use the `memchr` or `regex` crates for heavy searching.

:::quiz single
For the pattern `aaaa`, the table is
- [ ] 0 0 0 0
- [x] 0 1 2 3
- [ ] 1 2 3 4
- [ ] 0 1 1 1
> After i + 1 letters a, the longest *proper* prefix that's also a suffix has length i.
:::

:::exercise A streaming matcher
Finish `Matcher`. It receives one byte at a time and returns `true` whenever the pattern ends exactly at that byte. Overlapping matches count. It keeps only the pattern, the table and the number of matched bytes. The pattern is never empty.
```rust starter
struct Matcher { pat: Vec<u8>, fail: Vec<usize>, k: usize }

impl Matcher {
    fn new(p: &[u8]) -> Self {
        let mut fail = vec![0; p.len()];
        let mut k = 0;
        for i in 1..p.len() {
            while k > 0 && p[i] != p[k] { k = fail[k - 1]; }
            if p[i] == p[k] { k += 1; }
            fail[i] = k;
        }
        Matcher { pat: p.to_vec(), fail, k: 0 }
    }
    fn feed(&mut self, b: u8) -> bool {
        self.k = if b == self.pat[self.k] { self.k + 1 } else { self.fail[0] };
        if self.k == self.pat.len() { self.k = 0; true } else { false }
    }
}
```
```rust solution
struct Matcher { pat: Vec<u8>, fail: Vec<usize>, k: usize }

impl Matcher {
    fn new(p: &[u8]) -> Self {
        let mut fail = vec![0; p.len()];
        let mut k = 0;
        for i in 1..p.len() {
            while k > 0 && p[i] != p[k] { k = fail[k - 1]; }
            if p[i] == p[k] { k += 1; }
            fail[i] = k;
        }
        Matcher { pat: p.to_vec(), fail, k: 0 }
    }
    fn feed(&mut self, b: u8) -> bool {
        while self.k > 0 && b != self.pat[self.k] {
            self.k = self.fail[self.k - 1];
        }
        if b == self.pat[self.k] {
            self.k += 1;
        }
        if self.k == self.pat.len() {
            self.k = self.fail[self.k - 1];
            return true;
        }
        false
    }
}
```
```rust tests
fn hits(p: &str, t: &str) -> Vec<usize> {
    let mut m = Matcher::new(p.as_bytes());
    t.bytes().enumerate().filter_map(|(i, b)| m.feed(b).then_some(i)).collect()
}
fn main() {
    check_eq!(hits("abc", "abcabc"), vec![2, 5]);
    check_eq!(hits("aa", "aaaa"), vec![1, 2, 3]);
    check_eq!(hits("ababc", "abababc"), vec![6]);
    check_eq!(hits("aab", "aaab"), vec![3]);
    check_eq!(hits("x", "abc"), Vec::<usize>::new());
    cm::done();
}
```
- **L15–L17** On a mismatch, fall back to the longest part that still fits, perhaps several times, and try the same byte again.
- **L18–L20** One more byte matched.
- **L21–L24** A full match. Falling back once keeps the overlap, so `aa` is found three times in `aaaa`. The starter went back to zero and missed it.
:::

## This module on one page

- O(n log n) is fine for millions of items. O(n²) isn't.
- `sort_unstable` is usually fastest. `sort` keeps equal items in order.
- `partition_point` is the binary search that seldom goes wrong.
- Dynamic programming: name the subproblem, find the recurrence, fill the table in order.
- BFS for the fewest steps, Dijkstra for weighted edges.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `sort` on `f64` | `sort_by(f64::total_cmp)` |
| `(lo + hi) / 2` can overflow | `lo + (hi - lo) / 2` |
| `BinaryHeap` gives the largest, Dijkstra wants the smallest | wrap in `Reverse` |

## Module project: a grid route planner

**Goal.** Plan routes on a map with walls and "swamp" cells that cost more to cross. Implement **Dijkstra** and **A\*** (Dijkstra guided by a heuristic: the Manhattan distance to the goal, which never overestimates when every step costs at least 1). Both find the cheapest path; compare how many cells each **expands** — A\* should explore far fewer — and draw the route on the map.

:::answer Full solution with line-by-line explanation
```rust
use std::cmp::Reverse;
use std::collections::BinaryHeap;

const MAP: &str = "\
S.......#...........
.######.#.~~~~~~~...
.#......#.~~~~~~~.#.
.#.######.~~~~~~~.#.
.#........~~~~~~~.#.
.##########.......#.
..........#.#######.
.########.#.......#.
.#........#######.#.
.#.##############.#.
...#.............G#.";

struct Grid { cells: Vec<Vec<u8>>, w: usize, h: usize }

impl Grid {
    fn parse(s: &str) -> (Grid, (usize, usize), (usize, usize)) {
        let cells: Vec<Vec<u8>> = s.lines().map(|l| l.bytes().collect()).collect();
        let find = |c: u8| -> (usize, usize) {
            for (r, row) in cells.iter().enumerate() {
                if let Some(col) = row.iter().position(|&x| x == c) { return (r, col); }
            }
            panic!("map has no {}", c as char)
        };
        let (start, goal) = (find(b'S'), find(b'G'));
        let (h, w) = (cells.len(), cells[0].len());
        (Grid { cells, w, h }, start, goal)
    }

    fn cost(&self, (r, c): (usize, usize)) -> Option<u32> {
        match self.cells[r][c] {
            b'#' => None,
            b'~' => Some(5),
            _ => Some(1),
        }
    }

    fn neighbours(&self, (r, c): (usize, usize)) -> impl Iterator<Item = (usize, usize)> + '_ {
        [(0i64, 1i64), (1, 0), (0, -1), (-1, 0)].into_iter().filter_map(move |(dr, dc)| {
            let (nr, nc) = (r as i64 + dr, c as i64 + dc);
            (nr >= 0 && nc >= 0 && (nr as usize) < self.h && (nc as usize) < self.w).then(|| (nr as usize, nc as usize))
        })
    }
}

fn search(g: &Grid, start: (usize, usize), goal: (usize, usize), use_heuristic: bool) -> Option<(u32, Vec<(usize, usize)>, usize)> {
    let h = |(r, c): (usize, usize)| if use_heuristic { (r.abs_diff(goal.0) + c.abs_diff(goal.1)) as u32 } else { 0 };
    let idx = |(r, c): (usize, usize)| r * g.w + c;
    let mut dist = vec![u32::MAX; g.w * g.h];
    let mut prev: Vec<Option<(usize, usize)>> = vec![None; g.w * g.h];
    let mut heap = BinaryHeap::new();
    let mut expanded = 0;
    dist[idx(start)] = 0;
    heap.push(Reverse((h(start), 0u32, start)));
    while let Some(Reverse((_, d, cell))) = heap.pop() {
        if d > dist[idx(cell)] { continue; }
        expanded += 1;
        if cell == goal {
            let mut path = vec![goal];
            while let Some(p) = prev[idx(*path.last().unwrap())] { path.push(p); }
            path.reverse();
            return Some((d, path, expanded));
        }
        for next in g.neighbours(cell) {
            let Some(step) = g.cost(next) else { continue };
            let nd = d + step;
            if nd < dist[idx(next)] {
                dist[idx(next)] = nd;
                prev[idx(next)] = Some(cell);
                heap.push(Reverse((nd + h(next), nd, next)));
            }
        }
    }
    None
}

fn main() {
    let (grid, start, goal) = Grid::parse(MAP);
    let mut results = Vec::new();
    for (name, heuristic) in [("Dijkstra", false), ("A*", true)] {
        let (cost, path, expanded) = search(&grid, start, goal, heuristic).expect("goal reachable");
        println!("{name:<9} cost {cost}, {} steps, expanded {expanded} cells", path.len() - 1);
        results.push(path);
    }
    assert_eq!(results[0].len(), results[1].len());
    let mut canvas = grid.cells.clone();
    for &(r, c) in &results[1][1..results[1].len() - 1] {
        canvas[r][c] = b'*';
    }
    for row in canvas {
        println!("  {}", String::from_utf8(row).unwrap());
    }
}
```
- **L4–L15** The map as a string literal: `#` walls, `~` swamp (cost 5), `.` open ground (cost 1). The backslash after `"` continues the string onto the next line without a leading newline.
- **L17** The grid owns its rows of bytes.
- **L20–L31** Parse the map and find the start and goal with a small closure that returns from inside a nested loop.
- **L33–L39** Each cell's entry cost: `None` for walls, so the search can skip them with `let … else`.
- **L41–L46** The four neighbours as an iterator: `filter_map` drops those off the grid. `+ '_` says the returned iterator borrows the grid.
- **L50** The heuristic: Manhattan distance for A\*, zero for Dijkstra. That's the **only** difference between the two algorithms. Since every step costs at least 1, the Manhattan distance never overestimates the remaining cost (it's *admissible*), so A\* still finds an optimal path.
- **L51–L55** Distances and predecessors in flat arrays indexed by `r * w + c`.
- **L56–L57** The heap is ordered by `distance + heuristic`, the estimated total cost through a cell.
- **L58–L60** Skip stale entries, and count real expansions.
- **L61–L66** At the goal, follow the predecessors back to the start.
- **L67–L75** Relax the neighbours, exactly as in Dijkstra.
- **L83–L88** Run both searches; they must agree on the path's cost and length.
- **L88–L95** Draw A\*'s path with `*`.

Output:

```text
Dijkstra  cost 45, 37 steps, expanded 126 cells
A*        cost 45, 37 steps, expanded 93 cells
  S*******#...........
  .######*#.~~~~~~~...
  .#******#.~~~~~~~.#.
  .#*######.~~~~~~~.#.
  .#**********~~~~~.#.
  .##########*......#.
  ..........#*#######.
  .########.#*******#.
  .#........#######*#.
  .#.##############*#.
  ...#.............G#.
```

Both searches find the same optimal cost (45: the route wades through two swamp cells rather than taking a longer detour), but A\* expands about a quarter fewer cells. On open maps the difference is far larger; on mazes full of dead ends, the heuristic helps less, because the Manhattan distance keeps pointing into walls.
:::

## Five books, one chapter

:::merge
all: The five books teach a language, not algorithms, but each uses a few good ones.
trpl | lets you search and group with collections and iterators.
progrust | computes the Mandelbrot set in parallel, and its chapter on collections explains what each operation costs.
inaction | implements checksums, bit-level tricks and a hash-indexed store.
differ: For algorithms you need another shelf: *Introduction to Algorithms* (Cormen and others) for proofs, or Skiena's *Algorithm Design Manual* for judgement. This module gives you both kinds of question in Rust.
:::

**Further reading on this topic**

:::books
perfbook | Iterators; Heap Allocations | Making a good algorithm fast in Rust
rbe | Std library types | The containers these algorithms use
:::
