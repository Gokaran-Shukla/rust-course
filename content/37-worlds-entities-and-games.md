---
title: "Worlds in Motion: Entities, Dungeons and Games"
part: Part VI · The Complete Picture
focus: ★ Design
time: 11 h
summary: How simulations and games are organised in Rust. A loop with fixed time steps; entities, components and systems, and why this design suits the borrow checker; generational keys that notice deleted things; random dungeons that are the same for the same seed; distance maps for hunting and fleeing; lines of sight. The project is a dungeon that plays itself.
tag: Hundreds of things that move and meet: the design behind games and simulations, in plain Rust.
first: 1,2
---

A game world is the hardest test for a design: many things, all changing, all influencing each other. In languages with inheritance people build a tree of classes, and regret it. This module shows the design that most Rust engines use, and it is useful far beyond games: in simulations of traffic, crowds or particles, and in user interfaces.

:::start
plain: Imagine a theatre. The entities are the actors, and an actor is only a number on a list. The components are properties on separate sheets: one sheet says who stands where, another one who carries what. A system is a stagehand who takes the two sheets he needs and works through them from top to bottom. Nobody needs to know the whole play.
can: write a loop whose speed doesn't depend on the computer
can: store many different things without a tree of classes
can: generate a random map that comes out the same every time
can: let hundreds of monsters find the hero with a single search
words: struct, trait object, vector, index, cache line, breadth-first search, invariant, borrow checker
:::

## 37.1 Time in equal steps

The simplest loop multiplies every movement by the time since the last picture. It works until a computer stutters: one long step, and the ball has flown through the wall. The result also depends on the speed of the computer, so nothing can be repeated.

The better way is a **fixed time step**. The simulation always advances by the same amount, for example 1/60 s. An account collects the real time that has passed, and as many steps are made as the account can pay for. The rest stays in the account.

:::exercise The time account
Finish `Clock`. `advance(elapsed)` receives the real time in microseconds and returns how many steps to simulate now. The remainder is kept for the next call. But if the simulation can't keep up, the debt would grow and grow. So return at most `max` steps, and in this case forget the rest of the debt.
:::hint Hint
Add to the account, divide, keep the remainder. If the quotient is larger than `max`, set the account to 0.
:::
```rust starter
struct Clock { step: u64, max: u64, account: u64 }

impl Clock {
    fn new(step: u64, max: u64) -> Self { Clock { step, max, account: 0 } }
    fn advance(&mut self, elapsed: u64) -> u64 {
        elapsed / self.step
    }
}
```
```rust solution
struct Clock { step: u64, max: u64, account: u64 }

impl Clock {
    fn new(step: u64, max: u64) -> Self { Clock { step, max, account: 0 } }
    fn advance(&mut self, elapsed: u64) -> u64 {
        self.account += elapsed;
        let steps = self.account / self.step;
        self.account %= self.step;
        if steps > self.max { self.account = 0; }
        steps.min(self.max)
    }
}
```
```rust tests
fn main() {
    let mut c = Clock::new(100, 5);
    check_eq!((c.advance(60), c.advance(60), c.advance(60), c.advance(20)), (0, 1, 0, 1));
    let mut d = Clock::new(16, 5);
    let total: u64 = (0..1000).map(|_| d.advance(10)).sum();
    check_eq!(total, 625);
    check_eq!(c.advance(100_050), 5);
    check_eq!(c.advance(60), 0);
    cm::done();
}
```
- **L6–L8** Pay in, take out whole steps, keep the change. The starter threw the change away: with 10 µs per call and steps of 16 µs, its world would stand still.
- **L9** Without this line a slow computer would fall further behind with every picture, and would have still more to do in the next one. Programmers call it the "spiral of death".
- For a smooth picture, draw a position *between* the last two states: `account / step` tells you how far.
:::

:::quiz single
Which advantage does the fixed step have for tests?
- [ ] The tests run faster
- [x] The same inputs always give exactly the same world, so a bug can be repeated
- [ ] No tests are needed
- [ ] Floating-point errors disappear
> Many games record only the inputs for a replay, not the positions. This works only if the simulation is deterministic: fixed steps, own random numbers, and no iteration over a `HashMap`, whose order changes.
:::

## 37.2 Entities, components, systems

A tree of classes asks: what *is* a thing? A burning door that talks is a door, a light and a character. No tree has a place for it. The **ECS** asks instead: what does a thing *have*?

- An **entity** is just a number.
- A **component** is a piece of data: a position, a health, a sprite. Each kind has its own table.
- A **system** is a function that runs over all the entities with certain components.

```rust
#[derive(Default)]
struct World {
    name: Vec<&'static str>,
    pos: Vec<Option<(i32, i32)>>,
    speed: Vec<Option<(i32, i32)>>,
    health: Vec<Option<i32>>,
    burning: Vec<Option<i32>>,                       // damage per step
}
impl World {
    fn spawn(&mut self, name: &'static str) -> usize {
        self.name.push(name);
        self.pos.push(None); self.speed.push(None); self.health.push(None); self.burning.push(None);
        self.name.len() - 1
    }
}
fn movement(pos: &mut [Option<(i32, i32)>], speed: &[Option<(i32, i32)>]) {
    for (p, v) in pos.iter_mut().zip(speed) {
        if let (Some(p), Some(v)) = (p, v) { p.0 += v.0; p.1 += v.1; }
    }
}
fn fire(health: &mut [Option<i32>], burning: &[Option<i32>]) {
    for (h, b) in health.iter_mut().zip(burning) {
        if let (Some(h), Some(b)) = (h, b) { *h -= b; }
    }
}
fn main() {
    let mut w = World::default();
    let bird = w.spawn("bird");
    w.pos[bird] = Some((0, 5)); w.speed[bird] = Some((2, 0));
    let door = w.spawn("burning door");
    w.pos[door] = Some((3, 3)); w.health[door] = Some(20); w.burning[door] = Some(4);
    let ghost = w.spawn("burning ghost");
    w.pos[ghost] = Some((9, 9)); w.speed[ghost] = Some((-1, -1)); w.health[ghost] = Some(9); w.burning[ghost] = Some(1);
    for _ in 0..3 {
        movement(&mut w.pos, &w.speed);
        fire(&mut w.health, &w.burning);
    }
    for e in 0..w.name.len() { println!("{:14} at {:?}, health {:?}", w.name[e], w.pos[e].unwrap(), w.health[e]); }
}
```

There are no classes "BurningDoor" and "BurningGhost". Fire works for everything with a health and a flame, also for things that somebody invents next year.

**Why it suits Rust.** `movement` borrows one table mutably and another one shared. The compiler sees that they are different fields, so there's no conflict. With objects that point to each other you would need `Rc<RefCell<…>>` everywhere (section 35.5). From the parameters you can also see which systems touch different tables, and those can run *in parallel*. Engines like Bevy do this automatically.

**Why it's fast.** `movement` runs through two dense tables and loads only positions and speeds into the cache, not names and pictures (section 19.2).

One gap remains. If entity 7 dies and its number is given to a new one, an old note "the arrow follows number 7" now points to the wrong thing. The cure is a **generation** counter:

:::exercise Keys that notice a deletion
Finish `Slots<T>`. `insert` returns a `Key`, `get` finds the value, and `remove` deletes it and makes the place free for the next one. An old key must *never* find a new value.
:::hint Hint
Increase the generation of a place when it is emptied. A key is valid only if its generation is the one of the place.
:::
```rust starter
#[derive(Clone, Copy, PartialEq, Debug)]
struct Key { index: usize, generation: u32 }

struct Slots<T> { items: Vec<(u32, Option<T>)>, free: Vec<usize> }

impl<T> Slots<T> {
    fn new() -> Self { Slots { items: Vec::new(), free: Vec::new() } }
    fn insert(&mut self, value: T) -> Key {
        if let Some(index) = self.free.pop() {
            self.items[index].1 = Some(value);
            return Key { index, generation: self.items[index].0 };
        }
        self.items.push((0, Some(value)));
        Key { index: self.items.len() - 1, generation: 0 }
    }
    fn get(&self, k: Key) -> Option<&T> { self.items.get(k.index)?.1.as_ref() }
    fn remove(&mut self, k: Key) -> Option<T> {
        self.free.push(k.index);
        self.items.get_mut(k.index)?.1.take()
    }
}
```
```rust solution
#[derive(Clone, Copy, PartialEq, Debug)]
struct Key { index: usize, generation: u32 }

struct Slots<T> { items: Vec<(u32, Option<T>)>, free: Vec<usize> }

impl<T> Slots<T> {
    fn new() -> Self { Slots { items: Vec::new(), free: Vec::new() } }
    fn insert(&mut self, value: T) -> Key {
        if let Some(index) = self.free.pop() {
            self.items[index].1 = Some(value);
            return Key { index, generation: self.items[index].0 };
        }
        self.items.push((0, Some(value)));
        Key { index: self.items.len() - 1, generation: 0 }
    }
    fn get(&self, k: Key) -> Option<&T> {
        let (generation, value) = self.items.get(k.index)?;
        if *generation == k.generation { value.as_ref() } else { None }
    }
    fn remove(&mut self, k: Key) -> Option<T> {
        let slot = self.items.get_mut(k.index).filter(|s| s.0 == k.generation)?;
        let value = slot.1.take()?;
        slot.0 += 1;
        self.free.push(k.index);
        Some(value)
    }
}
```
```rust tests
fn main() {
    let mut s = Slots::new();
    let orc = s.insert("orc");
    let bat = s.insert("bat");
    check_eq!((s.get(orc), s.get(bat)), (Some(&"orc"), Some(&"bat")));
    check_eq!(s.remove(orc), Some("orc"));
    check_eq!(s.get(orc), None);
    check_eq!(s.remove(orc), None);
    let elf = s.insert("elf");
    check_eq!((elf.index, elf == orc), (orc.index, false));
    check_eq!((s.get(orc), s.get(elf)), (None, Some(&"elf")));
    let imp = s.insert("imp");
    check_eq!((imp.index, s.get(elf), s.get(bat)), (2, Some(&"elf"), Some(&"bat")));
    cm::done();
}
```
- **L9–L12** A free place is used again, so the table stays dense. The new key gets the *current* generation of the place.
- **L17–L18** The comparison is the whole trick: an old key carries an old number.
- **L21** An unknown or old key ends here with `None`, before anything is changed.
- **L22–L24** Empty the place, make all the existing keys to it invalid, and only then offer it. The starter put it on the free list twice when `remove` was called twice, and then two things would have shared one place.
- The crates `slotmap` and `generational-arena` offer this ready-made.
:::

:::quiz multi
Which statements about an ECS are true?
- [x] An entity has no data of its own; it is a key into the tables
- [x] New kinds of things often need no new code, only a new combination of components
- [ ] Every system must know all the components of an entity
- [x] Systems that change different tables can run at the same time
> For ten objects of two kinds, two structs are simpler. The ECS pays off when there are many things and many combinations.
:::

## 37.3 A random world that can be repeated

"Random" worlds come from a **seed**: the same seed gives the same world. That makes bugs repeatable, and players can share a level as a number. For this you need your own generator, because the default one of a library may change with the next version.

```rust
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {                               // xorshift64*
        self.0 ^= self.0 >> 12; self.0 ^= self.0 << 25; self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn range(&mut self, lo: usize, hi: usize) -> usize { lo + (self.next() >> 33) as usize % (hi - lo) }
}
#[derive(Clone, Copy)]
struct Room { x: usize, y: usize, w: usize, h: usize }
impl Room {
    fn centre(self) -> (usize, usize) { (self.x + self.w / 2, self.y + self.h / 2) }
    fn touches(self, o: Room) -> bool {
        self.x <= o.x + o.w && o.x <= self.x + self.w && self.y <= o.y + o.h && o.y <= self.y + self.h
    }
}
fn dungeon(seed: u64, w: usize, h: usize) -> (Vec<Vec<char>>, Vec<Room>) {
    let mut rng = Rng(seed);
    let mut map = vec![vec!['#'; w]; h];
    let mut rooms: Vec<Room> = Vec::new();
    for _ in 0..60 {
        let (rw, rh) = (rng.range(4, 10), rng.range(3, 5));
        let room = Room { x: rng.range(1, w - rw), y: rng.range(1, h - rh), w: rw, h: rh };
        if rooms.iter().any(|&o| room.touches(o)) { continue; }        // no room here: try again
        for row in &mut map[room.y..room.y + rh] { row[room.x..room.x + rw].fill('.'); }
        if let Some(&last) = rooms.last() {                            // a corridor to the room before
            let ((x1, y1), (x2, y2)) = (last.centre(), room.centre());
            for x in x1.min(x2)..=x1.max(x2) { map[y1][x] = '.'; }
            for y in y1.min(y2)..=y1.max(y2) { map[y][x2] = '.'; }
        }
        rooms.push(room);
    }
    (map, rooms)
}
fn main() {
    let (map, rooms) = dungeon(2026, 56, 14);
    for row in &map { println!("{}", row.iter().collect::<String>()); }
    println!("{} rooms; the same seed gives the same map: {}", rooms.len(), dungeon(2026, 56, 14).0 == map);
}
```

Every room is connected with the one before, so the whole map is connected *by construction*. That is better than generating something and checking afterwards. Other recipes: a random walk that digs caves; dividing the area again and again into halves; or a cellular automaton that turns noise into caves. The last one often leaves separate caves, and then you do have to check:

:::exercise How many separate caves?
Write `regions(map: &[&str]) -> usize`: the number of separate open areas. `.` is open, and only the four direct neighbours are connected. The starter counts open cells without an open neighbour on the left or above. That's wrong as soon as a cave is bent.
:::hint Hint
For each open cell that hasn't been seen: count one, and mark everything that can be reached from it with a stack.
:::
```rust starter
fn regions(map: &[&str]) -> usize {
    let g: Vec<&[u8]> = map.iter().map(|r| r.as_bytes()).collect();
    let mut n = 0;
    for y in 0..g.len() { for x in 0..g[y].len() {
        let left = x > 0 && g[y][x - 1] == b'.';
        let above = y > 0 && g[y - 1][x] == b'.';
        if g[y][x] == b'.' && !left && !above { n += 1; }
    } }
    n
}
```
```rust solution
fn regions(map: &[&str]) -> usize {
    let mut g: Vec<Vec<u8>> = map.iter().map(|r| r.bytes().collect()).collect();
    let mut n = 0;
    for y in 0..g.len() { for x in 0..g[y].len() {
        if g[y][x] != b'.' { continue; }
        n += 1;
        let mut stack = vec![(x, y)];
        while let Some((x, y)) = stack.pop() {
            if g.get(y).and_then(|r| r.get(x)) != Some(&b'.') { continue; }
            g[y][x] = b'#';
            stack.extend([(x + 1, y), (x.wrapping_sub(1), y), (x, y + 1), (x, y.wrapping_sub(1))]);
        }
    } }
    n
}
```
```rust tests
fn main() {
    check_eq!(regions(&["...", "###", "..."]), 2);
    check_eq!(regions(&["#.#", "..#", "###"]), 1);
    check_eq!(regions(&[".#.", ".#.", "..."]), 1);
    check_eq!(regions(&[".#", "#."]), 2);
    check_eq!(regions(&["##", "##"]), 0);
    check_eq!(regions(&[".....", ".###.", ".#.#.", ".###.", "....."]), 2);
    cm::done();
}
```
- **L2** A copy that we may paint over. It serves as the list of seen cells at the same time.
- **L9** One test for "outside" and "wall". `get` returns `None` outside.
- **L11** `wrapping_sub` turns −1 into a huge number, and `get` catches it. That saves four `if`s.
- With this function you can also *repair* a map: keep the largest region and fill in the others.
:::

## 37.4 One search for all the hunters

Twenty monsters want to reach the hero. Twenty searches would be the direct way. But the distances *from the hero* are the same for all of them. So calculate one **distance map**, starting at the hero, with a breadth-first search. Then each monster simply steps to a neighbour with a smaller number.

The map can do more. Start with *several* goals at distance 0 (all the exits), and everyone finds the nearest one. Multiply the numbers by −1.2 and run it again, and the monsters flee, cleverly, because they avoid dead ends.

:::exercise The distance map
Write `distances(map, start)`. It returns the number of steps from `start = (x, y)` for each cell, row by row, and `None` for walls and cells that can't be reached. The starter uses a stack and therefore finds *some* path, not the shortest one.
:::hint Hint
The only difference between depth-first and breadth-first is which end of the list you take from.
:::
```rust starter
fn distances(map: &[&str], start: (usize, usize)) -> Vec<Vec<Option<u32>>> {
    let open = |x: usize, y: usize| map.get(y).and_then(|r| r.as_bytes().get(x)) == Some(&b'.');
    let mut d: Vec<Vec<Option<u32>>> = map.iter().map(|r| vec![None; r.len()]).collect();
    d[start.1][start.0] = Some(0);
    let mut todo = vec![start];
    while let Some((x, y)) = todo.pop() {
        let next = d[y][x].map(|n| n + 1);
        for (a, b) in [(x + 1, y), (x.wrapping_sub(1), y), (x, y + 1), (x, y.wrapping_sub(1))] {
            if open(a, b) && d[b][a].is_none() { d[b][a] = next; todo.push((a, b)); }
        }
    }
    d
}
```
```rust solution
use std::collections::VecDeque;

fn distances(map: &[&str], start: (usize, usize)) -> Vec<Vec<Option<u32>>> {
    let open = |x: usize, y: usize| map.get(y).and_then(|r| r.as_bytes().get(x)) == Some(&b'.');
    let mut d: Vec<Vec<Option<u32>>> = map.iter().map(|r| vec![None; r.len()]).collect();
    d[start.1][start.0] = Some(0);
    let mut todo = VecDeque::from([start]);
    while let Some((x, y)) = todo.pop_front() {
        let next = d[y][x].map(|n| n + 1);
        for (a, b) in [(x + 1, y), (x.wrapping_sub(1), y), (x, y + 1), (x, y.wrapping_sub(1))] {
            if open(a, b) && d[b][a].is_none() { d[b][a] = next; todo.push_back((a, b)); }
        }
    }
    d
}
```
```rust tests
fn main() {
    let d = distances(&["....", ".##.", "...."], (0, 0));
    check_eq!((d[0][3], d[2][0], d[2][3], d[1][1]), (Some(3), Some(2), Some(5), None));
    let room = ["......"; 6];
    let d = distances(&room, (2, 3));
    let mut wrong = 0;
    for y in 0..6 { for x in 0..6 { if d[y][x] != Some((x.abs_diff(2) + y.abs_diff(3)) as u32) { wrong += 1; } } }
    check_eq!(wrong, 0);
    check_eq!(distances(&[".#."], (0, 0))[0], vec![Some(0), None, None]);
    cm::done();
}
```
- **L7–L8** Take from the front and put at the back. Then all the cells at distance 5 are finished before the first one at distance 6 is touched.
- **L9** Every neighbour is one step further.
- **L11** "Not seen yet" and "gets its number" happen together, so no cell gets into the queue twice.
- In an empty room the distance is |Δx| + |Δy|. The test compares with this formula: look for a case in which you *know* the answer.
:::

## 37.5 Who sees whom?

A monster should hunt only what it sees. Two cells see each other if no wall lies on the straight line between them. Bresenham's algorithm walks along such a line with integers only:

```rust
fn line(a: (i32, i32), b: (i32, i32)) -> Vec<(i32, i32)> {
    let (dx, dy) = ((b.0 - a.0).abs(), -(b.1 - a.1).abs());
    let (sx, sy) = ((b.0 - a.0).signum(), (b.1 - a.1).signum());
    let (mut p, mut err, mut out) = (a, dx + dy, vec![a]);
    while p != b {
        let e2 = 2 * err;
        if e2 >= dy { err += dy; p.0 += sx; }
        if e2 <= dx { err += dx; p.1 += sy; }
        out.push(p);
    }
    out
}
fn main() {
    let map = ["....................",
               "....................",
               ".......#............",
               ".......#............",
               "...@................",
               "...........##.......",
               "...................."];
    let wall = |(x, y): (i32, i32)| map[y as usize].as_bytes()[x as usize] == b'#';
    for (y, row) in map.iter().enumerate() {
        let shown: String = row.chars().enumerate().map(|(x, c)| {
            let l = line((3, 4), (x as i32, y as i32));
            if l[..l.len() - 1].iter().any(|&p| wall(p)) { ' ' } else { c }
        }).collect();
        println!("|{shown}|");
    }
}
```

The empty places behind the walls are the shadows. For a whole field of view this method is wasteful, because cells near the hero are visited again and again. **Shadow casting** goes outwards row by row and remembers only the angles that are still open.

:::quiz single
With this line algorithm it can happen that A sees B, but B doesn't see A. Why?
- [ ] A bug in the comparison of the coordinates
- [x] Rounding: the line from A to B can pass through other cells than the line from B to A
- [ ] The walls are transparent from one side
- [ ] Integers are too small
> In a game that feels unfair. Decide on one direction (always calculate from the smaller to the larger cell), or use an algorithm that is symmetric by design.
:::

## This module on one page

- Fixed time step: pay in the real time, take out whole steps, limit the debt.
- ECS: entity = number, component = table, system = function over tables.
- Generational keys: an old key never finds a new value.
- Own generator and seed: the same world every time.
- One distance map from the goal serves all the hunters.
- Line of sight: Bresenham, and beware of asymmetry.

**Common mistakes**

| Symptom | Likely cause |
|---|---|
| Things fly through walls on slow computers | steps of variable length |
| A replay goes its own way after some minutes | a `HashMap` was iterated, or a foreign random generator was used |
| The arrow hits somebody else | an index without a generation |
| The borrow checker refuses `self.move_all()` | split the world into tables, and pass only those that are needed |

## Module project: the dungeon that plays itself

**Goal.** Put it together: a random dungeon, a hero who goes to the amulet, and monsters that hunt him as soon as he comes close. Things that meet hit each other. The program plays the game without a player and shows the beginning and the end. The same seed must give the same story.

**Plan.** Components in tables: position, sign, health. Per turn: (1) the hero follows the distance map of the amulet, or hits a monster that stands next to him; (2) the monsters follow the distance map of the hero, if he is at most eight steps away; (3) the dead lose their position.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::VecDeque;

struct Rng(u64);
impl Rng {
    fn range(&mut self, lo: usize, hi: usize) -> usize {
        self.0 ^= self.0 >> 12; self.0 ^= self.0 << 25; self.0 ^= self.0 >> 27;
        lo + (self.0.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 33) as usize % (hi - lo)
    }
}
type P = (usize, usize);
struct World { open: Vec<Vec<bool>>, pos: Vec<Option<P>>, sign: Vec<char>, health: Vec<i32>, amulet: P }

impl World {
    fn new(seed: u64, w: usize, h: usize) -> World {
        let mut r = Rng(seed);
        let mut open = vec![vec![false; w]; h];
        let mut centres: Vec<P> = Vec::new();
        for _ in 0..7 {
            let (rw, rh) = (r.range(4, 9), r.range(3, 5));
            let (x, y) = (r.range(1, w - rw), r.range(1, h - rh));
            for row in &mut open[y..y + rh] { row[x..x + rw].fill(true); }
            let c = (x + rw / 2, y + rh / 2);
            if let Some(&l) = centres.last() {
                for row in &mut open[l.1.min(c.1)..=l.1.max(c.1)] { row[l.0] = true; }
                open[c.1][l.0.min(c.0)..=l.0.max(c.0)].fill(true);
            }
            centres.push(c);
        }
        let mut world = World { open, pos: vec![], sign: vec![], health: vec![], amulet: centres[6] };
        world.spawn('@', centres[0], 30);
        for &c in &centres[2..6] { if !world.pos.contains(&Some(c)) { world.spawn('m', c, 5); } }
        world
    }
    fn spawn(&mut self, sign: char, at: P, health: i32) {
        self.pos.push(Some(at)); self.sign.push(sign); self.health.push(health);
    }
    fn distances(&self, goal: P) -> Vec<Vec<u32>> {
        let mut d = vec![vec![u32::MAX; self.open[0].len()]; self.open.len()];
        d[goal.1][goal.0] = 0;
        let mut todo = VecDeque::from([goal]);
        while let Some(p) = todo.pop_front() {
            for q in around(p) {
                if self.open[q.1][q.0] && d[q.1][q.0] == u32::MAX { d[q.1][q.0] = d[p.1][p.0] + 1; todo.push_back(q); }
            }
        }
        d
    }
    /// One step downhill. If somebody stands there, hit him instead (monsters don't hit each other).
    fn act(&mut self, who: usize, d: &[Vec<u32>], hit: i32) {
        let Some(p) = self.pos[who] else { return };
        let Some(q) = around(p).into_iter().min_by_key(|q| d[q.1][q.0]) else { return };
        match self.pos.iter().position(|&o| o == Some(q)) {
            None => self.pos[who] = Some(q),
            Some(other) if self.sign[other] != self.sign[who] => self.health[other] -= hit,
            Some(_) => {}
        }
    }
    fn turn(&mut self) {
        let to_amulet = self.distances(self.amulet);
        self.act(0, &to_amulet, 3);
        self.bury();
        let to_hero = self.distances(self.pos[0].unwrap());
        for m in 1..self.pos.len() {
            if self.pos[m].is_some_and(|p| (1..=8).contains(&to_hero[p.1][p.0])) { self.act(m, &to_hero, 2); }
        }
        self.bury();
    }
    fn bury(&mut self) {
        for (p, h) in self.pos.iter_mut().zip(&self.health) { if *h <= 0 { *p = None; } }
    }
    fn show(&self) {
        for (y, row) in self.open.iter().enumerate() {
            let line: String = row.iter().enumerate().map(|(x, &o)| {
                let someone = self.pos.iter().position(|&p| p == Some((x, y))).map(|i| self.sign[i]);
                someone.unwrap_or(if (x, y) == self.amulet { '*' } else if o { '.' } else { '#' })
            }).collect();
            println!("{line}");
        }
    }
}
fn around((x, y): P) -> [P; 4] { [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)] }

fn main() {
    let mut w = World::new(7, 48, 14);
    w.show();
    let mut turns = 0;
    while w.pos[0].is_some_and(|p| p != w.amulet) && turns < 500 { w.turn(); turns += 1; }
    println!("... {turns} turns later ...");
    w.show();
    let monsters = w.pos[1..].iter().flatten().count();
    match w.pos[0] {
        Some(_) => println!("The hero has the amulet, {} health left. Monsters alive: {monsters}", w.health[0]),
        None => println!("The hero has fallen. Monsters alive: {monsters}"),
    }
}
```

- **L11** The whole world: a map and three tables. Entity 0 is the hero. "Dead" simply means "without a position".
- **L16–L28** Seven rooms, which may overlap here, each connected with the one before. So the amulet can always be reached.
- **L37–L47** One search from the goal. The border of the map is always wall, so `around` never leaves the map, and needs no tests.
- **L49–L57** The same rule for the hero and the monsters: go downhill; if the way is occupied by an enemy, hit. The table `d` alone decides *what* somebody wants.
- **L58–L67** The order of the systems is the rule of the game. `to_hero` is calculated after the hero has moved, once for all the monsters.
- **L68–L70** The dead are removed after each half of the turn, so nobody hits after his death.
- **L87** The limit of 500 turns protects against a situation in which nobody can move on.
- Try other seeds. The story changes, but for each seed it is always the same.
:::

**Extensions.** Potions as entities with a position and an effect; monsters that flee when their health is low (use the trick with −1.2); a field of view, so that the player knows only what he has seen; several levels.

## Twenty books, one chapter

:::merge
all: Describe things by what they have, keep the data in tables, and let small functions work through them.
handson | is the main source of topics here: it develops a dungeon crawler step by step, with an ECS library, map builders, a field of view and distance maps.
lists | teaches the lesson behind the generational keys: replace pointers by indices, and the borrow checker becomes a friend.
patterns | has short pages on the related ideas: composition instead of inheritance, and splitting a struct so that its parts can be borrowed separately.
progrust | gives the language tools: traits, iterators over several slices, and closures.
perfbook | explains why dense tables are fast, and how to measure it.
differ: Wolverson uses finished libraries (`bracket-lib` and `legion`) and quickly gets a window with graphics. Here everything is written in plain Rust and prints text, so that you see what such libraries do.
:::
