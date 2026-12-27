---
title: ★ Data Structures in Rust
part: Part III · Abstraction and Real Programs
focus: ★★★ Essential
time: 14 h
summary: Building data structures under ownership rules. Singly linked lists with Option<Box<Node>> (and why linked lists are rarely the right choice); binary search trees and in-order iterators; arenas and indices for graphs and doubly linked structures; a hash map from scratch with chaining and resizing; and a binary heap and union-find. Project: an LRU cache built from a HashMap and an index-linked list, with a hit-rate simulation.
tag: Build the classic structures yourself, and see how ownership shapes each one.
first: 1,2,3
---

Data structures are where Rust's ownership rules are felt most. A tree where each node owns its children maps directly onto `Box`. A doubly linked list, where every node is pointed to from two directions, doesn't — two owners for one node — and the idiomatic answer is a different representation (indices into a `Vec`) rather than fighting the compiler. This module builds the classic structures in idiomatic Rust and explains the trade-offs.

:::start
plain: A tree is easy in Rust: each parent holds its children, as a family tree does on paper. A ring of friends who all point at each other is harder, because nobody is the owner. This module shows what to do in each case.
can: write a list, a tree and a hash map
can: use an arena with indices for graphs
can: say why a structure is fast or slow in practice
words: linked list, binary tree, arena, index, hash map, load factor, binary heap, union-find, trie
:::

## 17.1 A singly linked list

A singly linked stack is the natural recursive structure: a list is either empty or a node owning the rest.

```rust
struct Node<T> {
    value: T,
    next: Option<Box<Node<T>>>,
}

pub struct Stack<T> {
    head: Option<Box<Node<T>>>,
    len: usize,
}

impl<T> Stack<T> {
    pub fn new() -> Self { Stack { head: None, len: 0 } }

    pub fn push(&mut self, value: T) {
        let old = self.head.take();                     // take ownership of the old head, leaving None
        self.head = Some(Box::new(Node { value, next: old }));
        self.len += 1;
    }

    pub fn pop(&mut self) -> Option<T> {
        self.head.take().map(|node| {                   // move the node out
            self.head = node.next;                      // its successor becomes the head
            self.len -= 1;
            node.value                                  // the Box is freed here; the value moves out
        })
    }

    pub fn peek(&self) -> Option<&T> {
        self.head.as_ref().map(|node| &node.value)
    }

    pub fn iter(&self) -> Iter<'_, T> {
        Iter { next: self.head.as_deref() }
    }
}

pub struct Iter<'a, T> {
    next: Option<&'a Node<T>>,
}

impl<'a, T> Iterator for Iter<'a, T> {
    type Item = &'a T;
    fn next(&mut self) -> Option<&'a T> {
        self.next.map(|node| {
            self.next = node.next.as_deref();
            &node.value
        })
    }
}

impl<T> Drop for Stack<T> {
    fn drop(&mut self) {                                // iterative drop: no recursion, no stack overflow
        let mut cur = self.head.take();
        while let Some(mut node) = cur {
            cur = node.next.take();
        }
    }
}

fn main() {
    let mut s = Stack::new();
    for x in 1..=5 { s.push(x); }
    let top = s.peek().copied();                        // copy out before mutating
    let popped = s.pop();
    println!("peek {top:?}, pop {popped:?}, len {}", s.len);
    let items: Vec<_> = s.iter().collect();
    println!("{items:?}");
    let mut big = Stack::new();
    for i in 0..1_000_000 { big.push(i); }              // dropping this would overflow the stack
    println!("{} nodes", big.len);                       // with the default recursive drop
}
```

Key techniques: `Option::take` moves a value out of a `&mut Option`, leaving `None`, which is how nodes are relinked without ever having two owners; `as_ref`/`as_deref` look inside without taking ownership. The custom `Drop` matters: the compiler-generated drop of a `Box<Node>` drops `next` recursively, one stack frame per node, which overflows for long lists.

**Why linked lists are rarely the right choice.** Each node is a separate heap allocation, so walking the list jumps around memory and misses the CPU cache almost every step; a `Vec` walks memory sequentially and is typically **10–100× faster** to iterate. Linked lists win only when you need O(1) splicing or insertion at a position you're already holding, and even then an index-based list (§17.3) is usually better in Rust.

:::quiz single
What does `self.head.take()` do when `head: Option<Box<Node<T>>>`?
- [ ] Clones the head
- [x] Moves the head out and leaves `None` in its place
- [ ] Drops the head
- [ ] Borrows the head
> Moving out of a field behind `&mut self` is only allowed if something valid is left behind: `take` leaves `None`.
:::

:::quiz multi
Why does the stack implement `Drop` by hand?
- [x] The default drop recurses once per node
- [x] A million nodes would overflow the stack during a recursive drop
- [ ] Without it, the nodes would leak
- [ ] Rust requires every struct with a `Box` to implement `Drop`
> Without it the nodes would still be freed — recursively. The hand-written loop frees them iteratively.
:::

:::exercise Reverse a linked list in place
The tests define `Node<T>` and `Stack<T>` as above (with `push`, `pop` and `to_vec` helpers). Write `fn reverse<T>(s: &mut Stack<T>)` that reverses the list **in place** by relinking the nodes — no new nodes and no copying of values. Walk the list, taking each node off the front and pushing it onto a new reversed chain.
```rust starter
fn reverse<T>(s: &mut Stack<T>) {
    let mut reversed: Option<Box<Node<T>>> = None;
    let mut cur = s.head.take();
    while let Some(mut node) = cur {
        cur = node.next.take();
        reversed = Some(node);
    }
    s.head = reversed;
}
```
```rust solution
fn reverse<T>(s: &mut Stack<T>) {
    let mut reversed: Option<Box<Node<T>>> = None;
    let mut cur = s.head.take();
    while let Some(mut node) = cur {
        cur = node.next.take();
        node.next = reversed;
        reversed = Some(node);
    }
    s.head = reversed;
}
```
```rust tests
struct Node<T> { value: T, next: Option<Box<Node<T>>> }
struct Stack<T> { head: Option<Box<Node<T>>> }
impl<T: Clone> Stack<T> {
    fn new() -> Self { Stack { head: None } }
    fn push(&mut self, v: T) { let old = self.head.take(); self.head = Some(Box::new(Node { value: v, next: old })); }
    fn to_vec(&self) -> Vec<T> { let mut out = vec![]; let mut c = &self.head; while let Some(n) = c { out.push(n.value.clone()); c = &n.next; } out }
}

fn main() {
    let mut s = Stack::new();
    for x in [3, 2, 1] { s.push(x); }
    check_eq!(s.to_vec(), vec![1, 2, 3]);
    reverse(&mut s);
    check_eq!(s.to_vec(), vec![3, 2, 1]);
    let first = s.head.as_ref().map(|n| &n.value as *const i32);
    reverse(&mut s);
    reverse(&mut s);
    check_eq!(s.head.as_ref().map(|n| &n.value as *const i32), first);
    let mut e: Stack<String> = Stack::new();
    reverse(&mut e);
    check_eq!(e.to_vec(), Vec::<String>::new());
    cm::done();
}
```
- **L2–L3** Two chains: the reversed part (initially empty) and the rest of the original list, taken out of the stack.
- **L4–L5** Detach the front node from the rest.
- **L6** Link it in front of the reversed chain. This line was missing in the starter, which threw away every node but the last — and its `while` loop freed them one by one.
- **L7** The node becomes the new head of the reversed chain.
- **L9** Put the reversed chain back. Every node keeps its heap address, as the test checks with a raw pointer comparison (taking a raw pointer is safe; only dereferencing one needs `unsafe`).
:::

## 17.2 Binary search trees

A binary search tree keeps keys ordered: everything in a node's left subtree is smaller, everything in the right is larger. Each node owns its two subtrees — a perfect fit for `Option<Box<Node>>`.

```rust
#[derive(Debug)]
struct Tree<K: Ord, V> {
    root: Link<K, V>,
}
type Link<K, V> = Option<Box<TreeNode<K, V>>>;

#[derive(Debug)]
struct TreeNode<K, V> {
    key: K,
    value: V,
    left: Link<K, V>,
    right: Link<K, V>,
}

impl<K: Ord, V> Tree<K, V> {
    fn new() -> Self { Tree { root: None } }

    fn insert(&mut self, key: K, value: V) -> Option<V> {
        let mut slot = &mut self.root;                        // a mutable reference to a link
        while let Some(node) = slot {
            match key.cmp(&node.key) {
                std::cmp::Ordering::Less => slot = &mut node.left,
                std::cmp::Ordering::Greater => slot = &mut node.right,
                std::cmp::Ordering::Equal => return Some(std::mem::replace(&mut node.value, value)),
            }
        }
        *slot = Some(Box::new(TreeNode { key, value, left: None, right: None }));
        None
    }

    fn get(&self, key: &K) -> Option<&V> {
        let mut cur = self.root.as_deref();
        while let Some(node) = cur {
            cur = match key.cmp(&node.key) {
                std::cmp::Ordering::Less => node.left.as_deref(),
                std::cmp::Ordering::Greater => node.right.as_deref(),
                std::cmp::Ordering::Equal => return Some(&node.value),
            };
        }
        None
    }

    fn in_order(&self) -> Vec<(&K, &V)> {                       // iterative traversal with an explicit stack
        let mut out = Vec::new();
        let mut stack = Vec::new();
        let mut cur = self.root.as_deref();
        while cur.is_some() || !stack.is_empty() {
            while let Some(node) = cur {
                stack.push(node);
                cur = node.left.as_deref();
            }
            let node = stack.pop().unwrap();
            out.push((&node.key, &node.value));
            cur = node.right.as_deref();
        }
        out
    }
}

fn main() {
    let mut t = Tree::new();
    for (k, v) in [(50, "fifty"), (30, "thirty"), (70, "seventy"), (20, "twenty"), (40, "forty"), (60, "sixty")] {
        t.insert(k, v);
    }
    println!("{:?}", t.insert(40, "FORTY"));
    println!("{:?} {:?}", t.get(&60), t.get(&65));
    println!("{:?}", t.in_order());
}
```

The `insert` loop holds a `&mut Link` — a mutable reference to the *place* where a node lives or will live — and walks it down the tree; when it reaches an empty place, it writes the new node there. This "cursor to a slot" pattern avoids recursion and satisfies the borrow checker.

A plain BST degenerates into a linked list when keys arrive in sorted order (height n instead of log n). Self-balancing trees (AVL, red-black) fix that with rotations; in practice, use `BTreeMap`, which stays balanced and is more cache-friendly.

:::figure A BST after inserting 50, 30, 70, 20, 40, 60: an in-order walk (left, node, right) visits the keys in sorted order
<svg class="dg" viewBox="0 0 680 180" width="680" role="img">
<g class="mono sm">
<line class="ln2" x1="340" y1="40" x2="220" y2="90"/><line class="ln2" x1="340" y1="40" x2="460" y2="90"/>
<line class="ln2" x1="220" y1="90" x2="160" y2="140"/><line class="ln2" x1="220" y1="90" x2="280" y2="140"/>
<line class="ln2" x1="460" y1="90" x2="400" y2="140"/>
<circle cx="340" cy="40" r="20" class="boxa"/><text x="340" y="45" text-anchor="middle">50</text>
<circle cx="220" cy="90" r="20" class="boxg"/><text x="220" y="95" text-anchor="middle">30</text>
<circle cx="460" cy="90" r="20" class="boxg"/><text x="460" y="95" text-anchor="middle">70</text>
<circle cx="160" cy="140" r="20" class="box"/><text x="160" y="145" text-anchor="middle">20</text>
<circle cx="280" cy="140" r="20" class="box"/><text x="280" y="145" text-anchor="middle">40</text>
<circle cx="400" cy="140" r="20" class="box"/><text x="400" y="145" text-anchor="middle">60</text>
</g>
<text x="520" y="150" class="sm t-mut">in order: 20 30 40 50 60 70</text>
<text x="20" y="30" class="sm t-mut">smaller keys go left,</text>
<text x="20" y="46" class="sm t-mut">larger keys go right</text>
</svg>
:::

:::quiz single
What is the height of a plain BST after inserting 1, 2, 3, …, 1000 in that order?
- [ ] About 10
- [ ] About 32
- [x] 1000: every node has only a right child
- [ ] 1
> That's why production code uses balanced trees.
:::

:::quiz multi
Which statements about the `insert` implementation are true?
- [x] `slot` is a mutable reference to an `Option<Box<TreeNode>>`
- [x] Writing `*slot = Some(…)` stores the new node in the tree
- [x] Inserting an existing key replaces its value and returns the old one
- [ ] It needs `unsafe` code
> Moving a `&mut` cursor down the tree is entirely safe.
:::

:::exercise Tree height and range count
For the tree representation `struct Bst { root: Option<Box<N>> }` with `struct N { key: i32, left: Option<Box<N>>, right: Option<Box<N>> }` (given in the tests, with an `insert`), write `fn height(t: &Option<Box<N>>) -> usize` (an empty tree has height 0, a single node 1) and `fn count_range(t: &Option<Box<N>>, lo: i32, hi: i32) -> usize`, counting keys with `lo <= key <= hi`. `count_range` must **skip subtrees** that can't contain keys in the range: don't descend left if `key < lo`, don't descend right if `key > hi`.
```rust starter
fn height(t: &Option<Box<N>>) -> usize {
    match t {
        None => 0,
        Some(n) => 1 + height(&n.left),
    }
}

fn count_range(t: &Option<Box<N>>, lo: i32, hi: i32) -> usize {
    match t {
        None => 0,
        Some(n) => {
            let here = if lo <= n.key && n.key <= hi { 1 } else { 0 };
            here + count_range(&n.left, lo, hi)
        }
    }
}
```
```rust solution
fn height(t: &Option<Box<N>>) -> usize {
    match t {
        None => 0,
        Some(n) => 1 + height(&n.left).max(height(&n.right)),
    }
}

fn count_range(t: &Option<Box<N>>, lo: i32, hi: i32) -> usize {
    let Some(n) = t else { return 0 };
    let mut total = 0;
    if lo <= n.key && n.key <= hi {
        total += 1;
    }
    if n.key > lo {
        total += count_range(&n.left, lo, hi);
    }
    if n.key < hi {
        total += count_range(&n.right, lo, hi);
    }
    total
}
```
```rust tests
struct N { key: i32, left: Option<Box<N>>, right: Option<Box<N>> }
struct Bst { root: Option<Box<N>> }
impl Bst {
    fn insert(&mut self, key: i32) {
        let mut slot = &mut self.root;
        while let Some(n) = slot { slot = if key < n.key { &mut n.left } else { &mut n.right }; }
        *slot = Some(Box::new(N { key, left: None, right: None }));
    }
}

fn main() {
    let mut t = Bst { root: None };
    for k in [50, 30, 70, 20, 40, 60, 80, 65] { t.insert(k); }
    check_eq!(height(&t.root), 4);
    check_eq!(count_range(&t.root, 35, 66), 4);
    check_eq!(count_range(&t.root, 0, 100), 8);
    check_eq!(count_range(&t.root, 81, 90), 0);
    check_eq!(height(&None), 0);
    let mut line = Bst { root: None };
    for k in 0..50 { line.insert(k); }
    check_eq!(height(&line.root), 50);
    cm::done();
}
```
- **L1–L6** Height is one more than the **taller** subtree. The starter only looked left, so it reported 3 for a tree whose deepest path (50 → 70 → 60 → 65) goes right.
- **L9** `let … else` handles the empty subtree.
- **L11–L13** Count this node if it's in range.
- **L14–L19** Only descend where in-range keys can exist. For a balanced tree this visits O(log n + k) nodes for k results, instead of all n. The starter never looked right at all.
:::

## 17.3 Arenas and indices

When nodes need several incoming pointers — graphs, doubly linked lists, trees with parent links — Rust's most effective pattern is the **arena**: store all nodes in one `Vec`, and refer to nodes by **index** (`usize`) instead of by pointer. Indices are `Copy`, borrow nothing and can point in any direction; the `Vec` owns everything, and freeing it frees everything at once.

```rust
#[derive(Debug)]
struct Graph {
    names: Vec<&'static str>,
    edges: Vec<Vec<usize>>,                 // adjacency list: edges[a] = neighbours of a
}

impl Graph {
    fn new() -> Self { Graph { names: vec![], edges: vec![] } }
    fn add_node(&mut self, name: &'static str) -> usize {
        self.names.push(name);
        self.edges.push(vec![]);
        self.names.len() - 1                // the node's index is its id
    }
    fn add_edge(&mut self, a: usize, b: usize) {
        self.edges[a].push(b);
        self.edges[b].push(a);              // undirected: both directions, no ownership problem
    }
    fn degree(&self, n: usize) -> usize { self.edges[n].len() }
}

fn main() {
    let mut g = Graph::new();
    let [a, b, c, d] = ["Ana", "Bo", "Cy", "Di"].map(|n| g.add_node(n));
    g.add_edge(a, b);
    g.add_edge(b, c);
    g.add_edge(c, a);
    g.add_edge(c, d);
    for (i, name) in g.names.iter().enumerate() {
        let friends: Vec<_> = g.edges[i].iter().map(|&j| g.names[j]).collect();
        println!("{name} (degree {}) knows {friends:?}", g.degree(i));
    }
}
```

Step through how an arena stores a small linked list:

:::mem An arena: nodes live in one Vec and refer to each other by index, not by pointer
```rust
struct Node { val: i32, next: Option<usize> }

fn main() {
    let mut arena: Vec<Node> = Vec::new();
    arena.push(Node { val: 10, next: None });
    arena.push(Node { val: 20, next: Some(0) });
    arena.push(Node { val: 30, next: Some(1) });
    let head = 2;
}
```
@ 4 | an empty Vec: no heap allocation yet
stack main
  arena : Vec<Node> = ptr=dangling | len=0 | cap=0 *
@ 5 | the first push allocates room for 4 nodes; node 0 points nowhere
stack main
  arena : Vec<Node> = ptr->#a | len=1 | cap=4 *
heap
  #a : [Node; 4] = 10, end | ? | ? | ? *
@ 6 | node 1 refers to node 0 by its index — a plain number, so the borrow checker has nothing to object to
stack main
  arena : Vec<Node> = ptr->#a | len=2 | cap=4 *
heap
  #a : [Node; 4] = 10, end | 20, next 0 | ? | ? *
@ 7 | node 2 → node 1 → node 0: a linked list stored contiguously, which is cache-friendly and needs only one allocation
stack main
  arena : Vec<Node> = ptr->#a | len=3 | cap=4 *
heap
  #a : [Node; 4] = 10, end | 20, next 0 | 30, next 1 | ? *
@ 8 | the "head pointer" is just index 2. If the Vec reallocates, every index stays valid; a raw pointer would not
stack main
  arena : Vec<Node> = ptr->#a | len=3 | cap=4
  head : usize = 2 *
heap
  #a : [Node; 4] = 10, end | 20, next 0 | 30, next 1 | ?
@ 9 | end of main: one free releases every node at once
stack main
heap
  #a (freed) : [Node; 4] = ? | ? | ? | ?
:::

:::figure The same cyclic graph as owned pointers (impossible: who owns whom?) and as an arena: nodes in a Vec, edges as indices
<svg class="dg" viewBox="0 0 680 170" width="680" role="img">
<g class="mono sm">
<text x="20" y="22" class="b">arena: names</text>
<rect class="boxa" x="20" y="34" width="70" height="30"/><text x="55" y="54" text-anchor="middle">0 Ana</text>
<rect class="boxa" x="90" y="34" width="70" height="30"/><text x="125" y="54" text-anchor="middle">1 Bo</text>
<rect class="boxa" x="160" y="34" width="70" height="30"/><text x="195" y="54" text-anchor="middle">2 Cy</text>
<rect class="boxa" x="230" y="34" width="70" height="30"/><text x="265" y="54" text-anchor="middle">3 Di</text>
<text x="20" y="96" class="b">edges</text>
<rect class="boxg" x="20" y="108" width="70" height="30"/><text x="55" y="128" text-anchor="middle">[1, 2]</text>
<rect class="boxg" x="90" y="108" width="70" height="30"/><text x="125" y="128" text-anchor="middle">[0, 2]</text>
<rect class="boxg" x="160" y="108" width="70" height="30"/><text x="195" y="128" text-anchor="middle">[1,0,3]</text>
<rect class="boxg" x="230" y="108" width="70" height="30"/><text x="265" y="128" text-anchor="middle">[2]</text>
<circle cx="440" cy="50" r="22" class="box"/><text x="440" y="55" text-anchor="middle">Ana</text>
<circle cx="580" cy="50" r="22" class="box"/><text x="580" y="55" text-anchor="middle">Bo</text>
<circle cx="510" cy="130" r="22" class="box"/><text x="510" y="135" text-anchor="middle">Cy</text>
<circle cx="640" cy="130" r="22" class="box"/><text x="640" y="135" text-anchor="middle">Di</text>
</g>
<line class="ln2" x1="462" y1="50" x2="558" y2="50"/><line class="ln2" x1="570" y1="70" x2="522" y2="111"/><line class="ln2" x1="452" y1="69" x2="497" y2="112"/><line class="ln2" x1="532" y1="130" x2="618" y2="130"/>
<text x="360" y="164" class="sm t-mut">a cycle Ana–Bo–Cy: no single owner, so indices, not Boxes</text>
</svg>
:::

The weakness of plain indices: after a node is removed, its index may be **reused** by a new node, and old indices silently point to the wrong thing. **Generational indices** fix that: each slot has a generation counter, an index is `(slot, generation)`, and a lookup checks that the generations match (the `slotmap` and `generational-arena` crates implement this).

:::quiz single
Why do arenas sidestep the borrow checker's objections to graphs?
- [ ] They use `unsafe` internally
- [x] Nodes are owned by one `Vec`; edges are plain `usize` indices, which borrow nothing
- [ ] They disable borrow checking
- [ ] Graphs can't have cycles in Rust
> Indices are just numbers; the only borrow happens briefly when you index the `Vec`.
:::

:::quiz multi
Which statements about index-based arenas are true?
- [x] Freeing the `Vec` frees every node at once
- [x] A stale index after removal can refer to a different, newer node
- [x] Generational indices detect stale indices
- [ ] Indices make every access slower than `Rc<RefCell<…>>`
> Usually they're faster: no reference counting, no run-time borrow flags, and better cache locality.
:::

:::exercise Breadth-first distances
Write `fn bfs(adj: &[Vec<usize>], start: usize) -> Vec<Option<usize>>` returning, for every node, the number of edges on the shortest path from `start` (`Some(0)` for `start` itself), or `None` if unreachable. Use a `VecDeque<usize>` as the queue, and mark a node's distance **when it is enqueued**, so each node enters the queue at most once.
```rust starter
use std::collections::VecDeque;

fn bfs(adj: &[Vec<usize>], start: usize) -> Vec<Option<usize>> {
    let mut dist = vec![None; adj.len()];
    let mut queue = VecDeque::new();
    queue.push_back((start, 0));
    while let Some((n, d)) = queue.pop_back() {
        if dist[n].is_some() { continue; }
        dist[n] = Some(d);
        for &m in &adj[n] {
            queue.push_back((m, d + 1));
        }
    }
    dist
}
```
```rust solution
use std::collections::VecDeque;

fn bfs(adj: &[Vec<usize>], start: usize) -> Vec<Option<usize>> {
    let mut dist: Vec<Option<usize>> = vec![None; adj.len()];
    let mut queue = VecDeque::new();
    dist[start] = Some(0);
    queue.push_back(start);
    while let Some(n) = queue.pop_front() {
        let d = dist[n].unwrap();
        for &m in &adj[n] {
            if dist[m].is_none() {
                dist[m] = Some(d + 1);
                queue.push_back(m);
            }
        }
    }
    dist
}
```
```rust tests
fn main() {
    let adj = vec![vec![1, 2], vec![0, 3], vec![0, 3], vec![1, 2, 4], vec![3], vec![]];
    check_eq!(bfs(&adj, 0), vec![Some(0), Some(1), Some(1), Some(2), Some(3), None]);
    check_eq!(bfs(&adj, 4), vec![Some(3), Some(2), Some(2), Some(1), Some(0), None]);
    let ring: Vec<Vec<usize>> = (0..8).map(|i| vec![(i + 1) % 8, (i + 7) % 8]).collect();
    check_eq!(bfs(&ring, 0)[4], Some(4));
    let chain: Vec<Vec<usize>> = (0..6).map(|i| if i == 0 { vec![1, 5] } else if i == 5 { vec![4, 0] } else { vec![i - 1, i + 1] }).collect();
    check_eq!(bfs(&chain, 0), vec![Some(0), Some(1), Some(2), Some(3), Some(2), Some(1)]);
    cm::done();
}
```
- **L4–L6** The start is at distance 0 and is the first node in the queue.
- **L7** **FIFO** order (`pop_front`) is what makes this breadth-first: nodes are processed in order of distance. The starter used `pop_back`, a stack, which explores depth-first and records whatever distance it reaches first — wrong on the ring and chain graphs.
- **L9–L14** Each unvisited neighbour gets its distance immediately and is queued once. Marking on enqueue (not on dequeue) keeps the queue at most n long.
:::

## 17.4 A hash map from scratch

A hash map stores entries in an array of **buckets**; the key's hash picks the bucket. With **separate chaining**, each bucket is a small list of entries that hashed to it. To keep chains short, the table **resizes** — doubles its bucket count and re-inserts everything — when the **load factor** (entries per bucket) passes a threshold. That keeps lookups O(1) on average.

```rust
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

struct ChainMap<K, V> {
    buckets: Vec<Vec<(K, V)>>,
    len: usize,
}

impl<K: Hash + Eq, V> ChainMap<K, V> {
    fn new() -> Self { ChainMap { buckets: (0..8).map(|_| Vec::new()).collect(), len: 0 } }

    fn bucket_of(&self, key: &K) -> usize {
        let mut h = DefaultHasher::new();
        key.hash(&mut h);
        (h.finish() % self.buckets.len() as u64) as usize
    }

    fn insert(&mut self, key: K, value: V) -> Option<V> {
        if self.len >= self.buckets.len() {          // load factor 1: grow first
            self.grow();
        }
        let b = self.bucket_of(&key);
        for (k, v) in self.buckets[b].iter_mut() {
            if *k == key {
                return Some(std::mem::replace(v, value));
            }
        }
        self.buckets[b].push((key, value));
        self.len += 1;
        None
    }

    fn get(&self, key: &K) -> Option<&V> {
        self.buckets[self.bucket_of(key)].iter().find(|(k, _)| k == key).map(|(_, v)| v)
    }

    fn grow(&mut self) {
        let old = std::mem::take(&mut self.buckets);
        self.buckets = (0..old.len() * 2).map(|_| Vec::new()).collect();
        for (k, v) in old.into_iter().flatten() {
            let b = self.bucket_of(&k);
            self.buckets[b].push((k, v));
        }
    }
}

fn main() {
    let mut m = ChainMap::new();
    for (i, w) in "the quick brown fox jumps over the lazy dog".split(' ').enumerate() {
        m.insert(w, i);
    }
    let longest = m.buckets.iter().map(Vec::len).max().unwrap();
    println!("{} entries in {} buckets, longest chain {longest}", m.len, m.buckets.len());
    println!("the -> {:?}, cat -> {:?}", m.get(&"the"), m.get(&"cat"));
}
```

The standard `HashMap` uses **open addressing** instead (entries live directly in one array, and collisions probe nearby slots), with SIMD-accelerated group probing (the "SwissTable" design). It's faster than chaining because it avoids a pointer hop per bucket.

:::quiz single
Why does a hash table resize when the load factor grows?
- [ ] To free memory
- [x] To keep chains (or probe sequences) short, so operations stay O(1) on average
- [ ] Because hashes change over time
- [ ] To sort the keys
> Without resizing, a table with a fixed number of buckets degrades to O(n) per lookup as it fills.
:::

:::quiz multi
Which statements about this chaining map are true?
- [x] Equal keys must produce equal hashes, or `get` can look in the wrong bucket
- [x] Resizing re-inserts every entry, because each one's bucket depends on the bucket count
- [x] Inserting an existing key replaces its value
- [ ] Resizing makes a single insert always O(1)
> A resize costs O(n), but doubling makes it amortised O(1), just like `Vec::push`.
:::

:::exercise Removal in the chaining map
Add `fn remove(&mut self, key: &K) -> Option<V>` to a simplified `ChainMap<V>` with `String` keys: find the key in its bucket, remove the entry (use `swap_remove`, since order within a bucket doesn't matter), decrement `len`, and return the value. The tests define the struct, `bucket_of` and an `insert`.
```rust starter
impl<V> ChainMap<V> {
    fn remove(&mut self, key: &str) -> Option<V> {
        let b = self.bucket_of(key);
        let pos = self.buckets[b].iter().position(|(k, _)| k == key)?;
        let (_, v) = self.buckets[b].swap_remove(pos);
        Some(v)
    }
}
```
```rust solution
impl<V> ChainMap<V> {
    fn remove(&mut self, key: &str) -> Option<V> {
        let b = self.bucket_of(key);
        let pos = self.buckets[b].iter().position(|(k, _)| k == key)?;
        let (_, v) = self.buckets[b].swap_remove(pos);
        self.len -= 1;
        Some(v)
    }
}
```
```rust tests
use std::hash::{DefaultHasher, Hash, Hasher};
struct ChainMap<V> { buckets: Vec<Vec<(String, V)>>, len: usize }
impl<V> ChainMap<V> {
    fn new() -> Self { ChainMap { buckets: (0..4).map(|_| Vec::new()).collect(), len: 0 } }
    fn bucket_of(&self, key: &str) -> usize { let mut h = DefaultHasher::new(); key.hash(&mut h); (h.finish() % self.buckets.len() as u64) as usize }
    fn insert(&mut self, key: &str, v: V) { let b = self.bucket_of(key); if let Some(e) = self.buckets[b].iter_mut().find(|(k, _)| k == key) { e.1 = v; } else { self.buckets[b].push((key.to_string(), v)); self.len += 1; } }
    fn get(&self, key: &str) -> Option<&V> { self.buckets[self.bucket_of(key)].iter().find(|(k, _)| k == key).map(|(_, v)| v) }
}

fn main() {
    let mut m = ChainMap::new();
    for (i, w) in ["a", "b", "c", "d", "e", "f"].iter().enumerate() { m.insert(w, i); }
    check_eq!(m.remove("c"), Some(2));
    check_eq!(m.remove("c"), None);
    check_eq!(m.len, 5);
    check_eq!(m.get("d"), Some(&3));
    check_eq!(m.remove("zz"), None);
    check_eq!(m.len, 5);
    let total: usize = m.buckets.iter().map(Vec::len).sum();
    check_eq!(total, m.len);
    cm::done();
}
```
- **L3–L4** Only the key's own bucket can contain it; `?` returns `None` if it's absent.
- **L5** `swap_remove` is O(1): the bucket's last entry fills the gap. Destructuring the removed `(String, V)` drops the key and keeps the value.
- **L6** Keep the entry count in sync. The starter forgot, so `len` claimed 6 entries when the buckets held 5 — and since `len` drives resizing, the map would grow too early forever after. Invariants that span several fields are where bugs hide.
:::

## 17.5 Heaps and union-find

A **binary heap** stores a complete binary tree in an array: the children of index `i` are at `2i + 1` and `2i + 2`, its parent at `(i − 1) / 2`. A max-heap keeps every parent ≥ its children. `push` appends and **sifts up**; `pop` swaps the root with the last element, removes it, and **sifts down**.

```rust
struct MaxHeap { data: Vec<i32> }

impl MaxHeap {
    fn push(&mut self, x: i32) {
        self.data.push(x);
        let mut i = self.data.len() - 1;
        while i > 0 {
            let parent = (i - 1) / 2;
            if self.data[i] <= self.data[parent] { break; }
            self.data.swap(i, parent);
            i = parent;
        }
    }

    fn pop(&mut self) -> Option<i32> {
        let last = self.data.len().checked_sub(1)?;
        self.data.swap(0, last);
        let top = self.data.pop();
        let mut i = 0;
        loop {
            let (l, r) = (2 * i + 1, 2 * i + 2);
            let mut largest = i;
            if l < self.data.len() && self.data[l] > self.data[largest] { largest = l; }
            if r < self.data.len() && self.data[r] > self.data[largest] { largest = r; }
            if largest == i { break; }
            self.data.swap(i, largest);
            i = largest;
        }
        top
    }
}

fn main() {
    let mut h = MaxHeap { data: vec![] };
    for x in [5, 1, 9, 3, 7, 2, 8] { h.push(x); }
    println!("array layout: {:?}", h.data);
    let sorted: Vec<i32> = std::iter::from_fn(|| h.pop()).collect();
    println!("popped: {sorted:?}");
}
```

**Union-find** (disjoint-set union) tracks a partition of elements into groups and answers "are a and b in the same group?" in nearly O(1). Each element points to a parent; the root of its tree identifies the group. Two optimisations make it extremely fast: **path compression** (during `find`, point nodes directly at the root) and **union by size** (attach the smaller tree under the larger). It powers Kruskal's minimum spanning tree, connected components, and percolation simulations.

:::quiz single
In an array-based binary heap, where are the children of index 4?
- [ ] 5 and 6
- [x] 9 and 10
- [ ] 8 and 9
- [ ] 2 and 3
> `2i + 1 = 9` and `2i + 2 = 10`.
:::

:::quiz multi
Which statements about union-find are true?
- [x] Two elements are in the same group if they have the same root
- [x] Path compression flattens trees during `find`
- [x] Union by size keeps trees shallow
- [ ] It can efficiently split a group in two
> Union-find only merges. Splitting requires other structures.
:::

:::exercise Union-find with path compression
Implement `struct Dsu { parent: Vec<usize>, size: Vec<usize>, groups: usize }` with `fn new(n) -> Self` (every element its own group), `fn find(&mut self, x) -> usize` with **path compression**, and `fn union(&mut self, a, b) -> bool` which merges the groups of `a` and `b` **by size** (smaller root under larger) and returns `false` if they were already together. Keep `groups` up to date.
```rust starter
struct Dsu { parent: Vec<usize>, size: Vec<usize>, groups: usize }

impl Dsu {
    fn new(n: usize) -> Self { Dsu { parent: (0..n).collect(), size: vec![1; n], groups: n } }
    fn find(&mut self, x: usize) -> usize {
        if self.parent[x] == x { x } else { self.find(self.parent[x]) }
    }
    fn union(&mut self, a: usize, b: usize) -> bool {
        self.parent[a] = b;
        self.groups -= 1;
        true
    }
}
```
```rust solution
struct Dsu { parent: Vec<usize>, size: Vec<usize>, groups: usize }

impl Dsu {
    fn new(n: usize) -> Self {
        Dsu { parent: (0..n).collect(), size: vec![1; n], groups: n }
    }
    fn find(&mut self, x: usize) -> usize {
        let mut root = x;
        while self.parent[root] != root {
            root = self.parent[root];
        }
        let mut cur = x;
        while self.parent[cur] != root {
            let next = self.parent[cur];
            self.parent[cur] = root;
            cur = next;
        }
        root
    }
    fn union(&mut self, a: usize, b: usize) -> bool {
        let (mut ra, mut rb) = (self.find(a), self.find(b));
        if ra == rb {
            return false;
        }
        if self.size[ra] < self.size[rb] {
            std::mem::swap(&mut ra, &mut rb);
        }
        self.parent[rb] = ra;
        self.size[ra] += self.size[rb];
        self.groups -= 1;
        true
    }
}
```
```rust tests
fn main() {
    let mut d = Dsu::new(6);
    check!(d.union(0, 1));
    check!(d.union(1, 2));
    check!(!d.union(0, 2));
    check!(d.union(3, 4));
    check_eq!(d.groups, 3);
    check!(d.find(0) == d.find(2));
    check!(d.find(0) != d.find(3));
    check!(d.union(4, 0));
    check_eq!(d.groups, 2);
    let root = d.find(3);
    check_eq!(d.size[root], 5);
    let mut big = Dsu::new(100_000);
    for i in 1..100_000 { big.union(i - 1, i); }
    check_eq!(big.groups, 1);
    check_eq!(big.find(0), big.find(99_999));
    cm::done();
}
```
- **L7–L18** Two passes: find the root, then point every node on the path directly at it, so future finds are one step. Iterative, so even a long chain can't overflow the stack. The starter's recursive `find` had no compression.
- **L20–L23** Work with **roots**, not the elements themselves. The starter linked `a` itself to `b`, detaching `a` from its own group and corrupting the structure, and counted already-joined pairs as merges.
- **L24–L26** Union by size: hang the smaller tree under the larger one so depths stay logarithmic even before compression.
- **L27–L30** Link, update the root's size, and count the merge.
:::

## 17.6 A trie: sharing the beginnings of words

How does a phone suggest words after two letters? A sorted list works, but there's a structure made for it. A **trie** (say "try") is a tree in which each *edge* is a letter. All words with the same beginning share the same path.

```rust
use std::collections::BTreeMap;

#[derive(Default, Debug)]
struct Trie { children: BTreeMap<char, Trie>, is_word: bool }

impl Trie {
    fn insert(&mut self, word: &str) {
        let mut node = self;
        for c in word.chars() {
            node = node.children.entry(c).or_default();
        }
        node.is_word = true;
    }

    fn contains(&self, word: &str) -> bool {
        self.node(word).is_some_and(|n| n.is_word)
    }

    fn node(&self, prefix: &str) -> Option<&Trie> {
        prefix.chars().try_fold(self, |n, c| n.children.get(&c))
    }
}

fn main() {
    let mut t = Trie::default();
    for w in ["rust", "ruby", "run", "go"] { t.insert(w); }
    println!("{} {} {}", t.contains("run"), t.contains("ru"), t.node("ru").is_some());
    println!("letters after 'ru': {:?}", t.node("ru").unwrap().children.keys().collect::<Vec<_>>());
}
```

Look at the ownership: each node owns its children through the map, so there's no `Box`, no `Rc` and no lifetime. `node = node.children.entry(c).or_default()` moves a mutable reference one step down the tree, which the borrow checker accepts, because the old reference isn't used again.

A lookup costs one step per letter, however many words are stored. The price is memory: a map per node. Real implementations pack long unbranched paths into one node (a *radix tree*).

| Task | Good choice |
|---|---|
| Is this exact word there? | `HashSet` |
| All words between "ca" and "cz" | `BTreeSet` and `range` |
| Suggestions for a prefix, routing by the longest prefix | trie |
| Words with a typing mistake | trie, or edit distance (Module 18) |

:::quiz single
The words "car", "cart" and "care" are in a trie of single letters. How many nodes are there, without the root?
- [ ] 11
- [x] 5
- [ ] 4
- [ ] 3
> c, a, r, t and e. The first three are shared by all the words.
:::

:::exercise Autocomplete
Add `fn complete(&self, prefix: &str) -> Vec<String>` to the trie: all stored words that start with `prefix`, in alphabetical order. (A `BTreeMap` already hands out its keys in order.)
:::hint Hint
First walk to the node of the prefix. Then a recursive helper carries the word built so far, and pushes it whenever `is_word` is set.
:::
```rust starter
use std::collections::BTreeMap;

#[derive(Default)]
struct Trie { children: BTreeMap<char, Trie>, is_word: bool }

impl Trie {
    fn insert(&mut self, word: &str) {
        let mut node = self;
        for c in word.chars() { node = node.children.entry(c).or_default(); }
        node.is_word = true;
    }
    fn complete(&self, prefix: &str) -> Vec<String> {
        let mut out = Vec::new();
        if self.is_word { out.push(prefix.to_string()); }
        out
    }
}
```
```rust solution
use std::collections::BTreeMap;

#[derive(Default)]
struct Trie { children: BTreeMap<char, Trie>, is_word: bool }

impl Trie {
    fn insert(&mut self, word: &str) {
        let mut node = self;
        for c in word.chars() { node = node.children.entry(c).or_default(); }
        node.is_word = true;
    }
    fn complete(&self, prefix: &str) -> Vec<String> {
        let mut out = Vec::new();
        let start = prefix.chars().try_fold(self, |n, c| n.children.get(&c));
        if let Some(node) = start {
            node.collect(&mut prefix.to_string(), &mut out);
        }
        out
    }
    fn collect(&self, word: &mut String, out: &mut Vec<String>) {
        if self.is_word { out.push(word.clone()); }
        for (&c, child) in &self.children {
            word.push(c);
            child.collect(word, out);
            word.pop();
        }
    }
}
```
```rust tests
fn main() {
    let mut t = Trie::default();
    for w in ["run", "rust", "ruby", "go", "ru"] { t.insert(w); }
    check_eq!(t.complete("ru"), vec!["ru", "ruby", "run", "rust"]);
    check_eq!(t.complete("rus"), vec!["rust"]);
    check_eq!(t.complete("x"), Vec::<String>::new());
    check_eq!(t.complete("").len(), 5);
    cm::done();
}
```
- **L14** Follow the prefix. A missing letter gives `None`, and the list stays empty.
- **L21** A word can end in the middle of the tree: "ru" is a word and also the start of others.
- **L22–L26** One shared `String` grows and shrinks along the path, so only the finished words are copied.
:::

## This module on one page

- Trees: `Option<Box<Node>>`. Parents own children.
- Graphs and anything with cycles: nodes in a `Vec`, links as indices.
- Doubly linked lists are the hard case. You seldom need one.
- A hash map is an array of buckets with a good hash function and a limit on how full it gets.
- Contiguous memory beats clever pointers on modern processors.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Learning Rust by writing a doubly linked list | begin with a tree or an arena |
| `Rc<RefCell<Node>>` for a graph | `Vec<Node>` with `usize` links |
| Recursion in `Drop` for a long list | an iterative `Drop` |

## Module project: an LRU cache

**Goal.** Build a **least-recently-used cache** with O(1) `get` and `put`: when it's full, inserting evicts the entry that hasn't been used for the longest time. The classic design combines a hash map (key → slot) with a **doubly linked list** ordered by recency. In Rust, the list lives in an **arena** — a `Vec` of nodes linked by indices — so there are no `Rc`s, no `RefCell`s and no `unsafe`. An evicted entry's slot is reused immediately for the new entry, so the arena never grows beyond the capacity. A simulation then feeds the cache a skewed ("Zipf-like") request stream and reports hit rates for several capacities.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::HashMap;

const NIL: usize = usize::MAX;

struct Entry<V> {
    key: u64,
    value: V,
    prev: usize,
    next: usize,
}

struct Lru<V> {
    map: HashMap<u64, usize>,
    nodes: Vec<Entry<V>>,
    head: usize,
    tail: usize,
    capacity: usize,
    hits: u64,
    misses: u64,
}

impl<V> Lru<V> {
    fn new(capacity: usize) -> Self {
        assert!(capacity > 0, "capacity must be positive");
        Lru { map: HashMap::with_capacity(capacity), nodes: Vec::with_capacity(capacity),
              head: NIL, tail: NIL, capacity, hits: 0, misses: 0 }
    }

    fn unlink(&mut self, i: usize) {
        let (p, n) = (self.nodes[i].prev, self.nodes[i].next);
        if p == NIL { self.head = n } else { self.nodes[p].next = n }
        if n == NIL { self.tail = p } else { self.nodes[n].prev = p }
    }

    fn push_front(&mut self, i: usize) {
        self.nodes[i].prev = NIL;
        self.nodes[i].next = self.head;
        if self.head != NIL { self.nodes[self.head].prev = i }
        self.head = i;
        if self.tail == NIL { self.tail = i }
    }

    fn get(&mut self, key: u64) -> Option<&V> {
        match self.map.get(&key).copied() {
            Some(i) => {
                self.hits += 1;
                self.unlink(i);
                self.push_front(i);
                Some(&self.nodes[i].value)
            }
            None => {
                self.misses += 1;
                None
            }
        }
    }

    fn put(&mut self, key: u64, value: V) -> Option<(u64, V)> {
        if let Some(&i) = self.map.get(&key) {
            self.nodes[i].value = value;
            self.unlink(i);
            self.push_front(i);
            return None;
        }
        let entry = Entry { key, value, prev: NIL, next: NIL };
        if self.map.len() == self.capacity {
            let lru = self.tail;
            self.unlink(lru);
            let old = std::mem::replace(&mut self.nodes[lru], entry);
            self.map.remove(&old.key);
            self.map.insert(key, lru);
            self.push_front(lru);
            return Some((old.key, old.value));
        }
        self.nodes.push(entry);
        let i = self.nodes.len() - 1;
        self.map.insert(key, i);
        self.push_front(i);
        None
    }

    fn keys_by_recency(&self) -> Vec<u64> {
        let mut out = Vec::new();
        let mut i = self.head;
        while i != NIL {
            out.push(self.nodes[i].key);
            i = self.nodes[i].next;
        }
        out
    }
}

fn zipf_stream(n: usize, universe: u64, seed: u64) -> Vec<u64> {
    let mut x = seed;
    (0..n).map(|_| {
        x ^= x << 13; x ^= x >> 7; x ^= x << 17;
        let u = (x >> 11) as f64 / (1u64 << 53) as f64;
        ((universe as f64).powf(u) as u64).min(universe)
    }).collect()
}

fn main() {
    let mut c: Lru<String> = Lru::new(3);
    for k in [1, 2, 3] { c.put(k, format!("page{k}")); }
    c.get(1);
    let ev = c.put(4, "page4".into());
    println!("evicted {ev:?}; recency order {:?}", c.keys_by_recency());
    c.put(3, "page3-v2".into());
    println!("after updating 3: {:?}, get(3) = {:?}", c.keys_by_recency(), c.get(3));

    let requests = zipf_stream(200_000, 10_000, 99);
    println!("\n{:>9} {:>9}", "capacity", "hit rate");
    for cap in [10, 100, 1_000, 5_000] {
        let mut cache: Lru<()> = Lru::new(cap);
        for &k in &requests {
            if cache.get(k).is_none() {
                cache.put(k, ());
            }
        }
        let rate = cache.hits as f64 / (cache.hits + cache.misses) as f64;
        println!("{cap:>9} {:>8.1}%", rate * 100.0);
    }
}
```
- **L3** A sentinel index meaning "no node", playing the role of a null pointer.
- **L5–L10** Each entry stores its key (needed to remove it from the map on eviction) and the indices of its neighbours.
- **L12–L20** The cache: the map finds a key's slot in O(1); `head` is the most recently used entry, `tail` the least; the counters record hits and misses.
- **L29–L33** Unlinking a node patches its neighbours (or `head`/`tail` at the ends): a few index updates, O(1).
- **L35–L41** Pushing to the front makes a node the most recent.
- **L43–L56** A hit moves the entry to the front. `copied()` turns `Option<&usize>` into `Option<usize>`, ending the borrow of the map before we mutate the list.
- **L59–L64** Updating an existing key also refreshes its recency.
- **L65–L74** When full, the least recently used entry (the tail) is unlinked, and the new entry is written **into its slot** with `mem::replace`, which hands back the old entry so it can be removed from the map and returned to the caller.
- **L75–L80** Otherwise the arena grows by one node.
- **L82–L90** Walk the list from most to least recent.
- **L93–L100** A skewed request stream: `universe^u` for uniform `u` makes small keys far more popular, roughly like real web traffic.
- **L103–L109** The small demonstration: after using key 1, inserting key 4 evicts 2, the least recently used.
- **L111–L122** The hit-rate experiment: a cache holding 1% of the keys serves over a third of the requests, because popularity is concentrated.

Output:

```text
evicted Some((2, "page2")); recency order [4, 1, 3]
after updating 3: [3, 4, 1], get(3) = Some("page3-v2")

 capacity  hit rate
       10      9.7%
      100     35.5%
     1000     65.7%
     5000     88.1%
```
:::

## Twenty books, one chapter

:::merge
all: Shape your data so that everything has one owner. Where that's impossible, own the nodes in one place and link them by index.
progrust | builds a binary tree with an enum and gives it an iterator.
inaction | admits early that cyclic structures are one of Rust's difficult corners, and later writes an index on disk.
rustaceans | shows the tools that library authors use for such structures: raw pointers, ownership markers and drop checks.
lists | is one long lesson about this module's first section: six linked lists, from naive to production quality, with every compiler error on the way.
nomicon | Containers with unsafe code, done properly *(Implementing Vec; Implementing Arc and Mutex)*
effective | Choosing among reference and pointer types *(Item 8)*
differ: *The Rust Book* isn't in this list: it uses data structures but doesn't build the classic ones. *Too Many Lists* stops at lists. So this module goes further than all of them.
:::
