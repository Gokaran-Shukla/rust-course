---
title: "Close to the Machine: A Processor, Clocks, Signals and Processes"
part: Part VI · The Complete Picture
focus: ★ In depth
time: 12 h
summary: Four things that most programmers take for granted, opened up. How a processor fetches, decodes and executes, by writing one; the three kinds of time and how clocks are synchronised; what happens when you press Ctrl-C; processes, pipes and the difference between a process, a thread and a container. The project runs machine code for the classic CHIP-8 computer.
tag: Write a small processor, ask it for the time, and interrupt it politely.
first: 1,2,3
---

The best way to understand a processor is to write one. A software processor (an **emulator**) is a loop and a `match`, and Rust's enums and overflow rules make it a pleasure. The second half of the module looks at what surrounds a running program: time, signals and other processes.

:::start
plain: A processor is a very quick clerk with a very short memory. He reads one instruction, does it, and moves his finger to the next. That's all he ever does. This module lets you be that clerk, and then shows who may tap him on the shoulder.
can: write a fetch–decode–execute loop
can: choose the right clock for a task
can: end a program cleanly after Ctrl-C
words: opcode, program counter, register, emulator, monotonic clock, Unix time, signal, process, pipe, process container
:::

## 33.1 Fetch, decode, execute

A machine-code program is a list of numbers. The processor keeps the address of the next one in the **program counter** and repeats three steps: *fetch* the number, *decode* it, *execute* it.

Here's a processor with four registers and five instructions. Each instruction is two bytes: the first digit says what to do, the others say with what.

```rust
fn run(program: &[u16]) -> Result<[u8; 4], String> {
    let mut reg = [0u8; 4];
    let mut pc = 0;
    for _ in 0..10_000 {
        let op = *program.get(pc).ok_or(format!("no instruction at {pc}"))?;             // fetch
        pc += 1;
        let (kind, a, low) = (op >> 12, (op >> 8 & 3) as usize, op as u8);              // decode
        match kind {                                                                     // execute
            0 => return Ok(reg),                                        // stop
            1 => reg[a] = low,                                          // reg[a] = constant
            2 => reg[a] = reg[a].wrapping_add(reg[(low & 3) as usize]), // reg[a] += reg[b]
            3 => reg[a] = reg[a].wrapping_sub(low),                     // reg[a] -= constant
            4 => if reg[a] != 0 { pc = low as usize },                  // jump if not zero
            _ => return Err(format!("unknown instruction {op:#06x}")),
        }
    }
    Err("time limit".into())
}

fn main() {
    // r1 = 5; r0 = 0; loop { r0 += r1; r1 -= 1; if r1 != 0 repeat }
    println!("{:?}", run(&[0x1105, 0x1000, 0x2001, 0x3101, 0x4102, 0x0000]));
    println!("{:?}", run(&[0x9000]));
}
```

Six numbers calculate 5 + 4 + 3 + 2 + 1. Everything a computer does is built like this.

- **`wrapping_add` is part of the specification.** A real 8-bit register goes from 255 to 0. A plain `+` would panic in a debug build.
- **Bad programs are expected.** Unknown instructions and jumps into nowhere return an error. They must never panic the emulator.

:::quiz single
Which instruction does `0x1207` stand for in this machine?
- [ ] Add register 0 and register 7
- [x] Put 7 into register 2
- [ ] Jump to address 0x207
- [ ] Subtract 7 from register 2
> The first digit is 1 (load a constant), the second is the register, and the last two are the constant.
:::

:::exercise Add a call stack
Extend a tiny machine by subroutines. The instructions are an enum here. `Call(addr)` pushes the return address and jumps. `Ret` pops it. `run` returns the accumulator at `Halt`. Return `Err("stack overflow")` for more than 16 nested calls, and `Err("stack underflow")` for a `Ret` without a call.
```rust starter
#[derive(Clone, Copy)]
enum Op { Add(i64), Double, Call(usize), Ret, Halt }

fn run(code: &[Op]) -> Result<i64, &'static str> {
    let (mut acc, mut pc) = (0, 0);
    let mut back = 0;
    loop {
        let op = *code.get(pc).ok_or("ran off the end")?;
        pc += 1;
        match op {
            Op::Add(n) => acc += n,
            Op::Double => acc *= 2,
            Op::Call(to) => { back = pc; pc = to; }
            Op::Ret => pc = back,
            Op::Halt => return Ok(acc),
        }
        if acc > 1_000_000 { return Err("too big"); }
    }
}
```
```rust solution
#[derive(Clone, Copy)]
enum Op { Add(i64), Double, Call(usize), Ret, Halt }

fn run(code: &[Op]) -> Result<i64, &'static str> {
    let (mut acc, mut pc) = (0, 0);
    let mut stack = Vec::new();
    loop {
        let op = *code.get(pc).ok_or("ran off the end")?;
        pc += 1;
        match op {
            Op::Add(n) => acc += n,
            Op::Double => acc *= 2,
            Op::Call(_) if stack.len() == 16 => return Err("stack overflow"),
            Op::Call(to) => {
                stack.push(pc);
                pc = to;
            }
            Op::Ret => pc = stack.pop().ok_or("stack underflow")?,
            Op::Halt => return Ok(acc),
        }
        if acc > 1_000_000 { return Err("too big"); }
    }
}
```
```rust tests
use Op::*;
fn main() {
    // main: +1, call 4, call 4, halt    4: double, call 7, ret    7: +3, ret
    let nested = [Add(1), Call(4), Call(4), Halt, Double, Call(7), Ret, Add(3), Ret];
    check_eq!(run(&nested), Ok(13));
    check_eq!(run(&[Add(1), Call(0)]), Err("stack overflow"));
    check_eq!(run(&[Ret]), Err("stack underflow"));
    check_eq!(run(&[Add(2)]), Err("ran off the end"));
    cm::done();
}
```
- **L6** One saved address isn't enough: a subroutine may call another. That's why every processor has a stack.
- **L13** The guard checks the limit first.
- **L15** `pc` already points behind the call, which is where we want to return to.
- **L18** An empty stack becomes an error, not a panic.
:::

## 33.2 Three kinds of time

"What time is it?" and "how long did it take?" are different questions, and they need different clocks.

| Type | Question | Can it jump? |
|---|---|---|
| `Instant` | how long did something take? | no, it never runs backwards |
| `SystemTime` | what's the time of day? | **yes**: the user or the network may set it |
| CPU time (`libc`, `perf`) | how much computing did *I* do? | no, and it stands still while you sleep |

```rust
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

fn main() {
    let start = Instant::now();
    std::thread::sleep(Duration::from_millis(20));
    println!("at least 20 ms: {}", start.elapsed() >= Duration::from_millis(20));

    let now = SystemTime::now().duration_since(UNIX_EPOCH).expect("the clock is set before 1970");
    println!("seconds since 1970 have {} digits", now.as_secs().to_string().len());
}
```

Never use `SystemTime` for measuring. If the clock is corrected in between, your measurement can come out negative. That's why `duration_since` returns a `Result`.

**Store time as a number, show it as text.** Unix time counts the seconds since the start of 1970 in UTC, without time zones and without leap seconds. Convert it only when a person wants to read it. The rules of time zones are politics and change every year, so use a crate (`jiff`, `chrono` or `time`) for them.

:::exercise From seconds to a date
Write `fn date(days: i64) -> (i64, u32, u32)`: the year, month and day for a number of days since 1 January 1970 (it may be negative). Only the Gregorian rule matters: a year is a leap year if it's divisible by 4, but not by 100, unless it's divisible by 400.
:::hint Hint
Subtract whole years, then whole months. For negative numbers, go back year by year and add its days.
:::
```rust starter
fn date(days: i64) -> (i64, u32, u32) {
    (1970 + days / 365, 1 + (days % 365 / 30) as u32, 1 + (days % 365 % 30) as u32)
}
```
```rust solution
fn leap(y: i64) -> bool {
    y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)
}

fn date(mut days: i64) -> (i64, u32, u32) {
    let len = |y| if leap(y) { 366 } else { 365 };
    let mut year = 1970;
    while days < 0 {
        year -= 1;
        days += len(year);
    }
    while days >= len(year) {
        days -= len(year);
        year += 1;
    }
    let february = if leap(year) { 29 } else { 28 };
    let mut month = 1;
    for m in [31, february, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] {
        if days < m {
            break;
        }
        days -= m;
        month += 1;
    }
    (year, month, days as u32 + 1)
}
```
```rust tests
fn main() {
    check_eq!(date(0), (1970, 1, 1));
    check_eq!(date(59), (1970, 3, 1));
    check_eq!(date(-1), (1969, 12, 31));
    check_eq!(date(11016), (2000, 2, 29));
    check_eq!(date(11017), (2000, 3, 1));
    check_eq!(date(20088), (2024, 12, 31));
    check_eq!(date(47540), (2100, 2, 28));
    check_eq!(date(47541), (2100, 3, 1));
    cm::done();
}
```
- **L8–L11** Before 1970: go back until the remainder is positive. From then on there's only one case.
- **L12–L15** Take off whole years. A few dozen rounds; date libraries use a formula instead.
- **L16–L24** Then whole months. What remains is the day, counted from 0.
:::

## 33.3 How a computer finds the right time

The quartz clock in a computer drifts by a second or so per day. It asks a server over the network, with the **Network Time Protocol**. But the answer has been travelling, so it's already old when it arrives. How old?

The trick uses four time stamps: the client sends at T1, the server receives at T2 and answers at T3 (both read from *its* clock), and the client receives at T4. If the way there takes about as long as the way back, then:

- **offset** = ((T2 − T1) + (T3 − T4)) / 2 — how far our clock is behind
- **delay** = (T4 − T1) − (T3 − T2) — the time on the network

```rust
fn ntp(t1: f64, t2: f64, t3: f64, t4: f64) -> (f64, f64) {
    (((t2 - t1) + (t3 - t4)) / 2.0, (t4 - t1) - (t3 - t2))
}

fn main() {
    // our clock is 5 s slow; 0.1 s there, 0.02 s in the server, 0.1 s back
    let (offset, delay) = ntp(100.0, 105.1, 105.12, 100.22);
    println!("offset {offset:.2} s, delay {delay:.2} s");
}
```

Then the clock isn't simply set. It runs a little faster or slower until it's right, because programs don't like time that jumps. And if the way there and the way back differ, the error is half the difference: no protocol can see that.

:::quiz single
The request takes 0.3 s and the answer 0.1 s, but NTP assumes that both take the same time. How wrong is the calculated offset?
- [ ] Not at all
- [x] 0.1 s
- [ ] 0.2 s
- [ ] 0.4 s
> Half of the difference: (0.3 − 0.1) / 2. That's why nearby servers give better time.
:::

## 33.4 Signals: a tap on the shoulder

When you press Ctrl-C, the system sends your program a **signal**. It can arrive between any two instructions. What it does by default:

| Signal | Sent by | Default |
|---|---|---|
| SIGINT | Ctrl-C | end |
| SIGTERM | `kill`, a system shutting down, a container being stopped | end |
| SIGKILL | `kill -9` | end, and it can't be caught |
| SIGSEGV | a forbidden memory access | end, with a core dump |
| SIGCHLD | a child process has ended | ignored |

You can install a handler function for most of them. But it interrupts your program *anywhere*, perhaps in the middle of `malloc`. So a handler may do almost nothing: no printing, no allocating, no locking. The safe pattern: **the handler sets an atomic flag, and the main loop looks at it.**

```rust
use std::sync::atomic::{AtomicBool, Ordering};

static STOP: AtomicBool = AtomicBool::new(false);
const SIGINT: i32 = 2;

extern "C" fn on_signal(_: i32) {
    STOP.store(true, Ordering::Relaxed);            // nothing else is safe here
}

unsafe extern "C" {
    fn signal(sig: i32, handler: extern "C" fn(i32)) -> usize;
    fn raise(sig: i32) -> i32;
}

fn main() {
    unsafe { signal(SIGINT, on_signal) };           // SAFETY: the handler only touches an atomic
    let mut rounds = 0;
    while !STOP.load(Ordering::Relaxed) {
        rounds += 1;
        if rounds == 3 { unsafe { raise(SIGINT) }; }     // press Ctrl-C ourselves
    }
    println!("stopped after round {rounds}; saving, then goodbye");
}
```

In real programs, use the crate `signal-hook` or `ctrlc`, or the signal functions of your async runtime. They follow the same pattern, and hand the signal to an ordinary thread.

:::quiz single
A handler calls `println!`, and once a month the program hangs. Why?
- [ ] `println!` is too slow for a signal
- [x] The signal came while the main program was holding the lock of standard output, so the handler waits for a lock that can't be released
- [ ] Handlers run in another process
- [ ] The terminal was closed
> The interrupted code can't continue until the handler returns, and the handler can't return without the lock.
:::

## 33.5 Processes, threads, containers

| | Shares memory? | A crash affects | Start takes roughly |
|---|---|---|---|
| Thread | yes | the whole process | tens of microseconds |
| Process | no | only itself | about a millisecond |
| Container | no, and it sees its own files, network and process numbers | only itself | a fraction of a second |
| Virtual machine | no, it even has its own kernel | only itself | seconds |

A **container** isn't a small computer. It's an ordinary process that the kernel shows a restricted view of the world. That's why it starts quickly, and why all the containers on a machine depend on the same kernel.

Processes talk through **pipes**. You can feed a child from one end and read from the other:

```rust
use std::io::Write;
use std::process::{Command, Stdio};

fn main() -> std::io::Result<()> {
    let mut child = Command::new("sort").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn()?;
    child.stdin.take().expect("piped").write_all(b"pear\napple\nfig\n")?;      // dropped here: end of input
    let out = child.wait_with_output()?;
    println!("{:?} {}", String::from_utf8_lossy(&out.stdout), out.status.success());
    Ok(())
}
```

:::warn A deadlock with two pipes
A pipe holds a limited amount (64 KB on Linux by default). If you write a lot while the child is waiting for you to *read* its output, both of you wait for ever. For large data, write from a separate thread.
:::

:::quiz single
Why does the example `take()` the standard input out of the child?
- [ ] To avoid a copy
- [x] So that it's dropped, and closed, right after writing. `sort` can't print anything before it sees the end of its input
- [ ] Because `write_all` consumes it
- [ ] To make the child start
> As long as the pipe is open, more lines could come.
:::

:::exercise A process table
Every operating system keeps a list of processes with their parents. Write `fn orphaned(table: &[(u32, u32)], killed: u32) -> Vec<u32>`. The table holds pairs (process, parent). Return all *descendants* of `killed` (children, grandchildren …), sorted by number.
```rust starter
fn orphaned(table: &[(u32, u32)], killed: u32) -> Vec<u32> {
    table.iter().filter(|(_, parent)| *parent == killed).map(|(pid, _)| *pid).collect()
}
```
```rust solution
fn orphaned(table: &[(u32, u32)], killed: u32) -> Vec<u32> {
    let mut found = Vec::new();
    let mut todo = vec![killed];
    while let Some(parent) = todo.pop() {
        for &(pid, _) in table.iter().filter(|p| p.1 == parent) {
            if pid != killed && !found.contains(&pid) {
                found.push(pid);
                todo.push(pid);
            }
        }
    }
    found.sort_unstable();
    found
}
```
```rust tests
fn main() {
    let t = [(1, 0), (9, 5), (5, 1), (7, 5), (3, 9), (8, 1)];
    check_eq!(orphaned(&t, 5), vec![3, 7, 9]);
    check_eq!(orphaned(&t, 8), Vec::<u32>::new());
    check_eq!(orphaned(&t, 1), vec![3, 5, 7, 8, 9]);
    check_eq!(orphaned(&[(1, 1), (2, 1)], 1), vec![2]);
    cm::done();
}
```
- **L3** A list of processes whose children we still have to look up.
- **L5** All direct children.
- **L6** A damaged table could contain a cycle, or a process that's its own parent. This check makes sure that we finish.
- **L12** The order in which we found them says nothing, so sort.
:::

## This module on one page

- A processor repeats: fetch, decode, execute. An emulator is a loop with a `match`.
- `Instant` for durations, `SystemTime` for the time of day.
- Store Unix time in UTC, and convert it for display only.
- A signal handler sets a flag. The main loop does the work.
- Threads share memory, processes don't. A container is a process with a restricted view.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| A panic on a bad opcode | an error value |
| Measuring with `SystemTime` | `Instant` |
| Locks or `println!` in a signal handler | an atomic flag |

## Module project: a CHIP-8 computer

**Goal.** CHIP-8 is a tiny virtual computer from the 1970s: 4096 bytes of memory, sixteen 8-bit registers, a screen of 64 × 32 points, and instructions of two bytes. Write an emulator with enough of its instructions to run the program below, which draws four digits. Every illegal instruction, bad address and stack error must be reported as a value.

:::answer Full solution with line-by-line explanation
```rust
const W: usize = 64;
const H: usize = 32;

const FONT: [u8; 80] = [
    0xF0, 0x90, 0x90, 0x90, 0xF0, 0x20, 0x60, 0x20, 0x20, 0x70, 0xF0, 0x10, 0xF0, 0x80, 0xF0, 0xF0, 0x10, 0xF0, 0x10, 0xF0,
    0x90, 0x90, 0xF0, 0x10, 0x10, 0xF0, 0x80, 0xF0, 0x10, 0xF0, 0xF0, 0x80, 0xF0, 0x90, 0xF0, 0xF0, 0x10, 0x20, 0x40, 0x40,
    0xF0, 0x90, 0xF0, 0x90, 0xF0, 0xF0, 0x90, 0xF0, 0x10, 0xF0, 0xF0, 0x90, 0xF0, 0x90, 0x90, 0xE0, 0x90, 0xE0, 0x90, 0xE0,
    0xF0, 0x80, 0x80, 0x80, 0xF0, 0xE0, 0x90, 0x90, 0x90, 0xE0, 0xF0, 0x80, 0xF0, 0x80, 0xF0, 0xF0, 0x80, 0xF0, 0x80, 0x80,
];

#[derive(Debug, PartialEq)]
enum Fault { BadOpcode(u16), BadAddress(usize), StackOverflow, StackUnderflow }

struct Machine { mem: [u8; 4096], v: [u8; 16], i: usize, pc: usize, stack: Vec<usize>, screen: [u64; H], steps: u64 }

impl Machine {
    fn new(program: &[u16]) -> Machine {
        let mut mem = [0; 4096];
        mem[..FONT.len()].copy_from_slice(&FONT);
        for (slot, op) in mem[0x200..].chunks_exact_mut(2).zip(program) {
            slot.copy_from_slice(&op.to_be_bytes());
        }
        Machine { mem, v: [0; 16], i: 0, pc: 0x200, stack: Vec::new(), screen: [0; H], steps: 0 }
    }

    fn bytes(&self, at: usize, n: usize) -> Result<&[u8], Fault> {
        self.mem.get(at..at + n).ok_or(Fault::BadAddress(at))
    }

    fn step(&mut self) -> Result<bool, Fault> {
        let word = self.bytes(self.pc, 2)?;
        let op = u16::from_be_bytes([word[0], word[1]]);
        let here = self.pc;
        self.pc += 2;
        self.steps += 1;

        let [a, x, y, n] = [op >> 12, op >> 8 & 15, op >> 4 & 15, op & 15].map(|d| d as usize);
        let (nn, nnn) = (op as u8, (op & 0xFFF) as usize);
        match (a, x, y, n) {
            (0, 0, 0xE, 0) => self.screen = [0; H],
            (0, 0, 0xE, 0xE) => self.pc = self.stack.pop().ok_or(Fault::StackUnderflow)?,
            (1, ..) if nnn == here => return Ok(false),
            (1, ..) => self.pc = nnn,
            (2, ..) if self.stack.len() == 16 => return Err(Fault::StackOverflow),
            (2, ..) => {
                self.stack.push(self.pc);
                self.pc = nnn;
            }
            (3, ..) => self.pc += 2 * (self.v[x] == nn) as usize,
            (4, ..) => self.pc += 2 * (self.v[x] != nn) as usize,
            (6, ..) => self.v[x] = nn,
            (7, ..) => self.v[x] = self.v[x].wrapping_add(nn),
            (8, _, _, 0) => self.v[x] = self.v[y],
            (8, _, _, 4) => {
                let (sum, carry) = self.v[x].overflowing_add(self.v[y]);
                self.v[x] = sum;
                self.v[0xF] = carry as u8;
            }
            (0xA, ..) => self.i = nnn,
            (0xD, ..) => self.draw(self.v[x] as usize, self.v[y] as usize, n)?,
            (0xF, _, 1, 0xE) => self.i += self.v[x] as usize,
            (0xF, _, 2, 9) => self.i = 5 * (self.v[x] & 15) as usize,
            (0xF, _, 6, 5) => {
                let (at, count) = (self.i, x + 1);
                let data = self.bytes(at, count)?.to_vec();
                self.v[..count].copy_from_slice(&data);
            }
            _ => return Err(Fault::BadOpcode(op)),
        }
        Ok(true)
    }

    fn draw(&mut self, x: usize, y: usize, rows: usize) -> Result<(), Fault> {
        let sprite = self.bytes(self.i, rows)?.to_vec();
        self.v[0xF] = 0;
        for (row, bits) in sprite.into_iter().enumerate().take_while(|(r, _)| y % H + r < H) {
            let line = (bits as u64) << 56 >> (x % W);
            let old = &mut self.screen[y % H + row];
            self.v[0xF] |= (*old & line != 0) as u8;
            *old ^= line;
        }
        Ok(())
    }

    fn run(&mut self, limit: u64) -> Result<bool, Fault> {
        while self.steps < limit {
            if !self.step()? {
                return Ok(true);
            }
        }
        Ok(false)
    }
}

fn main() {
    let program = [
        0x6A00, 0x6B02, 0x6C02,
        0xA21A, 0xFA1E, 0xF065, 0xF029,
        0xDBC5, 0x7B06, 0x7A01, 0x3A04, 0x1206,
        0x1218,
        0x0200, 0x0206,
    ];
    let mut m = Machine::new(&program);
    println!("finished: {:?} after {} steps", m.run(1000), m.steps);
    for pair in m.screen[..8].chunks(2) {
        let row: String = (0..32)
            .map(|x| match (pair[0] >> (63 - x) & 1, pair[1] >> (63 - x) & 1) {
                (1, 1) => '█',
                (1, 0) => '▀',
                (0, 1) => '▄',
                _ => ' ',
            })
            .collect();
        println!("|{row}|");
    }
    println!("{:?}", Machine::new(&[0x2200]).run(1000));
    println!("{:?}", Machine::new(&[0xFFFF]).run(1000));
}
```

Output:

```text
finished: Ok(true) after 39 steps
|                                |
|  ▀▀▀█  █▀▀█  ▀▀▀█  █▀▀▀        |
|  █▀▀▀  █  █  █▀▀▀  █▀▀█        |
|  ▀▀▀▀  ▀▀▀▀  ▀▀▀▀  ▀▀▀▀        |
Err(StackOverflow)
Err(BadOpcode(65535))
```

- **L4–L9** The built-in font: 16 characters of five bytes each. The upper four bits of each byte are the pixels of one row.
- **L14** The whole machine. A row of the screen is one `u64`, one bit per point.
- **L18–L23** The font goes to address 0, and the program to 0x200, as on the original. Instructions are stored big-endian.
- **L26–L28** Every memory access goes through this function, so none can panic.
- **L37** Split the instruction into its four hex digits.
- **L38** `nn` and `nnn` are the last two and three digits, for constants and addresses.
- **L39** The four digits as a pattern: the `match` now reads like the table in the manual.
- **L42** A jump to itself is the usual way to stop a CHIP-8 program.
- **L44–L48** Call a subroutine; at most 16 levels.
- **L49–L50** Skip the next instruction. `bool as usize` gives 0 or 1.
- **L54–L58** An addition that reports its carry in register F.
- **L73–L83** Drawing means XOR: drawing the same picture twice removes it. Register F reports whether a point was switched off, which games use as collision detection.
- **L76–L77** Rows below the screen are cut off, and a sprite's left edge wraps around.
- **L95–L100** The program: four digits are at 0x21A. It takes them one after the other, looks up the picture, draws it and moves right.
- **L105–L113** Two rows of points per line of text, with half blocks.
- **L116** `2200` calls itself for ever, and the 17th call is refused.

**Extensions.** Add the remaining instructions (arithmetic with borrow, random numbers, timers, the keyboard). Then any of the free CHIP-8 games will run on your computer.
:::

## Five books, one chapter

:::merge
all: Systems programming begins where the comfortable interfaces end, and Rust lets you go there without giving up safety.
inaction | is the heart of this module: its chapters on data, time, processes and signals each build a small program. It writes a processor in stages and a clock that asks the network for the time.
progrust | covers starting and connecting other programs, and passing data between them.
rustaceans | explains what a handler or a foreign callback may assume about its surroundings.
trpl | gives the foundation: enums, `match`, and errors as values.
differ: *Rust in Action* installs its signal handlers directly through `libc` and also shows how to jump out of nested calls. In new code, prefer a flag and a well-tested crate.
:::

**Further reading on this topic**

:::books
rbe | Std misc | Threads, processes, pipes
cmdline | Chapters 11 and 13 | `tail` and `cal`: files and dates in practice
:::
