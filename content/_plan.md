## Study plan and how the course is weighted

The course runs to about **454 hours** and is deliberately **unequal**. What makes Rust different from every other mainstream language is **ownership, borrowing and lifetimes**: the rules that give memory safety and data-race freedom without a garbage collector. They are also what newcomers find hardest. So the heaviest weight goes to Part II (ownership and memory) and Part III (abstraction and real programs), which together make up nearly half of the course. Every module also asks you to picture **where your data lives**: on the stack, on the heap, or borrowed from somewhere else.

| Part | Modules | Level | Hours | Share |
|---|---|---|---|---|
| I · Foundations | 01–04 | Beginner | 36 h | 8% |
| II · Ownership and Memory ★ | 05–12 | Intermediate | 100 h | 23% |
| III · Abstraction and Real Programs ★ | 13–19 | Advanced | 92 h | 21% |
| IV · Systems and Expert | 20–26 | Expert | 86 h | 20% |
| V · Capstone and Practice | 27–28 | Expert | 26 h | 6% |
| VI · The Complete Picture | 29–37 | Expert | 118 h | 26% |

**Never programmed, or Rust seemed too hard?** Begin with the [Gentle Start](start.html): 14 short lessons in everyday language. Afterwards the modules below will feel familiar. For practice in between there are the [Drills](drills.html), and for red messages the [Error Clinic](errors.html).

**New to Rust? Take the short way first.** Open the contents of a module and choose *First reading only*. The advanced sections fold away, and Modules 1–16 take roughly half the time. Come back for the rest once you've written a few programs of your own. The nine modules of Part VI are independent of each other: pick the ones you like.

**Choose a pace**

| Pace | Daily time | Finishes in | Suggested rhythm |
|---|---|---|---|
| Steady | 1 h/day | about 14 months | one section a day, the module project at the weekend |
| Focused | 2 h/day | about 7 months | one module a week |
| Intensive | 5 h/day | about 3 months | one module every 2–3 days, project included |

**The method that works**

1. **Start with "In plain words".** Every module opens with the idea in everyday language, and ends with one page to review. Tap any dotted word to see what it means.
1. **Predict, then run.** Before pressing ▶ Run, write down what you expect: the output, or which compiler error you'll get and why. Wrong predictions are where learning happens.
2. **Read compiler errors in full.** Many examples are *meant* to fail to compile (marked with their error code, such as E0382). Rust's error messages explain the problem and often the fix, so learn to read them like documentation.
3. **Break things on purpose.** Move a value and use it again, keep a borrow alive across a mutation, index past the end, overflow an integer. Then see whether the compiler catches it or the program panics. In unsafe code, tick 🔬 Miri and read its report.
4. **Step through every 🧠 memory diagram** (Modules 1, 2, 4, 5, 6, 12, 15, 17, 20, 22 and 25) until stack frames, heap blocks, moves and drops become second nature. Draw your own on paper for the exercises.
5. **Solve every auto-graded exercise** (one per concept). Press ▶ Run tests until all pass, then read the line-by-line walkthrough even if you passed: it often shows a subtlety you got right by luck.
6. **Quizzes are not optional.** Retry until you are correct *and* can explain why each wrong option is wrong.
7. **Build each module project yourself first.** Open the solution only to compare, then type it in, run it and change it.
8. **Work locally too.** Install Rust with rustup and use `cargo new`, `cargo run`, `cargo test` and `cargo clippy` for everything you write. Set up rust-analyzer in your editor from day one.
9. **Spaced repetition.** Once a week, do 20 questions in the [Practice Arena](arena.html), drawn from your review deck.

**Prerequisites:** none for Part I. Some comfort with another programming language helps but isn't required, and readers coming from C, C++ or Python will find comparisons throughout. Parts III–VI assume Parts I and II. Module 22 (unsafe) and Module 23 (FFI) are easier after some C, for example the companion [C course](https://gokaran-shukla.github.io/c-course/).
