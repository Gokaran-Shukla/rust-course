---
title: I/O, Files, Processes and Networking
part: Part IV · Systems and Expert
focus: ★★☆ Advanced
time: 10 h
summary: Talking to the outside world. The Read, Write and BufRead traits and why buffering matters; files and paths, directories, metadata and atomic writes; binary formats with explicit endianness; reading standard input, environment variables and command-line arguments; running other programs with std::process::Command, pipes and exit codes; TCP clients and servers with std::net, and a line protocol; and how these pieces combine in command-line tools. Project: a checkpointed binary data store for simulation snapshots with a CSV export.
tag: Read, write, launch, connect: how a program meets the world.
first: 1,2,3
---

Everything a program does that's visible to the world goes through I/O: reading input files, writing results, launching jobs, talking to servers. Rust's standard library models I/O with a few small traits that compose well, and makes every failure an explicit `io::Result`.

:::start
plain: Reading from a disk byte by byte is like fetching sugar one grain at a time. A buffer is the sugar bowl. The same `Read` and `Write` words work for files, the network and memory.
can: read and write files without loading them whole
can: start another program and use its output
can: open a TCP connection
words: buffer, I/O stream, file descriptor, standard input, file path, atomic rename, process, socket, exit code
:::

## 26.1 Read, Write and buffering

Two traits underlie all byte I/O:

| Trait | Core method | Implemented by |
|---|---|---|
| `Read` | `read(&mut self, buf: &mut [u8]) -> io::Result<usize>` | `File`, `TcpStream`, `Stdin`, `&[u8]`, `Cursor<Vec<u8>>`, `ChildStdout`… |
| `Write` | `write(&mut self, buf: &[u8]) -> io::Result<usize>`, `flush` | `File`, `TcpStream`, `Stdout`, `Vec<u8>`, `Cursor`… |
| `BufRead` | `read_line`, `lines()`, `fill_buf` | `BufReader<R>`, `StdinLock`, `&[u8]`, `Cursor` |

`read` may return fewer bytes than requested; `read_exact` and `read_to_end` loop for you. `write` may write fewer bytes too; `write_all` loops. Because these are traits, a function written against `impl Read` works identically on a file, a network socket or an in-memory buffer — which also makes it trivially testable.

**Buffering** matters enormously. Each `read`/`write` on a `File` is a system call costing around a microsecond; writing a million small records unbuffered means a million system calls. `BufWriter` collects writes in an 8 KiB buffer and issues one system call per buffer; `BufReader` does the same for reads and adds line-oriented methods.

```rust
use std::io::{self, BufRead, BufReader, BufWriter, Cursor, Read, Write};

fn count_words(input: impl BufRead) -> io::Result<(usize, usize)> {    // works on any buffered reader
    let (mut lines, mut words) = (0, 0);
    for line in input.lines() {
        let line = line?;
        lines += 1;
        words += line.split_whitespace().count();
    }
    Ok((lines, words))
}

fn main() -> io::Result<()> {
    let text = "the quick brown fox\njumps over\nthe lazy dog\n";
    println!("{:?}", count_words(text.as_bytes())?);                   // &[u8] implements BufRead
    println!("{:?}", count_words(BufReader::new(Cursor::new(text)))?);

    let mut out = BufWriter::new(Vec::new());                          // write into memory
    for i in 0..3 {
        writeln!(out, "row {i}: {}", i * i)?;
    }
    let bytes = out.into_inner().map_err(|e| e.into_error())?;         // flush and take the Vec back
    print!("{}", String::from_utf8_lossy(&bytes));

    let mut first4 = [0u8; 4];
    Cursor::new(&bytes).read_exact(&mut first4)?;
    println!("first bytes: {first4:?} = {:?}", std::str::from_utf8(&first4).unwrap());

    let stdout = io::stdout();
    let mut lock = stdout.lock();                                       // lock once for many writes
    writeln!(lock, "done")?;
    Ok(())
}
```

`println!` locks stdout on every call, and stdout is line-buffered; for heavy output, take `io::stdout().lock()` once and wrap it in a `BufWriter`. Note that a `BufWriter` flushes on drop but **ignores** errors there — call `flush()` (or `into_inner`) yourself when you care whether the write succeeded.

:::quiz single
Why can `count_words` accept both `text.as_bytes()` and a `BufReader<Cursor<…>>`?
- [ ] Rust converts all inputs to `String`
- [x] Both implement the `BufRead` trait, and the function is generic over it
- [ ] `as_bytes` creates a file
- [ ] `impl BufRead` means dynamic dispatch on strings only
> Writing I/O code against traits lets tests feed in-memory data instead of files.
:::

:::quiz multi
Which statements about Rust I/O are true?
- [x] `read` may return fewer bytes than the buffer's length
- [x] `BufWriter` reduces the number of system calls for many small writes
- [x] Errors from a `BufWriter`'s final flush are lost if you rely on drop
- [ ] `println!` is the fastest way to write millions of lines
> Lock stdout once and buffer it.
:::

:::exercise Parse a CSV-like stream
Write `fn column_sums(input: impl BufRead) -> Result<Vec<f64>, String>` that reads comma-separated numeric rows, skipping a first header line and blank lines, and returns the sum of each column. All rows must have the same number of columns as the header: report `"line N: expected C columns, found K"` (lines counted from 1, the header being line 1), and `"line N: bad number 'x'"` for unparsable fields. Trim whitespace around fields.
```rust starter
use std::io::BufRead;

fn column_sums(input: impl BufRead) -> Result<Vec<f64>, String> {
    let mut sums = Vec::new();
    for line in input.lines().skip(1) {
        let line = line.map_err(|e| e.to_string())?;
        for (i, f) in line.split(',').enumerate() {
            let v: f64 = f.trim().parse().unwrap_or(0.0);
            if i >= sums.len() { sums.push(0.0); }
            sums[i] += v;
        }
    }
    Ok(sums)
}
```
```rust solution
use std::io::BufRead;

fn column_sums(input: impl BufRead) -> Result<Vec<f64>, String> {
    let mut lines = input.lines();
    let header = match lines.next() {
        Some(h) => h.map_err(|e| e.to_string())?,
        None => return Ok(Vec::new()),
    };
    let ncols = header.split(',').count();
    let mut sums = vec![0.0; ncols];
    for (idx, line) in lines.enumerate() {
        let n = idx + 2;
        let line = line.map_err(|e| e.to_string())?;
        if line.trim().is_empty() { continue; }
        let fields: Vec<&str> = line.split(',').map(str::trim).collect();
        if fields.len() != ncols {
            return Err(format!("line {n}: expected {ncols} columns, found {}", fields.len()));
        }
        for (sum, f) in sums.iter_mut().zip(&fields) {
            *sum += f.parse::<f64>().map_err(|_| format!("line {n}: bad number '{f}'"))?;
        }
    }
    Ok(sums)
}
```
```rust tests
fn main() {
    let ok = "t, x, y\n0, 1.5, 2\n\n1, 2.5, -1\n2 , 3 ,0.5\n";
    check_eq!(column_sums(ok.as_bytes()), Ok(vec![3.0, 7.0, 1.5]));
    check_eq!(column_sums("a,b\n1,2\n3\n".as_bytes()), Err("line 3: expected 2 columns, found 1".to_string()));
    check_eq!(column_sums("a,b\n1,2\n3,x7\n".as_bytes()), Err("line 3: bad number 'x7'".to_string()));
    check_eq!(column_sums("".as_bytes()), Ok(vec![]));
    check_eq!(column_sums(std::io::Cursor::new("p\n4\n5")), Ok(vec![9.0]));
    cm::done();
}
```
- **L4–L8** Take the header explicitly; an empty input has no columns.
- **L9–L10** The header fixes the column count, and the sums start at zero.
- **L11–L14** `enumerate` counts from 0 after the header, so the file's line number is `idx + 2`; blank lines are skipped but still counted.
- **L15–L18** Split, trim and validate the shape before using any values. The starter neither checked the shape nor reported bad numbers: `unwrap_or(0.0)` turns corrupt data into silently wrong sums, the worst failure mode in data processing.
- **L19–L21** `zip` pairs each running sum with its field, and the parse error is mapped to a message carrying the line number.
:::

## 26.2 Files, paths and directories

```rust
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};

fn main() -> io::Result<()> {
    let dir: PathBuf = std::env::temp_dir().join(format!("rm-demo-{}", std::process::id()));
    fs::create_dir_all(&dir)?;                                      // mkdir -p

    let log = dir.join("run.log");
    fs::write(&log, "step 1 ok\n")?;                                // create/truncate and write in one call
    let mut f = OpenOptions::new().append(true).open(&log)?;        // open for appending
    writeln!(f, "step 2 ok")?;
    drop(f);

    let reader = BufReader::new(File::open(&log)?);
    for (i, line) in reader.lines().enumerate() {
        println!("{}: {}", i + 1, line?);
    }
    println!("size {} bytes", fs::metadata(&log)?.len());

    let p = Path::new("results/run_042/energy.dat");
    println!("{:?} {:?} {:?} {:?}", p.parent(), p.file_name(), p.file_stem(), p.extension());
    println!("{}", p.with_extension("csv").display());

    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        println!("found {:?} (file: {})", entry.file_name(), entry.file_type()?.is_file());
    }
    match File::open(dir.join("missing.txt")) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => println!("missing.txt: not found, as expected"),
        other => println!("unexpected: {other:?}"),
    }
    fs::remove_dir_all(&dir)?;                                       // clean up
    Ok(())
}
```

- `Path`/`PathBuf` are to `OsStr`/`OsString` what `&str`/`String` are to bytes: paths on Unix are arbitrary bytes and on Windows UTF-16, so they aren't `String`s. Use `display()` to print them and `join` to build them (never concatenate with `/`).
- `fs::read_to_string`, `fs::read`, `fs::write` are the one-liners for small files.
- `OpenOptions` gives full control: `read`, `write`, `append`, `create`, `create_new` (fail if it exists — an atomic "claim this file"), `truncate`.
- **Atomic replacement**: to update a file so a crash can never leave it half-written, write to a temporary file in the same directory, `sync_all()` it, then `fs::rename` it over the original. Rename within one file system is atomic.
- `io::ErrorKind` (`NotFound`, `PermissionDenied`, `AlreadyExists`…) lets you react to specific failures.

:::quiz single
Why is `Path` not simply a `&str`?
- [ ] For performance
- [x] Operating-system paths need not be valid UTF-8 (Unix) or are UTF-16 (Windows)
- [ ] Paths are always ASCII
- [ ] Because `/` is special
> A `&str` must be valid UTF-8; a file name can contain any bytes except `/` and NUL on Unix.
:::

:::quiz multi
How can a program update a results file so that a crash never leaves it corrupted?
- [x] Write a temporary file in the same directory
- [x] Call `sync_all()` on it so the data reaches the disk
- [x] `fs::rename` the temporary file over the original
- [ ] Open the original with `truncate(true)` and write quickly
> Truncate-then-write leaves an empty or partial file if the program dies midway.
:::

:::exercise Atomic save
Write `fn save_atomic(path: &Path, contents: &[u8]) -> io::Result<()>` that writes `contents` to a temporary file next to `path` (same directory, name: the file name with `.tmp` appended), syncs it, and renames it over `path`. If anything fails, the original file must be left untouched.
```rust starter
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

fn save_atomic(path: &Path, contents: &[u8]) -> io::Result<()> {
    let mut f = File::create(path)?;
    f.write_all(contents)?;
    Ok(())
}
```
```rust solution
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

fn save_atomic(path: &Path, contents: &[u8]) -> io::Result<()> {
    let mut tmp_name = path.file_name().ok_or(io::ErrorKind::InvalidInput)?.to_os_string();
    tmp_name.push(".tmp");
    let tmp = path.with_file_name(tmp_name);
    {
        let mut f = File::create(&tmp)?;
        f.write_all(contents)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}
```
```rust tests
fn main() {
    let dir = std::env::temp_dir().join(format!("rm-atomic-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let target = dir.join("state.json");
    fs::write(&target, b"old").unwrap();
    check!(save_atomic(&target, b"new contents").is_ok());
    check_eq!(fs::read(&target).unwrap(), b"new contents".to_vec());
    check!(!dir.join("state.json.tmp").exists());
    let bad = dir.join("no_such_dir").join("x.dat");
    check!(save_atomic(&bad, b"zzz").is_err());
    // the temporary must have been used: write via a read-only tmp location fails without touching target
    fs::create_dir(dir.join("state.json.tmp")).unwrap();
    check!(save_atomic(&target, b"clobber").is_err());
    check_eq!(fs::read(&target).unwrap(), b"new contents".to_vec());
    fs::remove_dir_all(&dir).unwrap();
    cm::done();
}
```
- **L6–L8** Build `state.json.tmp` next to the target. File names are `OsString`s, so append with `push` rather than `format!`. The temporary must be in the same directory (the same file system) for the rename to be atomic.
- **L9–L13** Write everything into the temporary and `sync_all` it, forcing the data to the disk before the rename makes it visible. The block closes the file before renaming.
- **L14** The atomic switch: readers see either the old contents or the new, never a mixture. The starter truncated the original first, which the last test catches: when writing fails, the original must survive.
:::

## 26.3 Binary formats and endianness

Text formats are convenient; binary formats are compact and fast. When writing binary data, choose the byte order explicitly — `to_le_bytes` / `from_le_bytes` (little-endian, the native order of x86 and ARM) or `to_be_bytes` (big-endian, "network order") — so files are portable between machines. Include a **magic number** and a **version** at the start so readers can reject foreign or incompatible files, and a length or count before variable-sized data.

:::widget endian
:::

```rust
use std::io::{self, Read, Write};

fn write_record(w: &mut impl Write, step: u32, energy: f64, label: &str) -> io::Result<()> {
    w.write_all(&step.to_le_bytes())?;
    w.write_all(&energy.to_le_bytes())?;
    w.write_all(&(label.len() as u16).to_le_bytes())?;          // length prefix
    w.write_all(label.as_bytes())
}

fn read_record(r: &mut impl Read) -> io::Result<(u32, f64, String)> {
    let mut b4 = [0u8; 4];
    let mut b8 = [0u8; 8];
    let mut b2 = [0u8; 2];
    r.read_exact(&mut b4)?;
    r.read_exact(&mut b8)?;
    r.read_exact(&mut b2)?;
    let mut label = vec![0u8; u16::from_le_bytes(b2) as usize];
    r.read_exact(&mut label)?;
    let label = String::from_utf8(label).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    Ok((u32::from_le_bytes(b4), f64::from_le_bytes(b8), label))
}

fn main() -> io::Result<()> {
    let mut buf = Vec::new();
    write_record(&mut buf, 1000, -7.25, "relaxed")?;
    write_record(&mut buf, 2000, -7.5, "ground state")?;
    println!("{} bytes: {:02x?}", buf.len(), &buf[..14]);
    let mut r = &buf[..];                                       // &[u8] implements Read, advancing as it reads
    while !r.is_empty() {
        println!("{:?}", read_record(&mut r)?);
    }
    Ok(())
}
```

:::quiz single
Why write `to_le_bytes()` instead of copying a struct's memory directly to a file?
- [ ] It's shorter
- [x] It fixes the byte order and layout explicitly, so the file reads the same on every machine and compiler version
- [ ] Struct memory can't be accessed in Rust
- [ ] Little-endian is always faster
> Raw struct bytes include padding and depend on the platform's endianness and the struct's layout.
:::

:::quiz multi
Which elements make a binary file format robust?
- [x] A magic number identifying the format
- [x] A version field
- [x] Length prefixes before variable-sized data
- [ ] Native-endian integers for speed
> Native endianness makes files non-portable between architectures.
:::

:::exercise A self-describing header
Write `fn write_header(w: &mut impl Write, version: u16, count: u64) -> io::Result<()>` writing the 4 magic bytes `b"RMDS"`, then `version` and `count` in **big-endian**; and `fn read_header(r: &mut impl Read) -> io::Result<(u16, u64)>` that reads them back and returns an error of kind `InvalidData` if the magic doesn't match.
```rust starter
use std::io::{self, Read, Write};

fn write_header(w: &mut impl Write, version: u16, count: u64) -> io::Result<()> {
    w.write_all(b"RMDS")?;
    w.write_all(&version.to_le_bytes())?;
    w.write_all(&count.to_le_bytes())
}

fn read_header(r: &mut impl Read) -> io::Result<(u16, u64)> {
    let mut buf = [0u8; 14];
    r.read_exact(&mut buf)?;
    Ok((u16::from_le_bytes([buf[4], buf[5]]), u64::from_le_bytes(buf[6..14].try_into().unwrap())))
}
```
```rust solution
use std::io::{self, Read, Write};

fn write_header(w: &mut impl Write, version: u16, count: u64) -> io::Result<()> {
    w.write_all(b"RMDS")?;
    w.write_all(&version.to_be_bytes())?;
    w.write_all(&count.to_be_bytes())
}

fn read_header(r: &mut impl Read) -> io::Result<(u16, u64)> {
    let mut buf = [0u8; 14];
    r.read_exact(&mut buf)?;
    if &buf[..4] != b"RMDS" {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "not an RMDS file"));
    }
    let version = u16::from_be_bytes([buf[4], buf[5]]);
    let count = u64::from_be_bytes(buf[6..14].try_into().unwrap());
    Ok((version, count))
}
```
```rust tests
fn main() {
    let mut v = Vec::new();
    write_header(&mut v, 3, 258).unwrap();
    check_eq!(v, b"RMDS\x00\x03\x00\x00\x00\x00\x00\x00\x01\x02".to_vec());
    check_eq!(read_header(&mut &v[..]).unwrap(), (3, 258));
    let mut bad = v.clone();
    bad[0] = b'X';
    check_eq!(read_header(&mut &bad[..]).unwrap_err().kind(), io::ErrorKind::InvalidData);
    check_eq!(read_header(&mut &v[..5]).unwrap_err().kind(), io::ErrorKind::UnexpectedEof);
    cm::done();
}
```
- **L3–L7** Magic, then big-endian fields: the most significant byte first, so 258 = 0x0102 ends with bytes `01 02`. The starter used little-endian.
- **L9–L11** `read_exact` fails with `UnexpectedEof` on truncated input, which the last test checks.
- **L12–L14** Validate the magic before trusting anything else; `InvalidData` is the conventional kind for malformed content.
- **L15–L17** Decode with the same byte order used for encoding. `try_into` converts the 8-byte slice into `[u8; 8]`; it can't fail here because the slice length is fixed.
:::

## 26.4 The environment, arguments and processes

```rust
use std::process::{Command, Stdio};
use std::io::Write;

fn main() {
    let args: Vec<String> = std::env::args().collect();          // args[0] is the program path
    println!("{} argument(s) after the program name", args.len() - 1);
    let threads = std::env::var("OMP_NUM_THREADS").ok().and_then(|v| v.parse::<usize>().ok()).unwrap_or(1);
    println!("using {threads} thread(s)");

    match Command::new("sh").arg("-c").arg("echo hello from a child; exit 3").output() {
        Ok(out) => println!("status {:?}, stdout {:?}", out.status.code(), String::from_utf8_lossy(&out.stdout)),
        Err(e) => println!("could not run sh: {e}"),
    }

    if let Ok(mut child) = Command::new("sort").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn() {
        child.stdin.take().unwrap().write_all(b"pear\napple\nfig\n").unwrap();   // dropping stdin closes the pipe
        let out = child.wait_with_output().unwrap();
        print!("sorted by a child process:\n{}", String::from_utf8_lossy(&out.stdout));
    }
}
```

- `std::env::args()` yields `String`s (panicking on non-UTF-8); `args_os()` yields `OsString`s. For real tools, use the **clap** crate: declarative parsing, help text, subcommands and validation.
- `std::env::var` returns `Err` for unset variables — a perfect fit for "configure via environment, fall back to a default".
- `Command` builds a child process: `.arg`, `.args`, `.env`, `.current_dir`, then `.status()` (wait, inherit stdio), `.output()` (wait, capture stdout and stderr), or `.spawn()` (run concurrently, with optional pipes). Arguments are passed directly to the program, **not** through a shell — so there is no shell injection unless you call `sh -c` yourself.
- `std::process::exit(code)` ends the program immediately **without running destructors**; prefer returning from `main` (`fn main() -> ExitCode` or `-> Result<(), E>`).

:::quiz single
Why is `Command::new("grep").arg(user_input)` safe from shell injection?
- [ ] Rust escapes special characters
- [x] The argument is passed directly to the program, with no shell interpreting it
- [ ] `grep` validates its arguments
- [ ] It isn't safe
> Injection happens only if you build a string and run it with `sh -c`.
:::

:::quiz multi
Which statements are true?
- [x] `output()` waits for the child and captures its stdout and stderr
- [x] Dropping a child's piped stdin closes it, signalling end of input
- [x] `std::process::exit` skips destructors such as `BufWriter`'s flush
- [ ] `std::env::var` returns an empty string for unset variables
> It returns `Err(VarError::NotPresent)`.
:::

:::exercise Quoting for the shell
`Command` passes arguments directly, but sometimes you must build a command line for `sh -c` (for example to write a job script). Write `fn sh_quote(arg: &str) -> String` that returns `arg` unchanged if it is non-empty and consists only of ASCII letters, digits and `_ - . / = : ,`; otherwise it wraps it in single quotes, writing every embedded `'` as `'\''` (close the quote, an escaped quote, reopen). Then `fn command_line(args: &[&str]) -> String` joins quoted arguments with spaces.
```rust starter
fn sh_quote(arg: &str) -> String {
    if arg.chars().all(|c| c.is_ascii_alphanumeric()) { arg.to_string() } else { format!("'{arg}'") }
}

fn command_line(args: &[&str]) -> String {
    args.iter().map(|a| sh_quote(a)).collect::<Vec<_>>().join(" ")
}
```
```rust solution
fn sh_quote(arg: &str) -> String {
    let safe = |c: char| c.is_ascii_alphanumeric() || "_-./=:,".contains(c);
    if !arg.is_empty() && arg.chars().all(safe) {
        return arg.to_string();
    }
    format!("'{}'", arg.replace('\'', r"'\''"))
}

fn command_line(args: &[&str]) -> String {
    args.iter().map(|a| sh_quote(a)).collect::<Vec<_>>().join(" ")
}
```
```rust tests
fn main() {
    check_eq!(sh_quote("mpirun"), "mpirun");
    check_eq!(sh_quote("--np=64"), "--np=64");
    check_eq!(sh_quote("my file.txt"), "'my file.txt'");
    check_eq!(sh_quote(""), "''");
    check_eq!(sh_quote("it's"), r"'it'\''s'");
    check_eq!(sh_quote("$(rm -rf ~)"), "'$(rm -rf ~)'");
    check_eq!(command_line(&["vasp", "-i", "IN CAR"]), "vasp -i 'IN CAR'");
    cm::done();
}
```
- **L2** The characters that are never special to a POSIX shell. Everything else — spaces, `$`, backquotes, `*`, `;`, quotes — needs quoting.
- **L3–L5** Leave safe words readable. An empty argument must still produce `''`, or it would vanish from the command line.
- **L6** Inside single quotes the shell interprets nothing, except that a `'` ends the quoted section; so each embedded quote becomes `'\''`. The starter didn't handle quotes (an argument containing `'` could break out of the quoting and inject commands) and quoted `--np=64` needlessly.
- **L9–L11** Quote each argument and join. Whenever possible, avoid the shell altogether and pass arguments to `Command` directly.
:::

## 26.5 Networking

`std::net` provides blocking TCP and UDP. A server binds a `TcpListener`, accepts `TcpStream`s and typically hands each to a thread (or an async task, Module 21). A `TcpStream` implements `Read` and `Write`, so everything from this module — buffering, line reading, binary records — applies unchanged to sockets.

```rust norun
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::thread;

fn handle(stream: TcpStream) -> std::io::Result<()> {
    let peer = stream.peer_addr()?;
    let mut writer = stream.try_clone()?;                         // one handle to read, one to write
    for line in BufReader::new(stream).lines() {
        let line = line?;
        let reply = match line.split_once(' ') {
            Some(("ADD", rest)) => rest.split_whitespace().filter_map(|x| x.parse::<f64>().ok()).sum::<f64>().to_string(),
            Some(("ECHO", rest)) => rest.to_string(),
            _ if line == "QUIT" => break,
            _ => "ERR unknown command".to_string(),
        };
        writeln!(writer, "{reply}")?;
    }
    println!("{peer} disconnected");
    Ok(())
}

fn main() -> std::io::Result<()> {
    let listener = TcpListener::bind("127.0.0.1:7878")?;
    println!("listening on {}", listener.local_addr()?);
    for stream in listener.incoming() {
        let stream = stream?;
        thread::spawn(move || {
            if let Err(e) = handle(stream) { eprintln!("client error: {e}"); }
        });
    }
    Ok(())
}
```

```bash
$ nc 127.0.0.1 7878
ADD 1.5 2 3
6.5
ECHO hi there
hi there
QUIT
```

For production services, use an async runtime (**tokio**) with frameworks such as **axum** for HTTP, **reqwest** as an HTTP client, and **serde** for JSON. Always set timeouts (`set_read_timeout`) on blocking sockets, bound the size of anything you read from the network, and treat all received data as untrusted.

:::quiz single
Why does the server call `stream.try_clone()`?
- [ ] To copy the received data
- [x] To get a second handle to the same socket, so one can be consumed by `BufReader` while the other writes replies
- [ ] To open a second connection
- [ ] It's required by `TcpListener`
> Both handles refer to the same underlying connection.
:::

:::quiz multi
Which practices matter for network code?
- [x] Setting read timeouts on blocking sockets
- [x] Limiting how much data you accept from a peer
- [x] Treating received data as untrusted input
- [ ] Assuming each `read` returns exactly one message
> TCP is a byte stream: message boundaries must be defined by your protocol (lines, length prefixes).
:::

:::exercise Framing messages on a byte stream
TCP delivers a stream of bytes, not messages: one `read` may return half a message or three and a half. Write a decoder for length-prefixed frames — a 2-byte big-endian length, then that many payload bytes. `struct Decoder { buf: Vec<u8> }` has `fn feed(&mut self, bytes: &[u8]) -> Vec<Vec<u8>>`, which appends the new bytes and returns every **complete** frame now available, keeping any partial frame for the next call.
```rust starter
struct Decoder { buf: Vec<u8> }

impl Decoder {
    fn feed(&mut self, bytes: &[u8]) -> Vec<Vec<u8>> {
        let len = u16::from_be_bytes([bytes[0], bytes[1]]) as usize;
        vec![bytes[2..2 + len].to_vec()]
    }
}
```
```rust solution
struct Decoder { buf: Vec<u8> }

impl Decoder {
    fn feed(&mut self, bytes: &[u8]) -> Vec<Vec<u8>> {
        self.buf.extend_from_slice(bytes);
        let mut frames = Vec::new();
        let mut start = 0;
        while self.buf.len() - start >= 2 {
            let len = u16::from_be_bytes([self.buf[start], self.buf[start + 1]]) as usize;
            if self.buf.len() - start - 2 < len {
                break;
            }
            frames.push(self.buf[start + 2..start + 2 + len].to_vec());
            start += 2 + len;
        }
        self.buf.drain(..start);
        frames
    }
}
```
```rust tests
fn main() {
    let mut d = Decoder { buf: Vec::new() };
    check_eq!(d.feed(&[0, 3, b'a', b'b']), Vec::<Vec<u8>>::new());
    check_eq!(d.feed(&[b'c', 0, 2, b'h', b'i', 0]), vec![b"abc".to_vec(), b"hi".to_vec()]);
    check_eq!(d.feed(&[0]), vec![Vec::<u8>::new()]);
    check_eq!(d.feed(&[0]), Vec::<Vec<u8>>::new());
    check_eq!(d.feed(&[1, b'z']), vec![b"z".to_vec()]);
    check_eq!(d.buf.len(), 0);
    cm::done();
}
```
- **L5** Everything received goes into one buffer; messages can straddle any number of reads.
- **L6–L8** Scan from `start` while at least a length header is available.
- **L9–L12** Decode the length; if the payload hasn't fully arrived yet, stop and wait for more bytes.
- **L13–L14** Emit a complete frame and move past it. A zero-length frame is valid.
- **L16** Remove the consumed bytes in one `drain`, keeping only the partial frame at the end. The starter assumed each read held exactly one whole frame — true in local testing and false on a real network. It also had no buffer, so it would panic on short reads.
:::

## 26.6 Looking at bytes: a hex dump

When a file doesn't contain what you think, look at the bytes. Every system has a tool for that, and it's a good small program to write. Notice that `dump` works on any `Read`: a file, a socket, or a slice in a test.

```rust
use std::io::{self, Read, Write};

fn dump(mut input: impl Read, out: &mut impl Write) -> io::Result<()> {
    let mut line = [0u8; 16];
    let mut offset = 0;
    loop {
        let n = input.read(&mut line)?;                 // may return fewer bytes than asked
        if n == 0 { return Ok(()); }                    // end of input
        write!(out, "{offset:08x} ")?;
        for b in &line[..n] { write!(out, " {b:02x}")?; }
        for _ in n..16 { write!(out, "   ")?; }
        let text: String = line[..n].iter().map(|&b| if b.is_ascii_graphic() || b == b' ' { b as char } else { '.' }).collect();
        writeln!(out, "  |{text}|")?;
        offset += n;
    }
}

fn main() -> io::Result<()> {
    let mut data = b"RIFF".to_vec();
    data.extend(36u32.to_le_bytes());
    data.extend(b"WAVEfmt ");
    data.extend(44100u32.to_le_bytes());
    dump(&data[..], &mut io::stdout().lock())
}
```

Find 36 (`24 00 00 00`) in the output. The smallest byte comes first, so this format is **little-endian**. A binary format is a table of such decisions: which bytes, in which order, with which length. Write that table down before you write the code.

| Habit | Reason |
|---|---|
| Start with a **magic number** | the wrong kind of file is recognised at once |
| Then a **version** | you'll change the format one day |
| Lengths **before** the data | a reader can skip what it doesn't know |
| One byte order, stated | `to_le_bytes`, `from_le_bytes` |
| A checksum | damage is noticed (Module 32) |

:::warn Never trust a length from a file
`vec![0; len]` with a `len` that you've just read can ask for 4 GB. Compare it with a limit, or with what's really left, first.
:::

:::quiz single
`input.read(&mut buf)` with a 16-byte buffer returns `Ok(5)`. What follows?
- [ ] The file has ended
- [ ] An error happened, and 11 bytes are lost
- [x] Five bytes are valid. There may be more: call it again until it returns 0
- [ ] The remaining 11 bytes are zero
> Short reads are normal, above all on sockets and pipes. `read_exact` repeats for you.
:::

:::exercise Read tagged records
A file is a sequence of records: a tag (1 byte), a length (`u16`, little-endian) and that many bytes of data. Write `fn records(b: &[u8]) -> Result<Vec<(u8, &[u8])>, String>`. If the data ends in the middle of a record, return `Err("truncated at byte N")`, where N is the position where the broken record starts.
```rust starter
fn records(b: &[u8]) -> Result<Vec<(u8, &[u8])>, String> {
    let mut out = Vec::new();
    let mut at = 0;
    while at + 3 <= b.len() {
        let len = b[at + 1] as usize;
        let end = (at + 3 + len).min(b.len());
        out.push((b[at], &b[at + 3..end]));
        at = end;
    }
    Ok(out)
}
```
```rust solution
fn records(b: &[u8]) -> Result<Vec<(u8, &[u8])>, String> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < b.len() {
        let bad = || format!("truncated at byte {at}");
        let head = b.get(at..at + 3).ok_or_else(bad)?;
        let len = u16::from_le_bytes([head[1], head[2]]) as usize;
        let data = b.get(at + 3..at + 3 + len).ok_or_else(bad)?;
        out.push((head[0], data));
        at += 3 + len;
    }
    Ok(out)
}
```
```rust tests
fn main() {
    let ok = [1, 2, 0, b'h', b'i', 7, 0, 0];
    check_eq!(records(&ok), Ok(vec![(1u8, &b"hi"[..]), (7, &b""[..])]));
    let mut big = vec![9, 0x2c, 0x01];
    big.extend([5u8; 300]);
    check_eq!(records(&big).map(|v| v[0].1.len()), Ok(300));
    check_eq!(records(&[1, 0, 0, 2, 5, 0, 1]), Err("truncated at byte 3".to_string()));
    check_eq!(records(&[1, 0]), Err("truncated at byte 0".to_string()));
    check_eq!(records(&[]), Ok(vec![]));
    cm::done();
}
```
- **L4** Continue while anything is left, even a single stray byte.
- **L6, L8** `get` with a range checks the end for us. No arithmetic on trust, no panic.
- **L7** Both bytes of the length. The starter read only the first, so 300 became 44.
:::

## This module on one page

- `Read` and `Write` are the common language of files, sockets and memory.
- Wrap files in `BufReader` and `BufWriter`.
- Write to a temporary file, then rename it: readers see the old or the new version, never half of one.
- `Command::new("prog").args([...])` needs no shell, so there's nothing to quote.
- Results go to standard output, messages to standard error.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| Ignoring errors of a `BufWriter` when it's dropped | call `flush()?` at the end |
| Paths as `String` | `&Path`, `PathBuf`, `join` |
| `read` treated as "fill the buffer" | `read_exact`, or a loop |

## Module project: a checkpointed snapshot store

**Goal.** Long simulations must save checkpoints so they can restart after a crash. Build a small binary format for snapshots of a particle simulation — a header with magic, version and particle count, then per-frame records (step number, time, positions and velocities as little-endian `f64`s) each followed by a checksum — with an append-only writer, a reader that **detects truncation and corruption** (stopping at the last good frame, which is exactly what you want after a crash mid-write), a "resume from last good frame" function, and a CSV exporter for plotting. Exercise it by simulating particles in a harmonic potential, then deliberately truncating and corrupting the file.

:::answer Full solution with line-by-line explanation
```rust
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::Path;

const MAGIC: &[u8; 4] = b"SNAP";
const VERSION: u16 = 1;

#[derive(Debug, Clone, PartialEq)]
struct Frame { step: u64, time: f64, pos: Vec<f64>, vel: Vec<f64> }

fn checksum(bytes: &[u8]) -> u32 {
    let mut h: u32 = 0x811C9DC5;
    for &b in bytes {
        h ^= b as u32;
        h = h.wrapping_mul(0x01000193);
    }
    h
}

fn encode(f: &Frame) -> Vec<u8> {
    let mut b = Vec::with_capacity(16 + 16 * f.pos.len());
    b.extend_from_slice(&f.step.to_le_bytes());
    b.extend_from_slice(&f.time.to_le_bytes());
    for x in f.pos.iter().chain(&f.vel) {
        b.extend_from_slice(&x.to_le_bytes());
    }
    b
}

fn create(path: &Path, n: u32) -> io::Result<()> {
    let mut w = BufWriter::new(File::create(path)?);
    w.write_all(MAGIC)?;
    w.write_all(&VERSION.to_le_bytes())?;
    w.write_all(&n.to_le_bytes())?;
    w.flush()
}

fn append(path: &Path, frame: &Frame) -> io::Result<()> {
    let mut w = BufWriter::new(OpenOptions::new().append(true).open(path)?);
    let body = encode(frame);
    w.write_all(&body)?;
    w.write_all(&checksum(&body).to_le_bytes())?;
    w.flush()
}

struct Loaded { n: usize, frames: Vec<Frame>, good_bytes: u64, problem: Option<String> }

fn load(path: &Path) -> io::Result<Loaded> {
    let file_len = fs::metadata(path)?.len();
    let mut r = BufReader::new(File::open(path)?);
    let mut head = [0u8; 10];
    r.read_exact(&mut head)?;
    if &head[..4] != MAGIC { return Err(io::Error::new(io::ErrorKind::InvalidData, "not a snapshot file")); }
    let version = u16::from_le_bytes([head[4], head[5]]);
    if version != VERSION { return Err(io::Error::new(io::ErrorKind::InvalidData, format!("unsupported version {version}"))); }
    let n = u32::from_le_bytes(head[6..10].try_into().unwrap()) as usize;

    let body_len = 16 + 16 * n;
    let record = (body_len + 4) as u64;
    let mut frames: Vec<Frame> = Vec::new();
    let mut good_bytes = 10u64;
    let mut buf = vec![0u8; body_len + 4];
    let problem = loop {
        let remaining = file_len - good_bytes;
        if remaining == 0 { break None; }
        if remaining < record {
            break Some(format!("truncated frame after step {}", frames.last().map_or(0, |f| f.step)));
        }
        r.read_exact(&mut buf)?;
        let (body, sum) = buf.split_at(body_len);
        if checksum(body) != u32::from_le_bytes(sum.try_into().unwrap()) {
            break Some(format!("checksum mismatch in frame {}", frames.len()));
        }
        let f64_at = |i: usize| f64::from_le_bytes(body[i..i + 8].try_into().unwrap());
        frames.push(Frame {
            step: u64::from_le_bytes(body[..8].try_into().unwrap()),
            time: f64_at(8),
            pos: (0..n).map(|k| f64_at(16 + 8 * k)).collect(),
            vel: (0..n).map(|k| f64_at(16 + 8 * (n + k))).collect(),
        });
        good_bytes += record;
    };
    Ok(Loaded { n, frames, good_bytes, problem })
}

fn repair(path: &Path) -> io::Result<Option<Frame>> {
    let loaded = load(path)?;
    if loaded.problem.is_some() {
        OpenOptions::new().write(true).open(path)?.set_len(loaded.good_bytes)?;
    }
    Ok(loaded.frames.last().cloned())
}

fn export_csv(path: &Path, csv: &Path) -> io::Result<usize> {
    let loaded = load(path)?;
    let mut w = BufWriter::new(File::create(csv)?);
    write!(w, "step,time")?;
    for k in 0..loaded.n { write!(w, ",x{k}")?; }
    writeln!(w, ",energy")?;
    for f in &loaded.frames {
        write!(w, "{},{:.3}", f.step, f.time)?;
        for x in &f.pos { write!(w, ",{x:.6}")?; }
        writeln!(w, ",{:.8}", energy(f))?;
    }
    w.flush()?;
    Ok(loaded.frames.len())
}

fn energy(f: &Frame) -> f64 {
    f.pos.iter().zip(&f.vel).map(|(x, v)| 0.5 * v * v + 0.5 * x * x).sum()
}

fn simulate(path: &Path, start: Frame, steps: u64, save_every: u64) -> io::Result<Frame> {
    let dt = 0.01;
    let mut f = start;
    for _ in 0..steps {
        for (x, v) in f.pos.iter_mut().zip(f.vel.iter_mut()) {
            *v -= 0.5 * dt * *x;
            *x += dt * *v;
            *v -= 0.5 * dt * *x;
        }
        f.step += 1;
        f.time = f.step as f64 * dt;
        if f.step % save_every == 0 { append(path, &f)?; }
    }
    Ok(f)
}

fn main() -> io::Result<()> {
    let dir = std::env::temp_dir().join(format!("snapshots-{}", std::process::id()));
    fs::create_dir_all(&dir)?;
    let file = dir.join("run.snap");
    let n = 3;
    create(&file, n as u32)?;
    let start = Frame { step: 0, time: 0.0, pos: vec![1.0, 0.0, -0.5], vel: vec![0.0, 1.0, 0.25] };
    append(&file, &start)?;
    let end = simulate(&file, start.clone(), 400, 100)?;

    let loaded = load(&file)?;
    println!("{} frames, file {} bytes, problem: {:?}", loaded.frames.len(), fs::metadata(&file)?.len(), loaded.problem);
    println!("energy at start {:.8}, at end {:.8}", energy(&start), energy(&end));

    let full = fs::metadata(&file)?.len();
    OpenOptions::new().write(true).open(&file)?.set_len(full - 20)?;
    let loaded = load(&file)?;
    println!("after a simulated crash: {} frames, problem: {:?}", loaded.frames.len(), loaded.problem);
    let last = repair(&file)?.expect("at least one frame");
    println!("repaired to {} bytes, resuming from step {}", fs::metadata(&file)?.len(), last.step);
    let resumed = simulate(&file, last, 100, 100)?;
    println!("resumed run reached step {}, energy {:.8}", resumed.step, energy(&resumed));

    let mut bytes = fs::read(&file)?;
    let flip = 10 + 2 * (16 + 16 * n + 4) + 20;
    bytes[flip] ^= 0x40;
    fs::write(&file, &bytes)?;
    let loaded = load(&file)?;
    println!("after a flipped bit: {} good frames, problem: {:?}", loaded.frames.len(), loaded.problem);

    fs::write(dir.join("bad.snap"), b"JUNKJUNKJUNK")?;
    println!("foreign file: {}", load(&dir.join("bad.snap")).err().unwrap());

    bytes[flip] ^= 0x40;
    fs::write(&file, &bytes)?;
    let csv = dir.join("run.csv");
    println!("exported {} rows to CSV:", export_csv(&file, &csv)?);
    print!("{}", fs::read_to_string(&csv)?);
    fs::remove_dir_all(&dir)?;
    Ok(())
}
```
- **L5–L9** The format identity and the in-memory frame: step, time and per-particle position and velocity.
- **L11–L18** FNV-1a, a simple, fast checksum good at detecting accidental corruption (not tampering; use a cryptographic hash for that).
- **L20–L28** Encode a frame body as fixed-size little-endian fields: its length depends only on the particle count, which lets the reader compute frame boundaries.
- **L30–L36** The 10-byte header: magic, version, particle count.
- **L38–L44** Append-only writes: an existing frame is never rewritten, so a crash can damage at most the frame being written. The checksum follows each body.
- **L46** The loader's result includes how many bytes were verified good, and what went wrong, if anything.
- **L48–L56** Take the file length first, then validate magic and version before reading any frames.
- **L58–L62** Every record has the same size (body plus checksum), fixed by the particle count, so the reader always knows where the next frame starts; one buffer is reused for all of them.
- **L63–L68** Before reading, compare what's left of the file with one record: nothing left is a clean end; a partial record means the writer died mid-frame (truncation).
- **L69–L73** Read a whole record; a checksum mismatch stops loading at the last good frame — never trust data after corruption.
- **L74–L81** Decode the fields at their fixed offsets and count the verified bytes.
- **L86–L92** Repair by truncating the file back to its last good frame, then return that frame for resuming.
- **L94–L107** CSV export for plotting tools, with a total-energy column.
- **L109–L111** The harmonic-oscillator energy, ½v² + ½x² per particle.
- **L113–L127** Velocity-Verlet integration with a checkpoint every `save_every` steps; energy is conserved to high accuracy, a good sanity check that the stored data is right.
- **L129–L169** The full story: a run, a simulated crash mid-write (cutting 20 bytes off the end), repair and resume, a flipped bit detected by the checksum, a foreign file rejected by the magic check, and the CSV export.

Output:

```text
5 frames, file 350 bytes, problem: None
energy at start 1.15625000, at end 1.15624711
after a simulated crash: 4 frames, problem: Some("truncated frame after step 300")
repaired to 282 bytes, resuming from step 300
resumed run reached step 400, energy 1.15624711
after a flipped bit: 2 good frames, problem: Some("checksum mismatch in frame 2")
foreign file: not a snapshot file
exported 5 rows to CSV:
step,time,x0,x1,x2,energy
0,0.000,1.000000,0.000000,-0.500000,1.15625000
100,1.000,0.540299,0.841484,-0.059778,1.15624692
200,2.000,-0.416154,0.909305,0.435404,1.15624924
300,3.000,-0.989994,0.141109,0.530274,1.15625039
400,4.000,-0.653631,-0.756823,0.137610,1.15624711
```
:::

## Five books, one chapter

:::merge
all: A few traits carry all I/O, and buffering makes it fast.
trpl | builds a small search tool, with arguments, environment variables and proper error output.
progrust | is the most complete: readers, writers, seeking, directories, and a first look at the network.
inaction | goes to the bytes: a hex dump, file modes, and a format of its own (section 26.6 here).
differ: *The Rust Book* improves one program in small steps and tests it. *Rust in Action* starts from the format on disk. Do the first for design, the second for understanding.
:::

**Further reading on this topic**

:::books
cmdline | the whole book | Fourteen Unix tools, each rebuilt with tests
rbe | Std misc | Files, paths, child processes, sockets
:::
