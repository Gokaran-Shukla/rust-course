Rust has many types for similar things, and that confuses everybody at first. Answer one or two questions, and you get a recommendation with an example.

<div class="chooser"></div>

## All at one glance

| I want to … | Take |
|---|---|
| own a text that changes / only read a text | `String` / `&str` |
| own a list / only read a list | `Vec<T>` / `&[T]` |
| look things up by name | `HashMap<K, V>`; sorted: `BTreeMap<K, V>` |
| say "maybe nothing" / "may fail" | `Option<T>` / `Result<T, E>` |
| have exactly one of several possibilities | `enum` |
| put something large or self-containing on the heap | `Box<T>` |
| have several owners in one thread / in several threads | `Rc<T>` / `Arc<T>` |
| change something that's shared, in one thread / several | `Rc<RefCell<T>>` / `Arc<Mutex<T>>` |
| count from several threads | `AtomicU64` |
| pass work from thread to thread | `mpsc::channel` |
| accept any type that can do something | `impl Trait`; mixed in one list: `Box<dyn Trait>` |

**If in doubt:** own the data (`String`, `Vec`) in structs, borrow (`&str`, `&[T]`) in function parameters, and only reach for `Rc`, `RefCell` or `Mutex` when the compiler and you agree that there's no simpler way.
