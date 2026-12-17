# Cheat sheet

The essentials of the whole course on one page. Each section links back to its module.

## Cargo and the toolchain ([Module 1](modules/01-how-rust-works.html), [Module 16](modules/16-modules-cargo-testing.html), [Module 28](modules/28-rust-in-practice.html))

| Purpose | Command |
|---|---|
| new project | `cargo new name` (binary) · `cargo new --lib name` |
| build / run | `cargo build` · `cargo run -- args` · `cargo build --release` |
| check quickly | `cargo check` (type-check without code generation) |
| test | `cargo test` · `cargo test name_filter` · `cargo test -- --nocapture` |
| lint and format | `cargo clippy -- -D warnings` · `cargo fmt` |
| docs | `cargo doc --open` |
| dependencies | `cargo add serde --features derive` · `cargo update` · `cargo tree` |
| undefined behaviour | `cargo +nightly miri test` |
| toolchains | `rustup update` · `rustup target add wasm32-unknown-unknown` |

## Types and sizes on 64-bit targets ([Module 2](modules/02-data-in-memory.html), [Module 8](modules/08-structs-and-methods.html))

| Type | Bytes | Notes |
|---|---|---|
| `i8 i16 i32 i64 i128` / `u8 … u128` | 1 2 4 8 16 | overflow panics in debug builds and wraps in release; use `checked_`, `wrapping_`, `saturating_` |
| `isize` / `usize` | 8 | pointer-sized; indices and lengths are `usize` |
| `f32` / `f64` | 4 / 8 | IEEE-754; `f64` is the default; `total_cmp` for sorting |
| `bool` / `char` | 1 / 4 | `char` is a Unicode scalar value, not a byte |
| `&T`, `&mut T`, `Box<T>` | 8 | thin pointers (never null) |
| `&[T]`, `&str`, `Box<[T]>` | 16 | pointer + length |
| `&dyn Trait`, `Box<dyn Trait>` | 16 | pointer + vtable |
| `String`, `Vec<T>` | 24 | pointer + capacity + length (heap buffer) |
| `Option<&T>`, `Option<Box<T>>` | 8 | null-pointer optimisation |
| `()`, `PhantomData<T>`, `struct Unit;` | 0 | zero-sized types |

## Ownership and borrowing rules ([Modules 5–6](modules/05-ownership.html), [Module 11](modules/11-lifetimes.html))

1. Each value has exactly **one owner**; when the owner goes out of scope, the value is **dropped**.
2. Assignment and passing by value **move** non-`Copy` values; the old binding can't be used afterwards. `Copy` types (integers, floats, `bool`, `char`, shared references, tuples and arrays of `Copy` types) are copied.
3. At any time, a value may have **either** any number of shared borrows `&T` **or** exactly one mutable borrow `&mut T`.
4. References must never **outlive** the value they point to; lifetimes `'a` name those scopes so the compiler can check them.
5. `clone()` makes an explicit deep copy; `Rc`/`Arc` share ownership; `RefCell`/`Mutex` allow mutation behind shared references, with checks at run time.

## Choosing a smart pointer or wrapper ([Module 15](modules/15-smart-pointers.html), [Module 20](modules/20-concurrency.html))

| Need | Single thread | Across threads |
|---|---|---|
| one owner, heap allocation | `Box<T>` | `Box<T>` |
| shared ownership | `Rc<T>` | `Arc<T>` |
| mutate through a shared reference | `Cell<T>` (Copy), `RefCell<T>` | `Mutex<T>`, `RwLock<T>`, atomics |
| back-references without cycles | `Weak<T>` | `Weak<T>` (from `Arc`) |
| initialise once | `OnceCell<T>` | `OnceLock<T>`, `LazyLock<T>` |

## Error handling ([Module 10](modules/10-error-handling.html), [Module 28](modules/28-rust-in-practice.html))

| Situation | Tool |
|---|---|
| a value may be absent | `Option<T>`: `?`, `map`, `and_then`, `unwrap_or`, `ok_or` |
| an operation may fail | `Result<T, E>`: `?`, `map_err`, `unwrap_or_else`, `ok` |
| a bug or broken invariant | `panic!`, `unreachable!`, `assert!`, `expect("why")` |
| library errors | an enum implementing `Display` and `std::error::Error` (thiserror) |
| application errors | `Box<dyn Error>` or anyhow, with context messages |

## Iterator adapters ([Module 14](modules/14-closures-and-iterators.html))

| Create | Transform | Consume |
|---|---|---|
| `iter()`, `iter_mut()`, `into_iter()` | `map`, `filter`, `filter_map`, `flat_map` | `collect`, `sum`, `product`, `count` |
| `0..n`, `(0..).step_by(2)` | `enumerate`, `zip`, `chain`, `rev` | `fold`, `reduce`, `min_by`, `max_by_key` |
| `chars()`, `bytes()`, `lines()`, `split(',')` | `take`, `skip`, `take_while`, `skip_while` | `any`, `all`, `find`, `position` |
| `windows(k)`, `chunks(k)` | `peekable`, `scan`, `inspect`, `cloned`, `copied` | `for` loops, `last`, `nth`, `partition` |

## Collections ([Module 12](modules/12-collections.html))

| Collection | Use for | Key operations |
|---|---|---|
| `Vec<T>` | the default sequence | `push`, `pop`, `insert`, `sort`, `binary_search`, `dedup`, `retain` |
| `VecDeque<T>` | queues, sliding windows | `push_front/back`, `pop_front/back` |
| `HashMap<K, V>` | lookup by key, O(1) on average | `entry(k).or_insert(v)`, `get`, `remove` |
| `BTreeMap<K, V>` | sorted keys, range queries | `range(a..b)`, `first_key_value` |
| `HashSet<T>`, `BTreeSet<T>` | membership, set algebra | `insert`, `contains`, `union`, `intersection` |
| `BinaryHeap<T>` | priority queues (max-heap; `Reverse` for min) | `push`, `pop`, `peek` |

## Traits you meet everywhere ([Module 13](modules/13-generics-and-traits.html), [Module 25](modules/25-advanced-traits-and-types.html))

| Trait | Means | Usually |
|---|---|---|
| `Debug` / `Display` | printable with `{:?}` / `{}` | derive `Debug`; implement `Display` |
| `Clone` / `Copy` | explicit / implicit duplication | derive |
| `PartialEq`, `Eq`, `PartialOrd`, `Ord`, `Hash` | comparisons and hashing | derive |
| `Default` | a sensible empty value | derive or implement |
| `From` / `Into`, `TryFrom` | conversions | implement `From`; get `Into` free |
| `AsRef`, `Borrow`, `Deref` | cheap views | for wrapper and smart-pointer types |
| `Iterator`, `IntoIterator` | iteration and `for` loops | implement `next` |
| `Drop` | cleanup at end of scope | rarely needed (RAII) |
| `Send` / `Sync` | safe to move / share across threads | automatic |
| `Add`, `Mul`, `Index`, `Neg`, … | operators | implement for numeric types |

## Concurrency and async ([Modules 20–21](modules/20-concurrency.html))

| Tool | Use |
|---|---|
| `thread::scope` with `s.spawn` | threads that borrow local data |
| `thread::spawn` with a `move` closure, then `join()` | independent threads that own their data |
| `mpsc::channel()` | message passing between threads |
| `Arc<Mutex<T>>` | shared mutable state |
| `AtomicUsize` etc. | lock-free counters and flags |
| `rayon`: `par_iter()` | data parallelism in one line |
| `async fn` / `.await` | many concurrent I/O tasks on few threads (tokio) |

## Unsafe superpowers ([Module 22](modules/22-unsafe-rust.html))

Inside `unsafe { }` you may: dereference raw pointers, call `unsafe` functions (including FFI), access mutable statics, implement `unsafe` traits, and access union fields. Everything else is still checked. Write a `// SAFETY:` comment explaining why each block is sound, keep blocks small, wrap them in safe APIs, and test with Miri.
