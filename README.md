# Rust Mastery: from first program to systems programming

An exhaustive, interactive, open Rust course in **37 modules (~454 hours)**. It starts at `fn main()` and works up through:

- how data sits in memory, and **ownership, borrowing and lifetimes** explained through stack-and-heap diagrams;
- enums and pattern matching, error handling, collections, traits and generics, closures and iterators, and smart pointers;
- data structures and algorithms written in idiomatic Rust, and performance engineering;
- fearless concurrency, async, and unsafe Rust;
- FFI, macros and advanced type-system techniques;
- I/O and networking, and a complete bytecode language implementation;
- professional practice: tooling, API design, testing, the ecosystem, `no_std` and WebAssembly.

**▶ Open the course website: https://gokaran-shukla.github.io/rust-course/**

## Friendly ways in

| You … | Go to |
|---|---|
| have never programmed | [Gentle Start](https://gokaran-shukla.github.io/rust-course/start.html): 14 short lessons in everyday language, up to a first real program |
| know another language | [Phrasebook](https://gokaran-shukla.github.io/rust-course/phrasebook.html): from Python, C++, Java and JavaScript |
| want to practise | [Drills](https://gokaran-shukla.github.io/rust-course/drills.html): 54 small tasks with tests and explained solutions |
| are building something | [Cookbook](https://gokaran-shukla.github.io/rust-course/cookbook.html): 65 ready answers to "how do I …?" |
| have an error message | [Error Clinic](https://gokaran-shukla.github.io/rust-course/errors.html): 66 errors and panics in plain words, broken and repaired |
| don't know which type to take | [Chooser](https://gokaran-shukla.github.io/rust-course/chooser.html): two questions, one recommendation |

## What makes it different

- **Run and edit every example in your browser.** Code runs on the official Rust Playground (stable, edition 2024). The page shows the compiler's errors and warnings, the program's output and its exit status. A **🔬 Miri** switch runs code under Miri, which detects undefined behaviour in `unsafe` code. Examples that are *meant* not to compile are labelled with their error code, so you learn to read rustc's diagnostics. Examples using popular crates (serde, rayon, tokio, anyhow, thiserror) run too, because the Playground provides them.
- **Heavy use of graphics:**
  - **🧠 Step-through memory diagrams** show stack frames, heap blocks and pointer arrows line by line. Moved-from variables are struck through, and dropped values are marked as they're freed, so ownership becomes something you can *see*.
  - **Diagrams of every key idea:**
    - fat pointers and vtables, struct layout and niche optimisation;
    - borrow scopes, `Rc`/`Weak` graphs and futures' state machines;
    - cache hierarchies, parse trees and the interpreter pipeline.
  - **Interactive widgets:**
    - two's-complement integers, IEEE-754 floats, endianness and UTF-8 encoding;
    - raw-pointer arithmetic and struct padding, with a `repr(C)` toggle;
    - a sorting visualiser, binary search and growth rates;
    - an edit-distance DP table, a cache simulator and Amdahl's law.
- **A quiz after every concept**: 332 questions, single-answer and multiple-answer, each with an explanation.
- **187 auto-graded coding exercises, one per concept.** Write Rust in the browser, press ▶ Run tests, and see exactly which checks pass. Every exercise is followed by a **full line-by-line explanation** of the solution.
- **An ambitious project after every module**, with a complete solution explained line by line:
  - Game of Life, a Sudoku solver, an ownership-tracing inventory, Gaussian elimination with `split_at_mut`;
  - a symbolic differentiator, a zero-copy JSON parser and a limit order book;
  - an ODE solver generic over integrators, a backtesting pipeline built from iterators, an `Rc`/`Weak` file-system tree;
  - an arena-based LRU cache, Dijkstra versus A*, and four matrix-multiplication kernels benchmarked;
  - a thread pool rendering the Mandelbrot set, an async runtime with virtual time, and `Vec` rebuilt from raw allocations;
  - a C-compatible library, a `json!` macro, compile-time dimensional analysis and a crash-safe checkpoint store;
  - **Ferrite**, a complete language with lexer, Pratt parser, bytecode compiler and VM;
  - a production-style CLI tool;
  - a memory-model explorer, a lock-free ring buffer, an HTTP service, a crash-safe key-value store, a CHIP-8 emulator, a global allocator, an editor core with undo, an async runtime and a dungeon that plays itself.
- **Practice Arena:** random exams drawn from the whole course, plus a personal review deck of the questions you got wrong.
- **Usability:** progress tracking (stored locally), full-text search, dark mode, keyboard shortcuts (`/` to search, `n`/`p` for the next or previous module), a cheat sheet and print-friendly pages.
- **Everything is verified.** `tools/check.py` checks the whole course with rustc:
  - it compiles and runs every example;
  - examples marked `error`, `warn` or `panic` must fail exactly as labelled;
  - every exercise's solution must pass its tests, and every starter must compile and fail them;
  - every line reference in the explanations must point to a real line of the solution.

## Twenty books, one course

Every module merges what twenty books teach about its topic. The first five are the backbone: *The Rust Programming Language*, *Programming Rust*, *Rust for Rustaceans*, *Rust Atomics and Locks* and *Rust in Action*. The others are *Effective Rust*, the *Rustonomicon*, *Rust by Example*, the *Async Book*, the *Rust Performance Book*, *The Little Book of Rust Macros*, *Command-Line Rust*, *Zero to Production in Rust*, *Asynchronous Programming in Rust* (Samson), *Hands-on Rust*, *Code Like a Pro in Rust*, *The Embedded Rust Book*, *Too Many Linked Lists*, *Rust Design Patterns* and *Refactoring to Rust*.

- Each module ends with **Twenty books, one chapter**: what the books agree on, what each one adds, and where they differ.
- The page [Twenty books, one course](https://gokaran-shukla.github.io/rust-course/book-map.html) maps their chapters to the sections here.
- **Part VI** adds nine modules on topics that mainly one of them covers: atomics and memory ordering, building your own locks, a web server, a storage engine, an emulator with clocks and signals, `no_std` and allocators, design patterns, an async runtime, and game worlds.
- **Easier to start:** plain-words introductions, tap-to-explain vocabulary, a *First reading only* switch, reading times, and a one-page summary in every module.

The text, programs and exercises are original. The books were consulted through their published tables of contents, and nothing is copied from them.

## Syllabus

| # | Module | Part |
|---|---|---|
| 01 | How Rust Works: From Source Code to a Safe, Fast Program | I · Foundations |
| 02 | Data in Memory: Variables, Integers, Floats, Characters, Tuples and Arrays | I |
| 03 | Expressions and Control Flow | I |
| 04 | Functions and the Call Stack | I |
| 05 | ★ Ownership: Stack, Heap, Moves, Copies and Drop | II · Ownership and Memory |
| 06 | ★ Borrowing and References | II |
| 07 | ★ Slices and Strings | II |
| 08 | ★ Structs, Methods and Data Layout | II |
| 09 | ★ Enums and Pattern Matching | II |
| 10 | ★ Error Handling | II |
| 11 | ★ Lifetimes | II |
| 12 | ★ Collections | II |
| 13 | ★ Generics and Traits | III · Abstraction and Real Programs |
| 14 | ★ Closures and Iterators | III |
| 15 | ★ Smart Pointers and Interior Mutability | III |
| 16 | Modules, Crates, Cargo, Testing and Documentation | III |
| 17 | ★ Data Structures in Rust | III |
| 18 | ★ Algorithms and Complexity | III |
| 19 | Performance Engineering | III |
| 20 | ★ Fearless Concurrency | IV · Systems and Expert |
| 21 | Async Rust: Futures, Executors and await | IV |
| 22 | ★ Unsafe Rust | IV |
| 23 | FFI and Interoperability | IV |
| 24 | Macros | IV |
| 25 | Advanced Traits and Types | IV |
| 26 | I/O, Files, Processes and Networking | IV |
| 27 | ★ Capstone: Building a Programming Language | V · Capstone and Practice |
| 28 | Rust in Practice | V |
| 29 | ★ Atomics, Memory Ordering and the Processor | VI · The Complete Picture |
| 30 | ★ Build Your Own Locks, Channels and Arc | VI |
| 31 | ★ A Web Server from Scratch | VI |
| 32 | ★ A Storage Engine: Your Own Key-Value Database | VI |
| 33 | ★ Close to the Machine: A Processor, Clocks, Signals and Processes | VI |
| 34 | ★ Without an Operating System: no_std, Allocators and Kernels | VI |
| 35 | ★ Objects, Patterns and the Shape of Good Rust | VI |
| 36 | An Async Runtime from Scratch | VI |
| 37 | Worlds in Motion: Entities, Dungeons and Games | VI |

## Repository layout

```text
content/        course source: one Markdown file per module (+ study plan, cheat sheet)
assets/         front-end: app.js (runner, quizzes, exercises), memviz.js, widgets.js, harness.rs, style.css
tools/build.py  static-site generator  ->  docs/  (served by GitHub Pages)
tools/check.py  compiles and runs every example with rustc, validates exercises and line references
tools/refs.py   prints each line reference next to the code line it points at
docs/           the generated website (do not edit by hand)
```

### Authoring syntax

````text
```rust               compiled + run (must be warning-free and exit 0)
```rust error E0382   must fail to compile (optionally with that error code)
```rust warn          must compile with a warning
```rust panic         must compile cleanly and exit with a non-zero status
```rust miri          run with Miri ticked by default (unsafe-code examples)
```rust noexec        compiled only (network servers, long-running code)
```rust crates        runs with crates.io crates the Playground provides (checked locally with cargo)
```rust norun         display only (external crates, multi-file layouts)

:::quiz single | multi            :::answer Optional title         :::note / warn / deep / tip
Question                          markdown (hidden until clicked)  callout box
- [ ] wrong                       :::                              :::
- [x] right
> explanation
:::

:::exercise Title
prompt
```rust starter    ```rust solution    ```rust tests
...                ...                 fn main() { check_eq!(f(2), 4); cm::done(); }
```                ```                 ```
- **L3–L5** line-by-line explanation (references into the solution)
:::

:::mem Title          step-through memory diagram (optional ```rust block, then steps)
@ LINE | caption
stack main
  s : String = ptr->#b1 | len=5 | cap=5
  t : String = moved
heap
  #b1 : [u8; 5] = h | e | l | l | o
:::

:::figure caption + inline SVG     :::flow stage | description     :::cells
:::widget intbits | floatbits | endian | utf8 | ptrarith | structpad | ascii | bitops | sortviz | bsearch | bigo | editdist | cachesim | amdahl
````

Exercise tests use the harness in `assets/harness.rs`: `check!(cond)`, `check_eq!(a, b)`, `check_approx!(a, b, tol)` and `check_panics!(expr)`, finishing with `cm::done()`.

**Book and beginner blocks:** `:::start` (plain / can / words), `:::hint`, `:::merge` (all / book | adds / differ) and `:::books` (book | where | why). Their data lives in `content/_books.json`, `_fivebooks.json` and `_glossary.md`; the build stops if a module's merge section and the chapter map disagree.

### Build locally

```bash
python3 -m pip install markdown pygments
python3 tools/check.py          # compile and run every example (needs rustc 1.88+)
python3 tools/check.py "07-*"   # just one module
python3 tools/build.py          # generate docs/
python3 -m http.server -d docs 8000   # open http://localhost:8000
```

## License

Course text: CC BY 4.0. Code: MIT. See `LICENSE`.

## Author

**Gokaran Shukla** — computational condensed matter physicist

[GitHub](https://github.com/Gokaran-Shukla) · [Website](https://gokaran-shukla.github.io) · [Google Scholar](https://scholar.google.com/citations?user=ChR9ktYAAAAJ) · [ORCID](https://orcid.org/0000-0001-9332-3332)
