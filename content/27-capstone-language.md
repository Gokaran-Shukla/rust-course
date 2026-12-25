---
title: "Capstone: Building a Programming Language"
part: Part V · Capstone and Practice
focus: ★★★ Expert
time: 16 h
summary: Everything in the course, in one program. How languages are implemented - the pipeline from source text to tokens, syntax tree, bytecode and a virtual machine; a hand-written lexer; recursive-descent and Pratt parsing with precedence and associativity; abstract syntax trees as enums and passes over them such as constant folding; compiling to stack-machine bytecode with jump patching; and a VM with call frames, a value stack and good error messages. Project: Ferrite, a small but complete language with functions, recursion, loops, strings and line-numbered errors, in about 450 lines.
tag: Build a language: the project where everything you've learned meets.
first: 1,2,3
---

Writing an interpreter is the classic test of a language and of a programmer. It exercises nearly everything from this course: enums and pattern matching for tokens and syntax trees, ownership and borrowing for passes over the tree, `Box` for recursive types, `Rc` for shared values, error handling with `Result` and `?`, collections for scopes and symbol tables, and performance thinking for the virtual machine. It's also genuinely useful: configuration languages, query languages, calculators, rule engines and simulation input formats are all small languages.

:::start
plain: A language is a translator with three desks. The first cuts the text into words, the second works out the structure of each sentence, the third does what it says.
can: write a lexer and a parser by hand
can: run code on a small virtual machine
can: explain how operator precedence works
words: token, lexer, parser, syntax tree, precedence, bytecode, virtual machine, garbage collection
:::

## 27.1 The pipeline

:::flow
Source text | `"let x = 2 * (3 + 4);"`
Lexer | turns characters into tokens: `Kw(let) Ident(x) Sym(=) Num(2) Sym(*) Sym(() …`
Parser | turns tokens into an abstract syntax tree (AST) that encodes structure and precedence
Passes | check and transform the tree: name resolution, constant folding, type checking
Compiler | flattens the tree into bytecode for a stack machine: `Const 2, Const 3, Const 4, Add, Mul, Store 0`
Virtual machine | a loop that fetches, decodes and executes instructions on a value stack
:::

Each stage has one job and a clear data type at its boundary — `Vec<Token>`, `Vec<Stmt>`, `Vec<Op>` — so each can be written and tested alone. A **tree-walking interpreter** would evaluate the AST directly (simple, but slow: pointer chasing and recursion per node); compiling to **bytecode** puts instructions in a flat array that a tight loop can execute several times faster, which is how CPython, Lua, Ruby (YARV) and the JVM's interpreter work.

:::quiz single
Why do most production interpreters compile to bytecode rather than walking the syntax tree?
- [ ] Bytecode is easier to write
- [x] A flat instruction array executed by a tight loop has better cache locality and less overhead than recursive traversal of boxed tree nodes
- [ ] Syntax trees can't represent loops
- [ ] Bytecode doesn't need a parser
> The tree is still built; it's just compiled once instead of re-traversed every time the code runs.
:::

:::quiz multi
Which stages belong to a typical bytecode interpreter?
- [x] Lexer
- [x] Parser producing an AST
- [x] Compiler from AST to instructions
- [ ] A linker producing a native executable
> Native linking belongs to ahead-of-time compilers like rustc.
:::

## 27.2 Lexing

The lexer scans characters left to right and groups them into **tokens**: numbers, identifiers, keywords, string literals and symbols, each tagged with its line for error messages. Whitespace and comments disappear here. Two rules cover nearly every case: **maximal munch** (take the longest token that matches, so `<=` is one token, not `<` then `=`) and keywords are identifiers that happen to be in a reserved list.

```rust
#[derive(Debug, PartialEq)]
enum Tok { Num(f64), Ident(String), Sym(char) }

fn lex(src: &str) -> Vec<Tok> {
    let mut out = Vec::new();
    let mut chars = src.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
        } else if c.is_ascii_digit() {
            let mut s = String::new();
            while let Some(&d) = chars.peek().filter(|d| d.is_ascii_digit() || **d == '.') { s.push(d); chars.next(); }
            out.push(Tok::Num(s.parse().unwrap()));
        } else if c.is_alphabetic() {
            let mut s = String::new();
            while let Some(&d) = chars.peek().filter(|d| d.is_alphanumeric()) { s.push(d); chars.next(); }
            out.push(Tok::Ident(s));
        } else {
            out.push(Tok::Sym(c));
            chars.next();
        }
    }
    out
}

fn main() {
    println!("{:?}", lex("rate2 = 3.5*(x+10)"));
}
```

`Peekable` lets the lexer look at the next character without consuming it, which is all the lookahead most languages need.

:::quiz single
What does "maximal munch" mean?
- [ ] Skip as much whitespace as possible
- [x] At each position, take the longest token that matches, so `>=` lexes as one token
- [ ] Read the whole file into memory
- [ ] Prefer keywords over identifiers
> It's why `x>=1` and `x >= 1` lex identically.
:::

:::quiz multi
Which jobs belong to a lexer?
- [x] Dropping whitespace and comments
- [x] Recording line numbers for later error messages
- [x] Recognising multi-character operators
- [ ] Deciding operator precedence
> Precedence is the parser's job.
:::

:::exercise A lexer with two-character operators
Write `fn tokens(src: &str) -> Result<Vec<String>, String>` returning each token as a string: integers (runs of digits), identifiers (a letter or `_`, then letters, digits or `_`), the two-character operators `==`, `!=`, `<=`, `>=`, `->`, and the single characters `+ - * / < > = ! ( ) { } ;`. Skip whitespace. Any other character gives `Err("unexpected 'c' at byte N")` (byte offset of the character).
```rust starter
fn tokens(src: &str) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for (i, c) in src.char_indices() {
        if c.is_whitespace() { continue; }
        if "+-*/<>=!(){};".contains(c) || c.is_alphanumeric() || c == '_' {
            out.push(c.to_string());
        } else {
            return Err(format!("unexpected '{c}' at byte {i}"));
        }
    }
    Ok(out)
}
```
```rust solution
fn tokens(src: &str) -> Result<Vec<String>, String> {
    let bytes = src.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < src.len() {
        let c = src[i..].chars().next().unwrap();
        let start = i;
        if c.is_whitespace() {
            i += c.len_utf8();
            continue;
        } else if c.is_ascii_digit() {
            while i < src.len() && bytes[i].is_ascii_digit() { i += 1; }
        } else if c.is_ascii_alphabetic() || c == '_' {
            while i < src.len() && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'_') { i += 1; }
        } else if ["==", "!=", "<=", ">=", "->"].iter().any(|op| src[i..].starts_with(op)) {
            i += 2;
        } else if "+-*/<>=!(){};".contains(c) {
            i += 1;
        } else {
            return Err(format!("unexpected '{c}' at byte {i}"));
        }
        out.push(src[start..i].to_string());
    }
    Ok(out)
}
```
```rust tests
fn main() {
    check_eq!(tokens("x1 >= 42;").unwrap(), vec!["x1", ">=", "42", ";"]);
    check_eq!(tokens("fn f()->int{a!=b_c}").unwrap(), vec!["fn", "f", "(", ")", "->", "int", "{", "a", "!=", "b_c", "}"]);
    check_eq!(tokens("a = = b").unwrap(), vec!["a", "=", "=", "b"]);
    check_eq!(tokens("  ").unwrap(), Vec::<String>::new());
    check_eq!(tokens("x = 3 @ 4"), Err("unexpected '@' at byte 6".to_string()));
    check_eq!(tokens("é"), Err("unexpected 'é' at byte 0".to_string()));
    cm::done();
}
```
- **L2–L4** Work with byte offsets into the `&str` so tokens can be sliced out directly and errors can report positions.
- **L6–L7** Decode the character at `i`; `start` remembers where the token begins. (Starting `src[i..]` is valid because `i` always lands on a character boundary: every branch advances over whole characters.)
- **L8–L10** Whitespace produces no token; `len_utf8` steps over multi-byte spaces correctly.
- **L11–L14** Numbers and identifiers are **runs**: keep consuming while the class matches. The starter emitted one token per character, so `42` became `4`, `2`.
- **L15–L16** Maximal munch: try the two-character operators before the single characters, so `>=` isn't split.
- **L17–L21** Single-character symbols, or an error naming the culprit and its byte offset.
- **L22** Every non-whitespace branch ends here, pushing the slice it consumed.
:::

## 27.3 Parsing: recursive descent and Pratt

The parser checks that tokens form valid sentences of the grammar and builds the **AST** — a tree of enums where structure is explicit. Statements are easy to parse by **recursive descent**: one function per grammar rule, choosing what to do from the next token (`let` → variable declaration, `while` → loop…).

Expressions are harder because of **precedence** (`*` binds tighter than `+`) and **associativity** (`a - b - c` is `(a - b) - c`, but `a ^ b ^ c` is `a ^ (b ^ c)`). **Pratt parsing** (top-down operator precedence) handles both with one small loop: each infix operator has a pair of **binding powers** `(left, right)`. After parsing a left operand, the loop keeps absorbing operators whose left power is at least the current minimum, parsing each right operand with that operator's right power. Left-associative operators have `right = left + 1`; right-associative ones have `right < left`.

:::figure
<svg viewBox="0 0 640 210" xmlns="http://www.w3.org/2000/svg" font-family="ui-monospace, monospace" font-size="14">
<text x="20" y="26" fill="currentColor">1 + 2 * 3 - 4   parses as   (1 + (2 * 3)) - 4</text>
<g stroke="currentColor" fill="none">
<line x1="330" y1="62" x2="260" y2="100"/><line x1="330" y1="62" x2="400" y2="100"/>
<line x1="260" y1="112" x2="200" y2="150"/><line x1="260" y1="112" x2="320" y2="150"/>
<line x1="320" y1="162" x2="280" y2="190"/><line x1="320" y1="162" x2="360" y2="190"/>
</g>
<g fill="#b7410e22" stroke="#b7410e">
<circle cx="330" cy="55" r="15"/><circle cx="260" cy="106" r="15"/><circle cx="320" cy="156" r="15"/>
</g>
<g fill="currentColor" text-anchor="middle">
<text x="330" y="60">−</text><text x="260" y="111">+</text><text x="320" y="161">*</text>
<text x="400" y="114">4</text><text x="200" y="164">1</text><text x="280" y="204">2</text><text x="360" y="204">3</text>
</g>
<g fill="currentColor" font-size="12">
<text x="460" y="70">binding powers</text>
<text x="460" y="92">+ −   (5, 6)</text>
<text x="460" y="112">* /   (7, 8)</text>
<text x="460" y="132">^     (10, 9)  right-assoc.</text>
<text x="460" y="152">unary − parses its</text>
<text x="460" y="168">operand with power 9</text>
</g>
</svg>
Higher binding power binds tighter, so * ends up deeper in the tree than +; equal-precedence operators associate left because each right operand is parsed with a slightly higher minimum.
:::

```rust
#[derive(Debug)]
enum Expr { Num(f64), Neg(Box<Expr>), Bin(Box<Expr>, char, Box<Expr>) }

struct P { toks: Vec<char>, pos: usize }

impl P {
    fn next(&mut self) -> Option<char> { let t = self.toks.get(self.pos).copied(); self.pos += 1; t }
    fn peek(&self) -> Option<char> { self.toks.get(self.pos).copied() }

    fn expr(&mut self, min_bp: u8) -> Expr {
        let mut lhs = match self.next() {
            Some(d @ '0'..='9') => Expr::Num(d.to_digit(10).unwrap() as f64),
            Some('-') => Expr::Neg(Box::new(self.expr(9))),
            Some('(') => { let e = self.expr(0); self.next(); e }
            t => panic!("unexpected {t:?}"),
        };
        while let Some(op) = self.peek() {
            let (l, r) = match op { '+' | '-' => (5, 6), '*' | '/' => (7, 8), _ => break };
            if l < min_bp { break; }
            self.next();
            lhs = Expr::Bin(Box::new(lhs), op, Box::new(self.expr(r)));
        }
        lhs
    }
}

fn show(e: &Expr) -> String {
    match e {
        Expr::Num(x) => x.to_string(),
        Expr::Neg(x) => format!("(-{})", show(x)),
        Expr::Bin(a, op, b) => format!("({} {op} {})", show(a), show(b)),
    }
}

fn main() {
    for src in ["1+2*3-4", "8-4-2", "-(1+2)*3", "2*-3"] {
        let mut p = P { toks: src.chars().collect(), pos: 0 };
        println!("{src:<10} => {}", show(&p.expr(0)));
    }
}
```

:::quiz single
In a Pratt parser, how is right associativity (as for `^`) expressed?
- [ ] With a separate recursive function
- [x] By giving the operator a right binding power lower than its left binding power
- [ ] By reversing the token list
- [ ] It can't be expressed
> With `(10, 9)`, the right operand may itself contain another `^`, which nests to the right.
:::

:::quiz multi
Why is an AST represented as an enum with `Box`ed children in Rust?
- [x] Each node kind is a variant, so passes can `match` exhaustively over them
- [x] `Box` gives the recursive type a known size
- [x] Ownership makes the tree a strict hierarchy that is freed automatically
- [ ] Enums are required by the borrow checker for all trees
> An arena with indices is a common alternative for very large trees.
:::

:::exercise A Pratt evaluator with exponentiation
Write `fn eval(src: &str) -> f64` for single-digit numbers, `+ - * /`, `^` (power, **right**-associative and binding tighter than `*` and unary minus... except that `-2^2` should be `-4`, as in mathematics), unary `-` and parentheses, with no spaces. Use binding powers: `+ -` (1, 2), `* /` (3, 4), unary minus parses its operand with power 5, `^` (8, 7). Evaluate during parsing.
```rust starter
fn eval(src: &str) -> f64 {
    let toks: Vec<char> = src.chars().collect();
    let mut pos = 0;
    parse(&toks, &mut pos, 0)
}

fn parse(t: &[char], pos: &mut usize, min_bp: u8) -> f64 {
    let c = t[*pos];
    *pos += 1;
    let mut lhs = match c {
        '-' => -parse(t, pos, 5),
        '(' => { let v = parse(t, pos, 0); *pos += 1; v }
        d => d.to_digit(10).unwrap() as f64,
    };
    while *pos < t.len() {
        let op = t[*pos];
        let (l, r) = match op { '+' | '-' => (1, 2), '*' | '/' => (3, 4), '^' => (7, 8), _ => break };
        if l < min_bp { break; }
        *pos += 1;
        let rhs = parse(t, pos, r);
        lhs = match op { '+' => lhs + rhs, '-' => lhs - rhs, '*' => lhs * rhs, '/' => lhs / rhs, _ => lhs.powf(rhs) };
    }
    lhs
}
```
```rust solution
fn eval(src: &str) -> f64 {
    let toks: Vec<char> = src.chars().collect();
    let mut pos = 0;
    parse(&toks, &mut pos, 0)
}

fn parse(t: &[char], pos: &mut usize, min_bp: u8) -> f64 {
    let c = t[*pos];
    *pos += 1;
    let mut lhs = match c {
        '-' => -parse(t, pos, 5),
        '(' => { let v = parse(t, pos, 0); *pos += 1; v }
        d => d.to_digit(10).unwrap() as f64,
    };
    while *pos < t.len() {
        let op = t[*pos];
        let (l, r) = match op { '+' | '-' => (1, 2), '*' | '/' => (3, 4), '^' => (8, 7), _ => break };
        if l < min_bp { break; }
        *pos += 1;
        let rhs = parse(t, pos, r);
        lhs = match op { '+' => lhs + rhs, '-' => lhs - rhs, '*' => lhs * rhs, '/' => lhs / rhs, _ => lhs.powf(rhs) };
    }
    lhs
}
```
```rust tests
fn main() {
    check_eq!(eval("1+2*3"), 7.0);
    check_eq!(eval("8-4-2"), 2.0);
    check_eq!(eval("2^3^2"), 512.0);
    check_eq!(eval("-2^2"), -4.0);
    check_eq!(eval("(1+2)^2/9"), 1.0);
    check_eq!(eval("2*-3+1"), -5.0);
    check_eq!(eval("2^-1"), 0.5);
    cm::done();
}
```
- **L1–L5** Turn the string into characters and start parsing with minimum power 0 (accept any operator).
- **L8–L14** The prefix position: unary minus parses its operand with power 5, so it absorbs `^` (power 8 ≥ 5) but not `*` — hence `-2^2` is `-(2^2)`; parentheses restart at power 0 and then skip the `)`.
- **L15–L17** Look at the next operator and its binding powers; `^` has `(8, 7)`. The starter used `(7, 8)`, making `^` left-associative: `2^3^2` became `(2^3)^2 = 64` instead of `2^(3^2) = 512`.
- **L18** Stop when the operator binds more loosely than what the caller allows; the caller will handle it.
- **L19–L22** Consume the operator, parse its right operand with the right binding power, and combine immediately.
:::

## 27.4 Passes over the tree

Once you have a tree, much of a compiler is **passes**: functions that walk it to check or transform it. Rust's exhaustive `match` makes passes robust — add a node kind and the compiler lists every pass that needs updating. Typical passes: name resolution (is every variable declared?), type checking, and optimisations such as **constant folding**, which evaluates operations on constants at compile time:

:::exercise Constant folding
Write `fn fold(e: Expr) -> Expr` for the enum below that replaces every operation whose operands are (after folding) constants by its value, and also applies the identities `x + 0 → x`, `0 + x → x`, `x * 1 → x`, `1 * x → x` and `x * 0 → 0` (when `x` is anything). Leave `Var` alone. Folding must be recursive, bottom-up.
```rust starter
#[derive(Debug, Clone, PartialEq)]
enum Expr { Num(i64), Var(String), Add(Box<Expr>, Box<Expr>), Mul(Box<Expr>, Box<Expr>) }

fn fold(e: Expr) -> Expr {
    match e {
        Expr::Add(a, b) => match (*a, *b) {
            (Expr::Num(x), Expr::Num(y)) => Expr::Num(x + y),
            (a, b) => Expr::Add(Box::new(a), Box::new(b)),
        },
        other => other,
    }
}
```
```rust solution
#[derive(Debug, Clone, PartialEq)]
enum Expr { Num(i64), Var(String), Add(Box<Expr>, Box<Expr>), Mul(Box<Expr>, Box<Expr>) }

fn fold(e: Expr) -> Expr {
    match e {
        Expr::Add(a, b) => match (fold(*a), fold(*b)) {
            (Expr::Num(x), Expr::Num(y)) => Expr::Num(x + y),
            (Expr::Num(0), e) | (e, Expr::Num(0)) => e,
            (a, b) => Expr::Add(Box::new(a), Box::new(b)),
        },
        Expr::Mul(a, b) => match (fold(*a), fold(*b)) {
            (Expr::Num(x), Expr::Num(y)) => Expr::Num(x * y),
            (Expr::Num(0), _) | (_, Expr::Num(0)) => Expr::Num(0),
            (Expr::Num(1), e) | (e, Expr::Num(1)) => e,
            (a, b) => Expr::Mul(Box::new(a), Box::new(b)),
        },
        leaf => leaf,
    }
}
```
```rust tests
fn n(v: i64) -> Box<Expr> { Box::new(Expr::Num(v)) }
fn x() -> Box<Expr> { Box::new(Expr::Var("x".into())) }

fn main() {
    check_eq!(fold(Expr::Add(n(2), n(3))), Expr::Num(5));
    check_eq!(fold(Expr::Mul(Box::new(Expr::Add(n(1), n(2))), n(4))), Expr::Num(12));
    check_eq!(fold(Expr::Add(x(), Box::new(Expr::Mul(n(3), n(0))))), Expr::Var("x".into()));
    check_eq!(fold(Expr::Mul(n(1), Box::new(Expr::Add(n(0), x())))), Expr::Var("x".into()));
    check_eq!(fold(Expr::Mul(x(), Box::new(Expr::Add(n(2), n(-2))))), Expr::Num(0));
    check_eq!(fold(Expr::Add(x(), n(2))), Expr::Add(x(), n(2)));
    cm::done();
}
```
- **L5–L6** Fold the children **first** (bottom-up), then look at the results: `(1 + 2) * 4` folds the inner sum to `3` before the multiplication sees two constants. The starter didn't recurse and ignored multiplication.
- **L7** Both operands constant: compute.
- **L8** Or-patterns bind `e` in both alternatives, so one arm handles `0 + x` and `x + 0`.
- **L11–L15** The same for products; `x * 0` gives 0 regardless of `x` (valid here because expressions have no side effects — a real compiler must not delete a call that prints).
- **L17** `Num` and `Var` are already folded. Because `fold` takes the tree by value and rebuilds it, no cloning is needed: subtrees are moved out of their boxes with `*a`.
:::

## 27.5 Bytecode and the virtual machine

A **stack machine** evaluates expressions by pushing operands and letting each operator pop its inputs and push its result — exactly the postfix order of the tree: `(1 + 2) * 4` compiles to `Const 1, Const 2, Add, Const 4, Mul`. Variables live in numbered **slots** in the current call frame (`Load 0`, `Store 1`), resolved by the compiler, so the VM never looks names up at run time.

Control flow becomes jumps. Since the compiler doesn't know where an `if` ends when it emits the conditional jump, it emits a placeholder and **patches** the target later:

```text
if c { A } else { B }          while c { A }
      <c>                      top: <c>
      JumpIfFalse else              JumpIfFalse end
      <A>                           <A>
      Jump end                      Jump top
else: <B>                      end:
end:
```

A function **call** pushes a frame recording which function runs, its instruction pointer and the stack position where its arguments and locals start (`base`); `Ret` pops the frame, discards its slots and pushes the result for the caller.

:::quiz single
Why does the compiler emit `JumpIfFalse(0)` and fix it later?
- [ ] 0 is a special "next instruction" value
- [x] The jump target (the end of the then-branch) isn't known until that branch has been compiled, so the placeholder is patched afterwards
- [ ] To save memory
- [ ] The VM ignores jump targets
> This is called backpatching.
:::

:::quiz multi
Which statements describe the stack VM in this module?
- [x] Operators pop operands and push results
- [x] Local variables are addressed by slot numbers relative to the frame's base
- [x] Each call pushes a frame with its own instruction pointer
- [ ] Variable names are looked up in a hash map on every access
> Names are resolved to slots once, at compile time.
:::

:::exercise A stack machine
Implement `fn exec(code: &[Op]) -> Result<Vec<i64>, String>` for the instructions below, returning the final stack. `Push(v)` pushes; `Add`/`Mul`/`Sub` pop `b` then `a` and push `a op b`; `Dup` duplicates the top; `JumpIfZero(t)` pops a value and jumps to instruction `t` if it is 0; `Jump(t)` jumps. Errors: `"stack underflow at N"` when an instruction lacks operands (N = instruction index), and `"step limit"` after 10 000 executed instructions (to catch infinite loops).
```rust starter
#[derive(Debug, Clone, Copy)]
enum Op { Push(i64), Add, Sub, Mul, Dup, Jump(usize), JumpIfZero(usize) }

fn exec(code: &[Op]) -> Result<Vec<i64>, String> {
    let mut stack = Vec::new();
    for op in code {
        match *op {
            Op::Push(v) => stack.push(v),
            Op::Add => { let b = stack.pop().unwrap(); let a = stack.pop().unwrap(); stack.push(a + b); }
            _ => {}
        }
    }
    Ok(stack)
}
```
```rust solution
#[derive(Debug, Clone, Copy)]
enum Op { Push(i64), Add, Sub, Mul, Dup, Jump(usize), JumpIfZero(usize) }

fn exec(code: &[Op]) -> Result<Vec<i64>, String> {
    let mut stack: Vec<i64> = Vec::new();
    let mut ip = 0;
    let mut steps = 0;
    while ip < code.len() {
        steps += 1;
        if steps > 10_000 { return Err("step limit".into()); }
        let at = ip;
        ip += 1;
        let underflow = || format!("stack underflow at {at}");
        match code[at] {
            Op::Push(v) => stack.push(v),
            Op::Dup => { let v = *stack.last().ok_or_else(underflow)?; stack.push(v); }
            Op::Add | Op::Sub | Op::Mul => {
                let b = stack.pop().ok_or_else(underflow)?;
                let a = stack.pop().ok_or_else(underflow)?;
                stack.push(match code[at] { Op::Add => a + b, Op::Sub => a - b, _ => a * b });
            }
            Op::Jump(t) => ip = t,
            Op::JumpIfZero(t) => { if stack.pop().ok_or_else(underflow)? == 0 { ip = t; } }
        }
    }
    Ok(stack)
}
```
```rust tests
fn main() {
    use Op::*;
    check_eq!(exec(&[Push(1), Push(2), Add, Push(4), Mul]), Ok(vec![12]));
    check_eq!(exec(&[Push(10), Push(3), Sub]), Ok(vec![7]));
    check_eq!(exec(&[Push(3), Dup, Push(-1), Add, Dup, JumpIfZero(7), Jump(1)]), Ok(vec![3, 2, 1, 0]));
    check_eq!(exec(&[Push(1), Add]), Err("stack underflow at 1".to_string()));
    check_eq!(exec(&[Jump(0)]), Err("step limit".to_string()));
    check_eq!(exec(&[Push(0), JumpIfZero(3), Push(9), Push(5)]), Ok(vec![5]));
    cm::done();
}
```
- **L5–L8** The VM state: a value stack, an instruction pointer and a step counter. The loop runs until the pointer leaves the code. The starter iterated over the code once, so jumps were impossible.
- **L9–L10** A step limit guards against programs that never terminate.
- **L11–L13** Remember the current index for error messages, then advance; jumps overwrite `ip`. The closure builds the underflow message lazily.
- **L14–L16** `Dup` copies the top without popping; `last()` returns `None` on an empty stack, and `?` turns that into an error instead of a panic.
- **L17–L21** Binary operators pop the right operand first (it was pushed last).
- **L22–L23** Unconditional and conditional jumps simply set the instruction pointer.
:::

:::exercise Compile an expression tree to stack code
Write `fn compile(e: &Expr, code: &mut Vec<Op>)` that appends stack-machine instructions for an expression tree, so that executing them leaves the expression's value on the stack. Literals become `Push(n)`; variables become `Load(slot)` with the slot found in `vars` (the position of the name in the slice; unknown names give `Err("unknown variable x")`); binary operations compile their **left operand, then their right operand, then the operator**. The signature is `fn compile(e: &Expr, vars: &[&str], code: &mut Vec<Op>) -> Result<(), String>`.
```rust starter
#[derive(Debug, Clone, Copy, PartialEq)]
enum Op { Push(i64), Load(usize), Add, Sub, Mul }

enum Expr { Num(i64), Var(&'static str), Bin(Box<Expr>, char, Box<Expr>) }

fn compile(e: &Expr, vars: &[&str], code: &mut Vec<Op>) -> Result<(), String> {
    match e {
        Expr::Num(n) => code.push(Op::Push(*n)),
        Expr::Var(_) => code.push(Op::Load(0)),
        Expr::Bin(a, op, b) => {
            code.push(match op { '+' => Op::Add, '-' => Op::Sub, _ => Op::Mul });
            compile(a, vars, code)?;
            compile(b, vars, code)?;
        }
    }
    Ok(())
}
```
```rust solution
#[derive(Debug, Clone, Copy, PartialEq)]
enum Op { Push(i64), Load(usize), Add, Sub, Mul }

enum Expr { Num(i64), Var(&'static str), Bin(Box<Expr>, char, Box<Expr>) }

fn compile(e: &Expr, vars: &[&str], code: &mut Vec<Op>) -> Result<(), String> {
    match e {
        Expr::Num(n) => code.push(Op::Push(*n)),
        Expr::Var(name) => {
            let slot = vars.iter().position(|v| v == name).ok_or(format!("unknown variable {name}"))?;
            code.push(Op::Load(slot));
        }
        Expr::Bin(a, op, b) => {
            compile(a, vars, code)?;
            compile(b, vars, code)?;
            code.push(match op {
                '+' => Op::Add,
                '-' => Op::Sub,
                '*' => Op::Mul,
                other => return Err(format!("unknown operator {other}")),
            });
        }
    }
    Ok(())
}
```
```rust tests
fn run(code: &[Op], env: &[i64]) -> i64 {
    let mut st = Vec::new();
    for op in code {
        match *op {
            Op::Push(n) => st.push(n),
            Op::Load(s) => st.push(env[s]),
            _ => { let b = st.pop().unwrap(); let a = st.pop().unwrap();
                   st.push(match *op { Op::Add => a + b, Op::Sub => a - b, _ => a * b }); }
        }
    }
    st.pop().unwrap()
}
fn bin(a: Expr, op: char, b: Expr) -> Expr { Expr::Bin(Box::new(a), op, Box::new(b)) }

fn main() {
    use Expr::*;
    let e = bin(bin(Num(2), '+', Var("x")), '*', bin(Var("y"), '-', Num(1)));   // (2 + x) * (y - 1)
    let mut code = Vec::new();
    check!(compile(&e, &["x", "y"], &mut code).is_ok());
    check_eq!(code, vec![Op::Push(2), Op::Load(0), Op::Add, Op::Load(1), Op::Push(1), Op::Sub, Op::Mul]);
    check_eq!(run(&code, &[3, 10]), 45);
    let mut c2 = Vec::new();
    check_eq!(compile(&bin(Num(8), '-', Num(3)), &[], &mut c2).map(|_| run(&c2, &[])), Ok(5));
    check_eq!(compile(&Var("z"), &["x"], &mut Vec::new()), Err("unknown variable z".to_string()));
    cm::done();
}
```
- **L6–L8** A post-order walk of the tree produces postfix (reverse Polish) code. A literal is a leaf: push it.
- **L9–L12** Variables were resolved to slots by name, at compile time; the virtual machine only ever sees numbers. The starter loaded slot 0 for every variable.
- **L13–L22** Operands first, then the operator. When the operator runs, its two inputs are the top two values on the stack, left below right; that is why `-` computes `a - b` correctly. The starter emitted the operator **before** its operands (prefix order), which a stack machine can't execute. Unknown operators become errors rather than silently compiling to `Mul`.
:::

## 27.6 Memory for your language: mark and sweep

As soon as Ferrite has lists or objects that can point at each other, somebody has to free them. The language you write *in* has ownership, but the language you *build* probably hasn't. The classic answer is a **tracing garbage collector**, and in Rust it takes surprisingly little code if all objects live in one arena and refer to each other by index.

1. **Mark.** Start at the *roots* (the VM's stack and the globals) and follow every link. Whatever you reach is alive.
2. **Sweep.** Go through the arena once. What isn't marked is garbage: put its slot on a free list.

```rust
#[derive(Debug)]
struct Obj { links: Vec<usize>, marked: bool }

#[derive(Default)]
struct Heap { slots: Vec<Option<Obj>>, free: Vec<usize> }

impl Heap {
    fn alloc(&mut self, links: Vec<usize>) -> usize {
        let obj = Some(Obj { links, marked: false });
        if let Some(i) = self.free.pop() { self.slots[i] = obj; i }
        else { self.slots.push(obj); self.slots.len() - 1 }
    }
    fn collect(&mut self, roots: &[usize]) -> usize {
        let mut todo = roots.to_vec();
        while let Some(i) = todo.pop() {
            let obj = self.slots[i].as_mut().expect("a link to a freed object");
            if !obj.marked { obj.marked = true; todo.extend(&obj.links); }
        }
        let mut freed = 0;
        for i in 0..self.slots.len() {
            match &mut self.slots[i] {
                Some(o) if o.marked => o.marked = false,        // ready for the next time
                Some(_) => { self.slots[i] = None; self.free.push(i); freed += 1; }
                None => {}
            }
        }
        freed
    }
}

fn main() {
    let mut h = Heap::default();
    let a = h.alloc(vec![]);
    let b = h.alloc(vec![a]);
    let c = h.alloc(vec![]);
    let d = h.alloc(vec![c]);
    h.slots[c].as_mut().unwrap().links.push(d);            // c <-> d, a cycle
    println!("freed {}", h.collect(&[b]));                 // keeps b and a
    println!("new object goes into slot {}", h.alloc(vec![]));
}
```

The cycle `c ↔ d` disappears. Reference counting would have kept it for ever, because each still has one owner.

**When to collect?** A common rule: when the heap has doubled since the last time. The program then pays a constant amount per allocated object on average.

:::quiz single
What happens if the VM forgets to list a value on its stack as a root?
- [ ] Nothing, the collector finds it anyway
- [x] A live object is freed, and a later use fails or finds a different object
- [ ] The memory leaks
- [ ] The compiler rejects the program
> Too many roots only waste memory. A missing root is a bug, and typically one that appears rarely and far from its cause.
:::

:::exercise Growing threshold
Write `Trigger`: `fn on_alloc(&mut self, live: usize) -> bool` is called with the number of objects now on the heap and returns whether to collect. The first threshold is 4. After a collection, `fn collected(&mut self, live: usize)` sets the next one to twice the survivors, but never below 4.
```rust starter
struct Trigger { next: usize }

impl Trigger {
    fn new() -> Self { Trigger { next: 4 } }
    fn on_alloc(&mut self, live: usize) -> bool { live % 4 == 0 }
    fn collected(&mut self, live: usize) { self.next = live; }
}
```
```rust solution
struct Trigger { next: usize }

impl Trigger {
    fn new() -> Self { Trigger { next: 4 } }
    fn on_alloc(&mut self, live: usize) -> bool { live > self.next }
    fn collected(&mut self, live: usize) { self.next = (2 * live).max(4); }
}
```
```rust tests
fn main() {
    let mut t = Trigger::new();
    check!(!t.on_alloc(4));
    check!(t.on_alloc(5));
    t.collected(1);
    check!(!t.on_alloc(4));
    t.collected(50);
    check!(!t.on_alloc(100));
    check!(t.on_alloc(101));
    // every object survives: the number of collections must grow only like a logarithm
    let (mut t, mut runs) = (Trigger::new(), 0);
    for live in 1..=100_000 { if t.on_alloc(live) { runs += 1; t.collected(live); } }
    check!(runs <= 16);
    cm::done();
}
```
- **L5** Collect only when the heap has outgrown the limit.
- **L6** Twice the survivors: if everything survives, the pauses get rarer as the heap grows. The minimum avoids constant collections in a tiny heap.
:::

## This module on one page

- Source text → tokens → tree → bytecode → result.
- An enum per stage, and `match` to walk it.
- Pratt parsing: each operator has a binding power, and one loop does the rest.
- A stack machine needs no registers: operands are pushed, operators pop.
- Report errors with line and column from the first day.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Doing everything in one pass | small stages, each with its own tests |
| Left-associative `2 ^ 3 ^ 2` | a lower binding power on the right side |
| `panic!` on bad user code | an error value with a position |

## Module project: Ferrite, a complete small language

**Goal.** Put the pieces together into a working language called Ferrite with numbers, booleans, strings, `let` variables with block scoping, assignment, `if`/`else if`/`else`, `while`, functions with parameters, recursion and early `return` (callable before their definition), `print`, and `~` for string concatenation. Lex with line numbers; parse statements by recursive descent and expressions with Pratt binding powers; resolve every variable to a slot at compile time; compile to bytecode with backpatched jumps; run on a VM with call frames, a recursion limit and runtime errors that name the function and line. Print the disassembly of a small program, run a demo with primes, Fibonacci and Newton's method, and show the error messages for six broken programs.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::HashMap;
use std::fmt;
use std::rc::Rc;

#[derive(Debug, Clone, PartialEq)]
enum Tok { Num(f64), Str(String), Ident(String), Kw(&'static str), Sym(&'static str), Eof }

const KEYWORDS: [&str; 9] = ["let", "fn", "if", "else", "while", "return", "print", "true", "false"];
const SYMBOLS: [&str; 20] = ["==", "!=", "<=", ">=", "+", "-", "*", "/", "%", "<", ">", "=", "!", "(", ")", "{", "}", ",", ";", "~"];

fn lex(src: &str) -> Result<Vec<(Tok, u32)>, String> {
    let chars: Vec<char> = src.chars().collect();
    let (mut i, mut line, mut out) = (0, 1u32, Vec::new());
    while i < chars.len() {
        let c = chars[i];
        if c == '\n' { line += 1; i += 1; continue; }
        if c.is_whitespace() { i += 1; continue; }
        if c == '#' { while i < chars.len() && chars[i] != '\n' { i += 1; } continue; }
        let start = i;
        if c.is_ascii_digit() {
            while i < chars.len() && (chars[i].is_ascii_digit() || chars[i] == '.') { i += 1; }
            let text: String = chars[start..i].iter().collect();
            let v = text.parse().map_err(|_| format!("line {line}: bad number '{text}'"))?;
            out.push((Tok::Num(v), line));
        } else if c.is_alphabetic() || c == '_' {
            while i < chars.len() && (chars[i].is_alphanumeric() || chars[i] == '_') { i += 1; }
            let word: String = chars[start..i].iter().collect();
            match KEYWORDS.iter().find(|k| **k == word) {
                Some(k) => out.push((Tok::Kw(k), line)),
                None => out.push((Tok::Ident(word), line)),
            }
        } else if c == '"' {
            i += 1;
            while i < chars.len() && chars[i] != '"' { i += 1; }
            if i == chars.len() { return Err(format!("line {line}: unterminated string")); }
            out.push((Tok::Str(chars[start + 1..i].iter().collect()), line));
            i += 1;
        } else {
            let rest: String = chars[i..chars.len().min(i + 2)].iter().collect();
            let sym = SYMBOLS.iter().find(|s| rest.starts_with(**s)).ok_or(format!("line {line}: unexpected character '{c}'"))?;
            out.push((Tok::Sym(sym), line));
            i += sym.len();
        }
    }
    out.push((Tok::Eof, line));
    Ok(out)
}

#[derive(Debug, Clone)]
enum Expr {
    Num(f64), Bool(bool), Str(String), Var(String, u32),
    Unary(&'static str, Box<Expr>, u32),
    Binary(Box<Expr>, &'static str, Box<Expr>, u32),
    Call(String, Vec<Expr>, u32),
}

#[derive(Debug, Clone)]
enum Stmt {
    Let(String, Expr), Assign(String, Expr, u32), Print(Expr), Expr(Expr), Return(Expr),
    If(Expr, Vec<Stmt>, Vec<Stmt>), While(Expr, Vec<Stmt>),
    Fn(String, Vec<String>, Vec<Stmt>, u32),
}

struct Parser { toks: Vec<(Tok, u32)>, pos: usize }

impl Parser {
    fn peek(&self) -> &Tok { &self.toks[self.pos].0 }
    fn line(&self) -> u32 { self.toks[self.pos].1 }
    fn next(&mut self) -> Tok { let t = self.toks[self.pos].0.clone(); if t != Tok::Eof { self.pos += 1; } t }
    fn eat(&mut self, t: Tok) -> bool { if *self.peek() == t { self.pos += 1; true } else { false } }
    fn expect(&mut self, t: Tok, what: &str) -> Result<(), String> {
        if self.eat(t) { Ok(()) } else { Err(format!("line {}: expected {what}, found {:?}", self.line(), self.peek())) }
    }
    fn ident(&mut self) -> Result<String, String> {
        match self.next() { Tok::Ident(s) => Ok(s), t => Err(format!("line {}: expected a name, found {t:?}", self.line())) }
    }

    fn program(&mut self) -> Result<Vec<Stmt>, String> {
        let mut stmts = Vec::new();
        while *self.peek() != Tok::Eof { stmts.push(self.stmt()?); }
        Ok(stmts)
    }
    fn block(&mut self) -> Result<Vec<Stmt>, String> {
        self.expect(Tok::Sym("{"), "'{'")?;
        let mut stmts = Vec::new();
        while !self.eat(Tok::Sym("}")) {
            if *self.peek() == Tok::Eof { return Err(format!("line {}: unclosed block", self.line())); }
            stmts.push(self.stmt()?);
        }
        Ok(stmts)
    }
    fn stmt(&mut self) -> Result<Stmt, String> {
        let line = self.line();
        let s = match self.peek().clone() {
            Tok::Kw("let") => { self.next(); let n = self.ident()?; self.expect(Tok::Sym("="), "'='")?; Stmt::Let(n, self.expr(0)?) }
            Tok::Kw("print") => { self.next(); Stmt::Print(self.expr(0)?) }
            Tok::Kw("return") => { self.next(); Stmt::Return(self.expr(0)?) }
            Tok::Kw("if") => {
                self.next();
                let cond = self.expr(0)?;
                let then = self.block()?;
                let other = if self.eat(Tok::Kw("else")) {
                    if *self.peek() == Tok::Kw("if") { vec![self.stmt()?] } else { self.block()? }
                } else { Vec::new() };
                return Ok(Stmt::If(cond, then, other));
            }
            Tok::Kw("while") => { self.next(); let c = self.expr(0)?; return Ok(Stmt::While(c, self.block()?)); }
            Tok::Kw("fn") => {
                self.next();
                let name = self.ident()?;
                self.expect(Tok::Sym("("), "'('")?;
                let mut params = Vec::new();
                while !self.eat(Tok::Sym(")")) {
                    params.push(self.ident()?);
                    if !self.eat(Tok::Sym(",")) { self.expect(Tok::Sym(")"), "')'")?; break; }
                }
                return Ok(Stmt::Fn(name, params, self.block()?, line));
            }
            Tok::Ident(name) if self.toks[self.pos + 1].0 == Tok::Sym("=") => {
                self.pos += 2;
                Stmt::Assign(name, self.expr(0)?, line)
            }
            _ => Stmt::Expr(self.expr(0)?),
        };
        self.expect(Tok::Sym(";"), "';'")?;
        Ok(s)
    }

    fn expr(&mut self, min_bp: u8) -> Result<Expr, String> {
        let line = self.line();
        let mut lhs = match self.next() {
            Tok::Num(v) => Expr::Num(v),
            Tok::Str(s) => Expr::Str(s),
            Tok::Kw("true") => Expr::Bool(true),
            Tok::Kw("false") => Expr::Bool(false),
            Tok::Ident(name) => {
                if self.eat(Tok::Sym("(")) {
                    let mut args = Vec::new();
                    while !self.eat(Tok::Sym(")")) {
                        args.push(self.expr(0)?);
                        if !self.eat(Tok::Sym(",")) { self.expect(Tok::Sym(")"), "')'")?; break; }
                    }
                    Expr::Call(name, args, line)
                } else { Expr::Var(name, line) }
            }
            Tok::Sym("(") => { let e = self.expr(0)?; self.expect(Tok::Sym(")"), "')'")?; e }
            Tok::Sym(op @ ("-" | "!")) => Expr::Unary(op, Box::new(self.expr(7)?), line),
            t => return Err(format!("line {line}: expected an expression, found {t:?}")),
        };
        loop {
            let Tok::Sym(op) = *self.peek() else { break };
            let (l_bp, r_bp) = match op {
                "==" | "!=" => (1, 2),
                "<" | "<=" | ">" | ">=" => (3, 4),
                "+" | "-" | "~" => (5, 6),
                "*" | "/" | "%" => (7, 8),
                _ => break,
            };
            if l_bp < min_bp { break; }
            let line = self.line();
            self.next();
            let rhs = self.expr(r_bp)?;
            lhs = Expr::Binary(Box::new(lhs), op, Box::new(rhs), line);
        }
        Ok(lhs)
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Value { Nil, Num(f64), Bool(bool), Str(Rc<str>) }

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Value::Nil => write!(f, "nil"),
            Value::Num(x) => write!(f, "{x}"),
            Value::Bool(b) => write!(f, "{b}"),
            Value::Str(s) => write!(f, "{s}"),
        }
    }
}

#[derive(Debug, Clone)]
enum Op {
    Const(Value), Load(usize), Store(usize), Pop,
    Add, Sub, Mul, Div, Mod, Concat, Neg, Not,
    Eq, Ne, Lt, Le, Gt, Ge,
    Jump(usize), JumpIfFalse(usize),
    Call(usize, usize), Ret, Print,
}

#[derive(Default)]
struct Function { name: String, arity: usize, n_locals: usize, code: Vec<Op>, lines: Vec<u32> }

struct Compiler<'p> { fn_index: &'p HashMap<String, (usize, usize)>, f: Function, scope: HashMap<String, usize> }

impl Compiler<'_> {
    fn emit(&mut self, op: Op, line: u32) -> usize { self.f.code.push(op); self.f.lines.push(line); self.f.code.len() - 1 }
    fn patch(&mut self, at: usize) {
        let target = self.f.code.len();
        match &mut self.f.code[at] { Op::Jump(t) | Op::JumpIfFalse(t) => *t = target, _ => unreachable!() }
    }
    fn declare(&mut self, name: &str) -> usize {
        let slot = self.f.n_locals;
        self.f.n_locals += 1;
        self.scope.insert(name.to_string(), slot);
        slot
    }
    fn block(&mut self, stmts: &[Stmt]) -> Result<(), String> {
        let saved = self.scope.clone();
        for s in stmts { self.stmt(s)?; }
        self.scope = saved;
        Ok(())
    }
    fn stmt(&mut self, s: &Stmt) -> Result<(), String> {
        match s {
            Stmt::Let(name, e) => { self.expr(e)?; let slot = self.declare(name); self.emit(Op::Store(slot), 0); }
            Stmt::Assign(name, e, line) => {
                self.expr(e)?;
                let slot = *self.scope.get(name).ok_or(format!("line {line}: assignment to undeclared variable '{name}'"))?;
                self.emit(Op::Store(slot), *line);
            }
            Stmt::Print(e) => { self.expr(e)?; self.emit(Op::Print, 0); }
            Stmt::Expr(e) => { self.expr(e)?; self.emit(Op::Pop, 0); }
            Stmt::Return(e) => { self.expr(e)?; self.emit(Op::Ret, 0); }
            Stmt::If(cond, then, other) => {
                self.expr(cond)?;
                let jf = self.emit(Op::JumpIfFalse(0), 0);
                self.block(then)?;
                let j = self.emit(Op::Jump(0), 0);
                self.patch(jf);
                self.block(other)?;
                self.patch(j);
            }
            Stmt::While(cond, body) => {
                let top = self.f.code.len();
                self.expr(cond)?;
                let jf = self.emit(Op::JumpIfFalse(0), 0);
                self.block(body)?;
                self.emit(Op::Jump(top), 0);
                self.patch(jf);
            }
            Stmt::Fn(name, _, _, line) => return Err(format!("line {line}: function '{name}' must be defined at top level")),
        }
        Ok(())
    }
    fn expr(&mut self, e: &Expr) -> Result<(), String> {
        match e {
            Expr::Num(v) => { self.emit(Op::Const(Value::Num(*v)), 0); }
            Expr::Bool(b) => { self.emit(Op::Const(Value::Bool(*b)), 0); }
            Expr::Str(s) => { self.emit(Op::Const(Value::Str(s.as_str().into())), 0); }
            Expr::Var(name, line) => {
                let slot = *self.scope.get(name).ok_or(format!("line {line}: unknown variable '{name}'"))?;
                self.emit(Op::Load(slot), *line);
            }
            Expr::Unary(op, x, line) => { self.expr(x)?; self.emit(if *op == "-" { Op::Neg } else { Op::Not }, *line); }
            Expr::Binary(a, op, b, line) => {
                self.expr(a)?;
                self.expr(b)?;
                let o = match *op {
                    "+" => Op::Add, "-" => Op::Sub, "*" => Op::Mul, "/" => Op::Div, "%" => Op::Mod, "~" => Op::Concat,
                    "==" => Op::Eq, "!=" => Op::Ne, "<" => Op::Lt, "<=" => Op::Le, ">" => Op::Gt, _ => Op::Ge,
                };
                self.emit(o, *line);
            }
            Expr::Call(name, args, line) => {
                let &(idx, arity) = self.fn_index.get(name).ok_or(format!("line {line}: unknown function '{name}'"))?;
                if args.len() != arity { return Err(format!("line {line}: '{name}' takes {arity} argument(s), got {}", args.len())); }
                for a in args { self.expr(a)?; }
                self.emit(Op::Call(idx, arity), *line);
            }
        }
        Ok(())
    }
}

fn compile(program: &[Stmt]) -> Result<Vec<Function>, String> {
    let mut fn_index = HashMap::new();
    fn_index.insert("<main>".to_string(), (0, 0));
    for s in program {
        if let Stmt::Fn(name, params, _, line) = s {
            let id = fn_index.len();
            if fn_index.insert(name.clone(), (id, params.len())).is_some() { return Err(format!("line {line}: function '{name}' defined twice")); }
        }
    }
    let mut funcs: Vec<Function> = (0..fn_index.len()).map(|_| Function::default()).collect();
    let mut main = Compiler { fn_index: &fn_index, f: Function { name: "<main>".into(), ..Default::default() }, scope: HashMap::new() };
    for s in program {
        match s {
            Stmt::Fn(name, params, body, _) => {
                let mut c = Compiler { fn_index: &fn_index, f: Function { name: name.clone(), arity: params.len(), ..Default::default() }, scope: HashMap::new() };
                for p in params { c.declare(p); }
                c.block(body)?;
                c.emit(Op::Const(Value::Nil), 0);
                c.emit(Op::Ret, 0);
                funcs[fn_index[name].0] = c.f;
            }
            other => main.stmt(other)?,
        }
    }
    main.emit(Op::Const(Value::Nil), 0);
    main.emit(Op::Ret, 0);
    funcs[0] = main.f;
    Ok(funcs)
}

struct Frame { func: usize, ip: usize, base: usize }

struct Vm<'f> { funcs: &'f [Function], stack: Vec<Value>, frames: Vec<Frame>, out: Vec<String>, executed: u64 }

impl Vm<'_> {
    fn num(&self, v: &Value) -> Result<f64, String> {
        match v { Value::Num(x) => Ok(*x), other => Err(format!("expected a number, found {other}")) }
    }
    fn run(&mut self) -> Result<(), String> {
        self.frames.push(Frame { func: 0, ip: 0, base: 0 });
        self.stack.resize(self.funcs[0].n_locals, Value::Nil);
        loop {
            let fr = self.frames.last_mut().unwrap();
            let (func, ip, base) = (fr.func, fr.ip, fr.base);
            fr.ip += 1;
            self.executed += 1;
            let op = &self.funcs[func].code[ip];
            let fail = |msg: String| format!("runtime error in {} (line {}): {msg}", self.funcs[func].name, self.funcs[func].lines[ip]);
            match op {
                Op::Const(v) => self.stack.push(v.clone()),
                Op::Load(s) => self.stack.push(self.stack[base + s].clone()),
                Op::Store(s) => { let v = self.stack.pop().unwrap(); self.stack[base + s] = v; }
                Op::Pop => { self.stack.pop(); }
                Op::Print => { let v = self.stack.pop().unwrap(); self.out.push(v.to_string()); }
                Op::Neg => { let v = self.stack.pop().unwrap(); let x = self.num(&v).map_err(fail)?; self.stack.push(Value::Num(-x)); }
                Op::Not => { let v = self.stack.pop().unwrap(); self.stack.push(Value::Bool(v == Value::Bool(false) || v == Value::Nil)); }
                Op::Eq | Op::Ne => {
                    let b = self.stack.pop().unwrap();
                    let a = self.stack.pop().unwrap();
                    self.stack.push(Value::Bool((a == b) == matches!(op, Op::Eq)));
                }
                Op::Concat => {
                    let b = self.stack.pop().unwrap();
                    let a = self.stack.pop().unwrap();
                    self.stack.push(Value::Str(format!("{a}{b}").into()));
                }
                Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Mod | Op::Lt | Op::Le | Op::Gt | Op::Ge => {
                    let b = self.stack.pop().unwrap();
                    let a = self.stack.pop().unwrap();
                    let (x, y) = (self.num(&a).map_err(&fail)?, self.num(&b).map_err(&fail)?);
                    let r = match op {
                        Op::Add => Value::Num(x + y),
                        Op::Sub => Value::Num(x - y),
                        Op::Mul => Value::Num(x * y),
                        Op::Div if y == 0.0 => return Err(fail("division by zero".into())),
                        Op::Div => Value::Num(x / y),
                        Op::Mod => Value::Num(x % y),
                        Op::Lt => Value::Bool(x < y),
                        Op::Le => Value::Bool(x <= y),
                        Op::Gt => Value::Bool(x > y),
                        _ => Value::Bool(x >= y),
                    };
                    self.stack.push(r);
                }
                Op::Jump(t) => self.frames.last_mut().unwrap().ip = *t,
                Op::JumpIfFalse(t) => {
                    let c = self.stack.pop().unwrap();
                    if c == Value::Bool(false) || c == Value::Nil { self.frames.last_mut().unwrap().ip = *t; }
                }
                Op::Call(f, argc) => {
                    if self.frames.len() >= 256 { return Err(fail("stack overflow (recursion deeper than 256)".into())); }
                    let new_base = self.stack.len() - argc;
                    self.stack.resize(new_base + self.funcs[*f].n_locals, Value::Nil);
                    self.frames.push(Frame { func: *f, ip: 0, base: new_base });
                }
                Op::Ret => {
                    let result = self.stack.pop().unwrap();
                    self.frames.pop();
                    if self.frames.is_empty() { return Ok(()); }
                    self.stack.truncate(base);
                    self.stack.push(result);
                }
            }
        }
    }
}

fn run_source(src: &str) -> Result<(Vec<String>, u64), String> {
    let program = Parser { toks: lex(src)?, pos: 0 }.program()?;
    let funcs = compile(&program)?;
    let mut vm = Vm { funcs: &funcs, stack: Vec::new(), frames: Vec::new(), out: Vec::new(), executed: 0 };
    vm.run()?;
    Ok((vm.out, vm.executed))
}

fn disassemble(f: &Function) {
    println!("== {} (arity {}, {} locals) ==", f.name, f.arity, f.n_locals);
    for (i, op) in f.code.iter().enumerate() {
        println!("{i:4}  {op:?}");
    }
}

fn main() {
    let src = r#"
        # recursion, loops, strings and functions defined after use
        fn fib(n) {
            if n < 2 { return n; }
            return fib(n - 1) + fib(n - 2);
        }
        fn is_prime(n) {
            if n < 2 { return false; }
            let d = 2;
            while d * d <= n {
                if n % d == 0 { return false; }
                d = d + 1;
            }
            return true;
        }
        let i = 0;
        let primes = "";
        while i < 30 {
            if is_prime(i) { primes = primes ~ i ~ " "; }
            i = i + 1;
        }
        print "primes: " ~ primes;
        print "fib(20) = " ~ fib(20);
        print "sqrt(2) by Newton: " ~ newton(2, 6);
        fn newton(a, steps) {
            let x = a;
            while steps > 0 { x = (x + a / x) / 2; steps = steps - 1; }
            return x;
        }
    "#;
    match run_source(src) {
        Ok((out, n)) => { for line in &out { println!("{line}"); } println!("({n} instructions executed)"); }
        Err(e) => println!("{e}"),
    }

    let small = "fn sq(x) { return x * x; } print sq(3) + 1;";
    let funcs = compile(&Parser { toks: lex(small).unwrap(), pos: 0 }.program().unwrap()).unwrap();
    for f in &funcs { disassemble(f); }

    for bad in [
        "print 1 + ;",
        "let x = 1; print y;",
        "fn f(a) { return a; } print f(1, 2);",
        "print \"n = \" ~ 10 / (5 - 5);",
        "print -\"text\";",
        "fn down(n) { return down(n + 1); } print down(0);",
    ] {
        println!("{:<48} -> {}", bad, run_source(bad).map(|(o, _)| o.join(" ")).unwrap_or_else(|e| e));
    }
}
```
- **L5–L9** Tokens carry their kind and payload; keywords and symbols are `&'static str` from fixed tables, so matching on them reads naturally (`Tok::Kw("if")`). The symbol table lists two-character operators first, which gives maximal munch for free.
- **L11–L47** The lexer: line counting, whitespace and `#` comments skipped, number and identifier runs, keywords recognised by lookup, string literals, and symbols. Every token is paired with its line; errors carry the line too.
- **L49–L62** The AST. Expressions that can fail at compile or run time keep their line number; statements include function definitions so the parser can accept them anywhere at top level.
- **L64–L76** Parser helpers: `peek` and `next` (which never moves past `Eof`, so lookahead is always safe), `eat` for optional tokens, `expect` for required ones with a helpful message, `ident` for names.
- **L78–L91** A program is a list of statements; a block is statements between braces, with a clear error for an unclosed brace.
- **L92–L127** Recursive descent for statements, one arm per leading keyword. `else if` is parsed as an `else` containing a single `if` statement, so no extra AST node is needed. Assignment is distinguished from an expression statement by peeking one token further for `=`. Statements other than blocks require a `;`.
- **L129–L149** Pratt parsing, prefix position: literals, variables, calls (an identifier followed by `(`), parenthesised expressions, and unary operators binding with power 7.
- **L150–L166** The infix loop with binding powers: comparisons lowest, then `+ - ~`, then `* / %`; all left-associative. The loop stops at any token that isn't an infix operator, such as `;`, `)`, `{` or `,`.
- **L169–L181** Run-time values. Strings are `Rc<str>`: copying a string value onto the stack is a reference-count increment, not a copy of the text.
- **L183–L190** The instruction set: 23 instructions. `Call(f, argc)` refers to functions by index, resolved at compile time.
- **L192–L195** A compiled function: its code with a parallel `lines` array for error messages, and how many local slots it needs. The compiler holds the function table and the current scope (name → slot).
- **L198–L202** `emit` appends an instruction and returns its index, which is what `patch` needs to fill in a jump target once it's known.
- **L203–L214** Every `let` gets a fresh slot; a block saves and restores the scope map, so inner variables go out of scope at the closing brace (their slots simply aren't reused — simple and correct).
- **L215–L246** Compiling statements. `let` evaluates then stores; assignment checks the variable exists; expression statements pop their unused result. `if` and `while` follow the jump layouts from 27.5, with backpatching. Nested function definitions are rejected with a clear message.
- **L247–L275** Compiling expressions to postfix code: operands first, operator last. Variables become `Load(slot)`; calls check that the function exists and the argument count matches — errors found before the program runs.
- **L277–L305** Two passes over the program: first collect all function names (so functions can be called before their definition, like `newton` in the demo), then compile each function with its parameters in slots `0..arity`, and the remaining top-level statements into `<main>`. Every function ends with an implicit `return nil`.
- **L307–L314** The VM: a value stack shared by all frames, the frame stack, captured output, and an instruction counter.
- **L315–L325** The dispatch loop: fetch the instruction at the current frame's `ip`, advance, execute. The `fail` closure formats runtime errors with the function's name and the source line of the failing instruction.
- **L326–L342** Stack manipulation, printing, unary operators, equality on any values, and string concatenation with `~` using each value's `Display`.
- **L343–L360** Arithmetic and comparisons require numbers; division by zero is reported rather than producing infinity.
- **L361–L365** Jumps set `ip`; only `false` and `nil` are falsy.
- **L366–L371** A call: the arguments are already on the stack and become the first local slots; the stack is extended for the remaining locals, and a new frame starts at instruction 0. A depth limit turns runaway recursion into an error instead of exhausting memory.
- **L372–L378** Return: pop the result, discard the callee's frame and slots, push the result for the caller; returning from `<main>` ends the program.
- **L384–L397** The full pipeline in four lines, and a disassembler — indispensable when debugging a compiler.
- **L399–L449** The demo program (primes by trial division, recursive Fibonacci, Newton's method for √2 called before its definition), the bytecode of a tiny program, and six broken programs covering a syntax error, an unknown variable, a wrong argument count, division by zero, a type error and infinite recursion.

Output:

```text
primes: 2 3 5 7 11 13 17 19 23 29 
fib(20) = 6765
sqrt(2) by Newton: 1.414213562373095
(220425 instructions executed)
== <main> (arity 0, 0 locals) ==
   0  Const(Num(3.0))
   1  Call(1, 1)
   2  Const(Num(1.0))
   3  Add
   4  Print
   5  Const(Nil)
   6  Ret
== sq (arity 1, 1 locals) ==
   0  Load(0)
   1  Load(0)
   2  Mul
   3  Ret
   4  Const(Nil)
   5  Ret
print 1 + ;                                      -> line 1: expected an expression, found Sym(";")
let x = 1; print y;                              -> line 1: unknown variable 'y'
fn f(a) { return a; } print f(1, 2);             -> line 1: 'f' takes 1 argument(s), got 2
print "n = " ~ 10 / (5 - 5);                     -> runtime error in <main> (line 1): division by zero
print -"text";                                   -> runtime error in <main> (line 1): expected a number, found text
fn down(n) { return down(n + 1); } print down(0); -> runtime error in down (line 1): stack overflow (recursion deeper than 256)
```

**Where to go next.** Closures (capturing variables in heap-allocated "upvalues"), arrays and maps with a garbage collector (or `Rc` plus cycle collection), a REPL, better error recovery (reporting several errors per run), static types with inference, and a register-based VM or a JIT. *Crafting Interpreters* by Robert Nystrom covers most of these in depth and translates naturally to Rust.
:::

## Five books, one chapter

:::merge
all: No book in this set builds a language, but each has a piece that this project uses.
trpl | contributes the state of mind: enums for alternatives, `Box` for trees, tests for every stage.
progrust | shows how a whole JSON document fits into one small enum, and how the compiler lays it out.
inaction | runs a program on a hand-made processor, the closest relative of our virtual machine (Module 33 here).
rustaceans | explains the interface questions that appear once your language is a library.
differ: The standard text on this subject is *Crafting Interpreters* by Robert Nystrom, free online, with code in Java and C. After this module you can follow it and write everything in Rust.
:::

**Further reading on this topic**

:::books
effective | Item 1 | Types that describe your syntax exactly
perfbook | Type Sizes | Small tokens and tree nodes are fast ones
:::
