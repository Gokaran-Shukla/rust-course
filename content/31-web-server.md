---
title: "A Web Server from Scratch"
part: Part VI · The Complete Picture
focus: ★ Project
time: 14 h
summary: What travels over the wire when a browser asks for a page, and how to answer it with nothing but the standard library. HTTP requests and responses as text; parsing without trust; routing with match; one thread, many threads, and a pool; timeouts, limits and shutting down without losing work. The project is a small notes service with an interface of its own, tested by its own client.
tag: Speak HTTP with your bare hands, and learn what every web framework does for you.
first: 1,2,3
---

Many Rust courses end with a web server, and for good reason: it needs parsing, errors, ownership, threads and tests, all at once. We use only the standard library. In your own projects you'll use a framework such as axum, and after this module you'll know what it takes off your hands.

:::start
plain: A web server is a counter in an office. Someone comes with a form, you read it, do what it asks, and hand back an answer. With one clerk, everybody queues behind the slowest customer, so you open several counters. And at closing time you finish serving whoever is already inside.
can: read and write an HTTP message by hand
can: route requests with a `match`
can: serve many clients with a thread pool and stop cleanly
words: HTTP, request, response, status code, HTTP header, TCP, socket, port, thread pool, graceful shutdown
:::

## 31.1 HTTP is text

A client opens a TCP connection and sends lines, each ended by `\r\n`. An empty line ends the headers, and the body may follow:

```text
POST /notes HTTP/1.1          <- method, path, version
Host: example.org             <- headers: name, colon, value
Content-Length: 8             <- how many bytes of body follow
                              <- empty line
buy milk
```

The answer looks much the same: `HTTP/1.1 201 Created`, headers, an empty line, a body.

| Status | Meaning | Example |
|---|---|---|
| 2xx | it worked | 200 OK, 201 Created, 204 No Content |
| 3xx | look elsewhere | 301 Moved Permanently |
| 4xx | *you* made a mistake | 400 Bad Request, 404 Not Found, 405 Method Not Allowed |
| 5xx | *I* made a mistake | 500 Internal Server Error, 503 Service Unavailable |

**TCP is a stream, not a series of messages.** One `write` by the sender may arrive in three pieces, or two may arrive together. That's why `Content-Length` exists: without it, the receiver couldn't know where the body ends.

:::quiz single
A server reads once from the socket into a 1024-byte buffer and treats the result as the whole request. What's wrong?
- [ ] Nothing, if requests are short
- [ ] 1024 isn't a multiple of 1000
- [x] One `read` may return only a part of the request. It must read up to the empty line, and then as many bytes as `Content-Length` says
- [ ] It should use UDP
> It works on your own machine nearly every time, and fails on slow connections. That's the worst kind of bug.
:::

## 31.2 Parsing without trust

Everything in a request comes from a stranger. So the parser takes any `impl Read` (easy to test, no network needed), returns a `Result`, and sets **limits** before it allocates.

```rust
use std::io::{self, BufRead, BufReader, Read};

struct Head { method: String, path: String, length: usize }

fn read_head(input: impl Read) -> io::Result<Head> {
    let bad = |why: &str| io::Error::new(io::ErrorKind::InvalidData, why);
    let mut r = BufReader::new(input.take(8192));                  // never more than 8 KB of headers
    let mut line = String::new();
    r.read_line(&mut line)?;
    let mut parts = line.split_whitespace();
    let (Some(m), Some(p), Some("HTTP/1.1"), None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
        return Err(bad("bad request line"));
    };
    let mut head = Head { method: m.into(), path: p.into(), length: 0 };
    loop {
        line.clear();
        if r.read_line(&mut line)? == 0 { return Err(bad("headers ended early")); }
        let Some((name, value)) = line.trim_end().split_once(':') else { return Ok(head) };
        if name.eq_ignore_ascii_case("content-length") {
            head.length = value.trim().parse().map_err(|_| bad("bad content-length"))?;
        }
    }
}

fn main() {
    for raw in [&b"POST /a HTTP/1.1\r\nCONTENT-length: 5\r\n\r\nhello"[..], b"GET / HTTP/1.1\r\nHost: x", b"\x16\x03\x01"] {
        match read_head(raw) {
            Ok(h) => println!("{} {} with {} bytes", h.method, h.path, h.length),
            Err(e) => println!("rejected: {e}"),
        }
    }
}
```

- Header names ignore case, so compare them with `eq_ignore_ascii_case`.
- `take(8192)` stops a client that sends an endless header.
- The third input is what a browser sends when it tries HTTPS on a plain HTTP port. It isn't text, and it becomes a clean error.

:::exercise Decode a path
In a URL, a space is written `%20`, and other bytes likewise as `%` plus two hex digits. Write `fn decode(s: &str) -> Option<String>`. Return `None` for a broken escape, or if the result isn't valid UTF-8.
```rust starter
fn decode(s: &str) -> Option<String> {
    Some(s.replace("%20", " "))
}
```
```rust solution
fn decode(s: &str) -> Option<String> {
    let mut out = Vec::with_capacity(s.len());
    let mut bytes = s.bytes();
    while let Some(b) = bytes.next() {
        if b != b'%' {
            out.push(b);
            continue;
        }
        let high = (bytes.next()? as char).to_digit(16)?;
        let low = (bytes.next()? as char).to_digit(16)?;
        out.push((high * 16 + low) as u8);
    }
    String::from_utf8(out).ok()
}
```
```rust tests
fn main() {
    check_eq!(decode("/a%20b"), Some("/a b".to_string()));
    check_eq!(decode("/caf%C3%A9"), Some("/café".to_string()));
    check_eq!(decode("%2e%2E/x"), Some("../x".to_string()));
    check_eq!(decode("%4"), None);
    check_eq!(decode("%zz"), None);
    check_eq!(decode("%FF"), None);
    check_eq!(decode("%+1"), None);
    cm::done();
}
```
- **L2** Collect bytes, not characters: `é` is made of two escapes.
- **L9–L10** `?` leaves the function when the text ends too early or a digit isn't hexadecimal. (`u8::from_str_radix("+1", 16)` would have accepted the sign.)
- **L13** Only now does it become text, and only if it's valid. Notice the third test: a decoded path can contain `..`, so check a path for that *after* decoding, before you open any file.
:::

## 31.3 Routing is a match

A router maps a method and a path to a function. Split the path at the slashes and use a slice pattern:

```rust
fn route(method: &str, path: &str) -> (u16, String) {
    let parts: Vec<&str> = path.trim_matches('/').split('/').collect();
    match (method, parts.as_slice()) {
        ("GET", [""]) => (200, "home".into()),
        ("GET", ["users", id]) => match id.parse::<u32>() {
            Ok(n) => (200, format!("user {n}")),
            Err(_) => (400, "the id must be a number".into()),
        },
        ("GET", ["files", rest @ ..]) => (200, format!("file {}", rest.join("/"))),
        (_, ["" | "users" | "files", ..]) => (405, "wrong method".into()),
        _ => (404, "nothing here".into()),
    }
}

fn main() {
    for (m, p) in [("GET", "/"), ("GET", "/users/7"), ("GET", "/users/me"), ("GET", "/files/a/b.txt"), ("PUT", "/users/7"), ("GET", "/x")] {
        println!("{m} {p}: {:?}", route(m, p));
    }
}
```

`route` doesn't know about sockets. It's a plain function from a request to a response, and you can test hundreds of cases in a millisecond. Keep that separation: **bytes at the edge, values in the middle**.

:::quiz single
A client sends `DELETE /users/7`, and the server only supports `GET` there. Which status fits?
- [ ] 404
- [x] 405
- [ ] 500
- [ ] 200 with an error text
> The path exists, the method doesn't. A 200 with an error inside would fool every tool that looks at the status.
:::

## 31.4 From one thread to a pool

**One thread.** `for stream in listener.incoming() { handle(stream); }` is correct, but one slow client blocks everybody.

**One thread per connection.** Simple and good for a few hundred clients. But a stranger who opens 100 000 connections can exhaust your memory.

**A pool.** A fixed number of workers take connections from a queue. The load has a limit, and nothing is created per request.

**Async.** Thousands of mostly idle connections on a few threads (Module 21).

:::flow A pool: one listener, one queue, several workers
[listener] -> [channel] -> [worker 1]
[channel] -> [worker 2]
[channel] -> [worker 3]
:::

The receiving end of a channel can't be cloned, so the workers share it in an `Arc<Mutex<Receiver<_>>>`. One detail decides whether the pool is parallel at all:

```rust
use std::sync::{Arc, Mutex, mpsc};
use std::{thread, time::{Duration, Instant}};

fn run(hold_lock: bool) -> u128 {
    let (tx, rx) = mpsc::channel::<u32>();
    let rx = Arc::new(Mutex::new(rx));
    let pool: Vec<_> = (0..4).map(|_| {
        let rx = rx.clone();
        thread::spawn(move || {
            let work = || thread::sleep(Duration::from_millis(30));
            if hold_lock {
                while let Ok(_job) = rx.lock().unwrap().recv() { work(); }      // the guard lives through the body!
            } else {
                loop {
                    let job = rx.lock().unwrap().recv();                        // the guard ends with this statement
                    if job.is_err() { break }
                    work();
                }
            }
        })
    }).collect();
    let start = Instant::now();
    for i in 0..8 { tx.send(i).unwrap(); }
    drop(tx);
    for h in pool { h.join().unwrap(); }
    start.elapsed().as_millis() / 30
}

fn main() {
    println!("guard kept during the work: {} steps", run(true));
    println!("guard dropped first:        {} steps", run(false));
}
```

Eight jobs, four workers: two steps with the right version, eight with the wrong one. In `while let`, the temporary guard lives until the end of the loop body, so only one worker works at a time.

:::exercise A small pool
Finish `Pool`. `execute` queues a job. `finish(self)` must wait until all queued jobs are done and return how many ran. A job that panics must not take its worker down with it: catch it with `catch_unwind(AssertUnwindSafe(job))` and count it as well.
```rust starter
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Arc, Mutex, mpsc};
use std::thread::{self, JoinHandle};

type Job = Box<dyn FnOnce() + Send>;
struct Pool { tx: mpsc::Sender<Job>, workers: Vec<JoinHandle<u32>> }

impl Pool {
    fn new(n: usize) -> Pool {
        let (tx, rx) = mpsc::channel::<Job>();
        let rx = Arc::new(Mutex::new(rx));
        let workers = (0..n).map(|_| {
            let rx = Arc::clone(&rx);
            thread::spawn(move || {
                let job = rx.lock().unwrap().recv();
                match job { Ok(job) => { let _ = catch_unwind(AssertUnwindSafe(job)); 1 } Err(_) => 0 }
            })
        }).collect();
        Pool { tx, workers }
    }
    fn execute(&self, f: impl FnOnce() + Send + 'static) { let _ = self.tx.send(Box::new(f)); }
    fn finish(self) -> u32 {
        drop(self.tx);
        self.workers.into_iter().map(|w| w.join().unwrap()).sum()
    }
}
```
```rust solution
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Arc, Mutex, mpsc};
use std::thread::{self, JoinHandle};

type Job = Box<dyn FnOnce() + Send>;
struct Pool { tx: mpsc::Sender<Job>, workers: Vec<JoinHandle<u32>> }

impl Pool {
    fn new(n: usize) -> Pool {
        let (tx, rx) = mpsc::channel::<Job>();
        let rx = Arc::new(Mutex::new(rx));
        let workers = (0..n).map(|_| {
            let rx = Arc::clone(&rx);
            thread::spawn(move || {
                let mut done = 0;
                loop {
                    let next = rx.lock().unwrap().recv();
                    let Ok(job) = next else { return done };
                    let _ = catch_unwind(AssertUnwindSafe(job));
                    done += 1;
                }
            })
        }).collect();
        Pool { tx, workers }
    }
    fn execute(&self, f: impl FnOnce() + Send + 'static) { let _ = self.tx.send(Box::new(f)); }
    fn finish(self) -> u32 {
        drop(self.tx);
        self.workers.into_iter().map(|w| w.join().unwrap()).sum()
    }
}
```
```rust tests
use std::sync::atomic::{AtomicU32, Ordering};
fn main() {
    let sum = Arc::new(AtomicU32::new(0));
    let pool = Pool::new(3);
    for i in 1..=50 { let s = sum.clone(); pool.execute(move || { s.fetch_add(i, Ordering::Relaxed); }); }
    check_eq!(pool.finish(), 50);
    check_eq!(sum.load(Ordering::Relaxed), 1275);
    let pool = Pool::new(2);
    let s = sum.clone();
    for _ in 0..4 { pool.execute(|| std::panic::resume_unwind(Box::new("bad job"))); }
    pool.execute(move || { s.store(7, Ordering::Relaxed); });
    check_eq!(pool.finish(), 5);
    check_eq!(sum.load(Ordering::Relaxed), 7);
    cm::done();
}
```
- **L16–L21** A worker goes on until the channel is closed. The starter's workers did one job each and left.
- **L17** The guard is a temporary of this statement, so the lock is free again before the job runs.
- **L18** `recv` fails only when the sender is gone *and* the queue is empty. So no queued job is lost.
- **L19** A panic ends the job, not the worker.
- **L28** Dropping the sender is the signal to go home. Without it, `join` would wait for ever.
:::

## 31.5 Timeouts, limits, and closing time

A server lives among strangers and unreliable networks. Four settings separate a demo from a service:

| Danger | Protection |
|---|---|
| A client connects and says nothing | `stream.set_read_timeout(Some(5 s))` |
| An endless header or body | `take(limit)`, and a check of `Content-Length` |
| More clients than workers | a bounded queue; when it's full, answer 503 at once |
| A bug in one handler | `catch_unwind`, status 500, carry on |

**Graceful shutdown** has three steps: stop accepting, finish what has begun, then leave. The channel gives us the second one for free, as the exercise showed. The first is awkward with blocking sockets, because the listener sleeps in `accept`. A common trick: set a flag, then open one connection to yourself to wake it up. (Async runtimes let you wait for "a connection or a signal" directly.)

:::quiz multi
Which statements about graceful shutdown are true?
- [x] New connections are refused first
- [ ] Workers are killed, so the program ends quickly
- [x] Requests that have been accepted still get their answer
- [x] There should be an upper limit on how long you wait
> A thread can't be killed in safe Rust anyway. The limit matters because one endless request would otherwise prevent every restart.
:::

## This module on one page

- HTTP/1.1 is lines of text ending in `\r\n`, an empty line, and a body of `Content-Length` bytes.
- TCP delivers a stream. Never assume that one `read` is one message.
- Limit everything that comes from outside *before* you allocate.
- A handler is a function from request to response: no sockets inside.
- A pool limits the load. Closing its channel ends it cleanly.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `while let Ok(job) = rx.lock().unwrap().recv()` | bind the result first, so the lock is released |
| `unwrap()` on a client's input | a 400 response |
| Opening a file at a path from the URL | reject `..` after decoding, or map names to known files |

## Module project: a notes service

**Goal.** Build a server with the paths `GET /notes`, `POST /notes` and `GET /notes/<id>`. Use a pool of four workers, limits and timeouts, correct status codes (201, 400, 404, 405), and a clean shutdown. Since the Playground can't show you a browser, the program contains its own client: it starts the server on a free port, sends eight requests over real TCP connections, prints the answers, and stops the server.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::BTreeMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::Duration;

const MAX_BODY: usize = 64 * 1024;

struct Request { method: String, path: String, body: Vec<u8> }

struct Response { status: u16, body: String }

fn read_request(stream: impl Read) -> io::Result<Request> {
    let bad = |why: &str| io::Error::new(io::ErrorKind::InvalidData, why.to_string());
    let mut reader = BufReader::new(stream.take(MAX_BODY as u64 + 8192));
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut parts = line.split_whitespace();
    let (Some(method), Some(path), Some("HTTP/1.1")) = (parts.next(), parts.next(), parts.next()) else {
        return Err(bad("bad request line"));
    };
    let (method, path) = (method.to_string(), path.to_string());
    let mut length = 0;
    loop {
        line.clear();
        if reader.read_line(&mut line)? == 0 {
            return Err(bad("headers ended early"));
        }
        let Some((name, value)) = line.trim_end().split_once(':') else { break };
        if name.eq_ignore_ascii_case("content-length") {
            length = value.trim().parse().map_err(|_| bad("bad content-length"))?;
        }
    }
    if length > MAX_BODY {
        return Err(bad("body too large"));
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body)?;
    Ok(Request { method, path, body })
}

fn write_response(mut out: impl Write, r: &Response) -> io::Result<()> {
    let reason = match r.status {
        200 => "OK",
        201 => "Created",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        _ => "Internal Server Error",
    };
    write!(out, "HTTP/1.1 {} {reason}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", r.status, r.body.len(), r.body)
}

#[derive(Default)]
struct Notes(Mutex<BTreeMap<u32, String>>);

impl Notes {
    fn handle(&self, req: &Request) -> Response {
        let reply = |status, body: String| Response { status, body };
        let parts: Vec<&str> = req.path.trim_matches('/').split('/').collect();
        let mut notes = self.0.lock().unwrap_or_else(|e| e.into_inner());
        match (req.method.as_str(), parts.as_slice()) {
            ("GET", ["notes"]) => reply(200, notes.iter().map(|(k, v)| format!("{k}: {v}\n")).collect()),
            ("POST", ["notes"]) => match std::str::from_utf8(&req.body) {
                Ok(text) if !text.is_empty() => {
                    let id = notes.keys().next_back().map_or(1, |k| k + 1);
                    notes.insert(id, text.to_string());
                    reply(201, format!("{id}\n"))
                }
                _ => reply(400, "a note needs some text\n".into()),
            },
            ("GET", ["notes", id]) => match id.parse().ok().and_then(|id: u32| notes.get(&id)) {
                Some(text) => reply(200, format!("{text}\n")),
                None => reply(404, "no such note\n".into()),
            },
            (_, ["notes", ..]) => reply(405, "GET or POST only\n".into()),
            _ => reply(404, "nothing here\n".into()),
        }
    }
}

fn serve(listener: TcpListener, workers: usize, notes: Arc<Notes>, stop: Arc<AtomicBool>) {
    let (tx, rx) = mpsc::channel::<TcpStream>();
    let rx = Arc::new(Mutex::new(rx));
    let pool: Vec<_> = (0..workers)
        .map(|_| {
            let (rx, notes) = (Arc::clone(&rx), Arc::clone(&notes));
            thread::spawn(move || {
                loop {
                    let next = rx.lock().unwrap().recv();
                    let Ok(stream) = next else { break };
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let response = match read_request(&stream) {
                        Ok(req) => notes.handle(&req),
                        Err(e) => Response { status: 400, body: format!("{e}\n") },
                    };
                    if let Err(e) = write_response(&stream, &response) {
                        eprintln!("client went away: {e}");
                    }
                }
            })
        })
        .collect();

    for stream in listener.incoming() {
        if stop.load(Ordering::Acquire) {
            break;
        }
        if let Ok(stream) = stream {
            tx.send(stream).expect("the workers are alive while tx exists");
        }
    }
    drop(tx);
    for worker in pool {
        worker.join().expect("a worker panicked");
    }
}

fn ask(addr: &str, head: &str, body: &str) -> io::Result<String> {
    let mut s = TcpStream::connect(addr)?;
    let request = format!("{head} HTTP/1.1\r\nHost: test\r\nContent-Length: {}\r\n\r\n{body}", body.len());
    s.write_all(request.as_bytes())?;
    let mut text = String::new();
    s.read_to_string(&mut text)?;
    let status = text.lines().next().unwrap_or("").trim_start_matches("HTTP/1.1 ").to_string();
    let body = text.split_once("\r\n\r\n").map_or("", |(_, b)| b);
    Ok(format!("{head:<16} -> {status}: {}", body.trim_end().replace('\n', " | ")))
}

fn main() -> io::Result<()> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let addr = listener.local_addr()?.to_string();
    let stop = Arc::new(AtomicBool::new(false));
    let server = {
        let stop = Arc::clone(&stop);
        thread::spawn(move || serve(listener, 4, Arc::default(), stop))
    };

    println!("{}", ask(&addr, "POST /notes", "buy milk")?);
    println!("{}", ask(&addr, "POST /notes", "learn Rust")?);
    println!("{}", ask(&addr, "GET /notes", "")?);
    println!("{}", ask(&addr, "GET /notes/2", "")?);
    println!("{}", ask(&addr, "GET /notes/9", "")?);
    println!("{}", ask(&addr, "POST /notes", "")?);
    println!("{}", ask(&addr, "DELETE /notes/1", "")?);
    println!("{}", ask(&addr, "nonsense", "")?);

    stop.store(true, Ordering::Release);
    let _ = TcpStream::connect(&addr);
    server.join().expect("the server panicked");
    println!("server stopped cleanly");
    Ok(())
}
```

Output:

```text
POST /notes      -> 201 Created: 1
POST /notes      -> 201 Created: 2
GET /notes       -> 200 OK: 1: buy milk | 2: learn Rust
GET /notes/2     -> 200 OK: learn Rust
GET /notes/9     -> 404 Not Found: no such note
POST /notes      -> 400 Bad Request: a note needs some text
DELETE /notes/1  -> 405 Method Not Allowed: GET or POST only
nonsense         -> 400 Bad Request: bad request line
server stopped cleanly
```

- **L15–L42** The parser of section 31.2, plus the body. `take` limits everything that can ever be read from one client.
- **L36–L38** The announced length is checked before the buffer is allocated.
- **L44–L54** `Connection: close` tells the client that the response ends when the connection does. One request per connection keeps the program simple.
- **L56–L57** All shared state is in one struct with one lock.
- **L60–L81** Routing with slice patterns. `req` goes in, `Response` comes out, and nothing here knows about the network.
- **L63** If a handler ever panicked while holding the lock, the mutex would be "poisoned". Taking the data anyway keeps the service alive.
- **L92–L93** Fetch the next connection. The guard is gone before the work starts.
- **L94** A silent client is dropped after five seconds.
- **L99–L101** If the client has left, there's nobody to tell. Log it and go on.
- **L107–L114** Accept until the flag is set.
- **L115–L118** Closing time: no more jobs, and wait for the workers to finish theirs.
- **L121–L130** The client. It writes the whole request with one call and reads until the server closes.
- **L133** Port 0 means "any free port", so two copies of the program never clash.
- **L150–L151** Set the flag, then knock once to wake the listener.

**Extensions.** Add `DELETE`. Store the notes with the key-value store of Module 32. Then write the same service with `axum`, and compare the length of the two programs.
:::

## Five books, one chapter

:::merge
all: Sockets, parsing, threads and ownership come together in one small server.
trpl | uses exactly this as its final project, and takes you from one thread to a pool with a graceful shutdown. Its slow steps and compiler errors are worth following once.
inaction | comes from the other side: a client that goes down layer by layer, from a library call to raw TCP and even a virtual network device.
progrust | writes a small web service with a framework in its tour, and later an asynchronous chat server.
rustaceans | contributes the design questions: which types your interface exposes, and how to test it.
differ: The first server answers fixed pages, the second program only asks questions, the third lets a framework do the work. This module adds what a real service needs on top: limits, timeouts and status codes.
:::

**Further reading on this topic**

:::books
zero2prod | the whole book | The same subject with today's professional tools
asyncbook | Final project | A web server made asynchronous
:::
