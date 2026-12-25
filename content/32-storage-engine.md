---
title: "A Storage Engine: Your Own Key-Value Database"
part: Part VI · The Complete Picture
focus: ★ Project
time: 14 h
summary: How databases keep their promises. Append-only logs; an index in memory; checksums; what "saved" really means, from the buffer to the disk; recovery after a crash; and compaction. The project is a complete persistent key-value store in 170 lines that survives a torn write.
tag: Build a small database that doesn't lose your data when the power fails.
first: 1,2,3,4
---

A `HashMap` forgets everything when the program ends. Writing it to a file as a whole is simple, but slow if there's a lot of data and dangerous if the power fails halfway. Databases solve both problems with one idea, the **log**. This module builds one.

:::start
plain: A shopkeeper doesn't rub out yesterday's entries in the cash book. He writes a new line at the end, and the latest line counts. If the power goes in the middle of a line, only that line is unreadable. Once a year he copies the lines that still matter into a new book.
can: design a file format that notices damage
can: explain the way of a write from your program to the disk
can: recover after a crash
words: append-only log, index, checksum, fsync, crash recovery, compaction, tombstone, endianness
:::

## 32.1 Append, never overwrite

Overwriting data in place is dangerous: if it's interrupted, you have neither the old value nor the new one. So we only ever **append**:

- `set("a", "1")` appends a record.
- `set("a", "2")` appends another. The later one counts.
- `remove("a")` appends a **tombstone**: a record that says "deleted".

A record has a header of three numbers and then the data:

| Bytes | Field | Purpose |
|---|---|---|
| 4 | checksum | detects damage in everything that follows |
| 4 | key length | |
| 4 | value length | the special value `u32::MAX` marks a tombstone |
| k | key | |
| v | value | |

Appending is also the fastest thing a disk can do, because it never has to jump. The price: old records remain and take up space. Section 32.5 deals with that.

:::quiz single
A log contains: set a=1, set b=2, delete a, set a=3. What does the database contain?
- [ ] a=1, b=2
- [ ] b=2
- [x] a=3, b=2
- [ ] a=1, a=3, b=2
> Read from front to back; each record replaces what was there for its key.
:::

## 32.2 An index in memory

Without help, finding a key means reading the whole log. So we keep a `HashMap` from each key to the **position** of its newest value in the file. A lookup is then one hash and one read from the disk.

```rust
use std::collections::HashMap;

fn main() {
    let mut log: Vec<u8> = Vec::new();                       // stands in for the file
    let mut index: HashMap<&str, (usize, usize)> = HashMap::new();
    for (k, v) in [("city", "Bern"), ("year", "2025"), ("city", "Zürich")] {
        index.insert(k, (log.len(), v.len()));               // where this value will start
        log.extend(v.as_bytes());
    }
    let (at, len) = index["city"];
    println!("city at byte {at}: {}", std::str::from_utf8(&log[at..at + len]).unwrap());
    println!("the log has {} bytes, {} of them still used", log.len(), index.values().map(|p| p.1).sum::<usize>());
}
```

The index isn't stored: when the program starts, it reads the log once and rebuilds it. This design (a log, plus a hash table in memory) is known from the storage engine *Bitcask*. All the keys must fit into memory, but the values needn't.

**What it can't do:** find all keys between "a" and "f". For that, databases sort: a **B-tree** on disk, or a **log-structured merge tree**, which collects writes in memory and writes them out in sorted files.

:::quiz single
Your database has a million keys of 20 bytes, with values of 10 KB each. Roughly how much memory does the index need?
- [ ] 10 GB, all the data
- [x] Something under 100 MB: keys, positions and some overhead
- [ ] 20 bytes
- [ ] Nothing, it's on the disk
> Only keys and positions are in memory. The 10 GB of values stay in the file.
:::

## 32.3 Checksums

How do you recognise a damaged record? Store a short number calculated from its bytes, and calculate it again when reading. **CRC-32** is the usual choice. It treats the data as a long polynomial over bits and keeps the remainder of a division. It detects every single flipped bit and every burst of up to 32 damaged bits, and misses other random damage about once in four billion.

```rust
fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &b in bytes {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if crc & 1 == 1 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 };
        }
    }
    !crc
}

fn main() {
    println!("{:08x}", crc32(b"123456789"));       // the standard test: cbf43926
    println!("{:08x}", crc32(b"123456780"));
}
```

A checksum protects against **accidents**, not against people: anyone can calculate a matching one. Against tampering you need a cryptographic signature.

:::exercise A faster CRC with a table
The inner loop does eight steps for each byte, and its result depends only on the lowest 8 bits of `crc`. Calculate all 256 results once, in a `const fn` at compile time, and use them. (`while` loops are allowed in a `const fn`, `for` loops aren't.)
```rust starter
const fn table() -> [u32; 256] {
    [0; 256]
}

static TABLE: [u32; 256] = table();

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &b in bytes {
        crc = (crc >> 8) ^ TABLE[((crc ^ b as u32) & 0xFF) as usize];
    }
    !crc
}
```
```rust solution
const fn table() -> [u32; 256] {
    let mut t = [0; 256];
    let mut i = 0;
    while i < 256 {
        let mut c = i as u32;
        let mut bit = 0;
        while bit < 8 {
            c = if c & 1 == 1 { (c >> 1) ^ 0xEDB8_8320 } else { c >> 1 };
            bit += 1;
        }
        t[i] = c;
        i += 1;
    }
    t
}

static TABLE: [u32; 256] = table();

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &b in bytes {
        crc = (crc >> 8) ^ TABLE[((crc ^ b as u32) & 0xFF) as usize];
    }
    !crc
}
```
```rust tests
fn main() {
    check_eq!(crc32(b"123456789"), 0xCBF4_3926);
    check_eq!(crc32(b""), 0);
    check_eq!(crc32(b"a"), 0xE8B7_BE43);
    check_eq!(TABLE[255], 0x2D02_EF8D);
    cm::done();
}
```
- **L5–L10** The eight steps for one byte value.
- **L17** Evaluated by the compiler. The finished table is part of the program, like a string literal.
- **L22** One table lookup instead of eight steps. Modern processors have instructions that are faster still, and the crate `crc32fast` uses them.
:::

## 32.4 When is it really saved?

A write passes several stations, and each of them may lose it:

:::flow The way of a write
[your buffer] -> [operating system's cache] -> [disk's own cache] -> [permanent storage]
:::

| Call | Data has reached | Survives |
|---|---|---|
| `BufWriter::write` | your program's memory | nothing |
| `flush()`, `File::write_all` | the operating system | a crash of your program |
| `sync_data()`, `sync_all()` | the disk | a power failure |

A sync takes milliseconds, so databases let you choose: after every write (safest), or every second for many writes together ("group commit").

**After a crash, the last record may be torn:** half of it written. When the program starts it reads the log from the front, and stops at the first record that's too short or has a wrong checksum. It cuts the file off there. Everything before that point is intact, because we never touch old records.

:::quiz single
Your program calls `write_all`, then crashes with a panic a second later. The computer keeps running. Is the data in the file?
- [x] Yes, the operating system has it and will write it out
- [ ] No, only `sync_all` hands it over
- [ ] Only if the file was closed first
- [ ] Only half of it
> `File` has no buffer of its own. What's in danger without a sync is a power failure or a crash of the whole system.
:::

:::exercise Recover a log
Records here are: length (1 byte), data, checksum (1 byte: the wrapping sum of the data). Write `fn recover(log: &[u8]) -> (Vec<&[u8]>, usize)`, returning the intact records from the front, and the number of bytes they take up. Stop at the first damaged or incomplete one.
```rust starter
fn recover(log: &[u8]) -> (Vec<&[u8]>, usize) {
    let mut records = Vec::new();
    let mut at = 0;
    while at < log.len() {
        let len = log[at] as usize;
        let end = (at + 1 + len).min(log.len());
        records.push(&log[at + 1..end]);
        at += len + 2;
    }
    (records, log.len())
}
```
```rust solution
fn recover(log: &[u8]) -> (Vec<&[u8]>, usize) {
    let mut records = Vec::new();
    let mut at = 0;
    while let Some(&len) = log.get(at) {
        let len = len as usize;
        let Some(rec) = log.get(at + 1..at + 2 + len) else { break };
        let (data, sum) = rec.split_at(len);
        if data.iter().fold(0u8, |a, &b| a.wrapping_add(b)) != sum[0] {
            break;
        }
        records.push(data);
        at += len + 2;
    }
    (records, at)
}
```
```rust tests
fn main() {
    let good = [2, 10, 20, 30, 0, 0, 1, 255, 255];
    check_eq!(recover(&good), (vec![&[10u8, 20][..], &[], &[255]], 9));
    check_eq!(recover(&good[..8]), (vec![&[10u8, 20][..], &[]], 6));
    let mut bad = good;
    bad[1] = 11;
    check_eq!(recover(&bad), (vec![], 0));
    check_eq!(recover(&[]), (vec![], 0));
    check_eq!(recover(&[200]), (vec![], 0));
    cm::done();
}
```
- **L4** A clean end is when there's nothing left at `at`.
- **L6** Data and checksum must both be there completely. `get` with a range answers that without a panic.
- **L8–L10** Damaged: everything from here on is suspect, even if it looks fine, because we no longer know where records begin.
- **L14** The caller cuts the file to this length, so that new records follow directly after the good ones.
:::

## 32.5 Compaction: throwing away the past

The log grows with every change, even if the number of keys stays the same. **Compaction** writes a new file with only the current values, and then replaces the old one:

1. Write the current records to a temporary file.
2. `sync` it.
3. `rename` it to the real name.

Renaming within one file system is a single step: other programs, and a crash, see either the old file or the new one. If the power fails in step 1 or 2, the old log is still there, untouched. (For complete safety, the *directory* must be synced after the rename as well.)

**When?** For example, when more than half of the file is garbage. The cost is then spread out: each byte written causes, on average, about one more to be copied. You've seen this argument before, with a growing `Vec`.

:::quiz single
What if you skipped step 2 and the power failed right after the rename?
- [ ] Nothing, renaming syncs the data
- [x] The new name could point to a file whose contents never reached the disk: empty or cut short
- [ ] The old file would come back
- [ ] The file system would be destroyed
> The name and the contents are written separately, and possibly in a different order. This has cost real programs real data.
:::

## This module on one page

- Append only. The newest record for a key counts, and a tombstone deletes.
- The index maps keys to positions, and it's rebuilt at the start.
- A checksum in every record notices damage.
- `write_all` survives your crash, `sync_data` survives a power failure.
- Recovery: read from the front, stop at the first bad record, cut.
- Compaction: new file, sync, rename.

**Common mistakes**

| Mistake | Remedy |
|---|---|
| `File::create` on the file you want to keep | it empties the file: use `OpenOptions` |
| Trusting a length from the file | compare it with what's left first |
| A sync after every tiny write | collect several, then sync once |

## Module project: a persistent key-value store

**Goal.** Build `Store` with `open`, `set`, `get`, `remove`, `sync` and `compact`. Opening it must rebuild the index and cut off a damaged end. Test it the hard way: overwrite one key a thousand times, append half a record as if the power had failed, open it again, and check that nothing old was lost.

:::answer Full solution with line-by-line explanation
```rust
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

const TOMBSTONE: u32 = u32::MAX;
const HEADER: usize = 12;

fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |mut crc, &b| {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if crc & 1 == 1 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 };
        }
        crc
    })
}

fn encode(key: &[u8], value: Option<&[u8]>) -> Vec<u8> {
    let mut rec = vec![0; 4];
    rec.extend((key.len() as u32).to_le_bytes());
    rec.extend(value.map_or(TOMBSTONE, |v| v.len() as u32).to_le_bytes());
    rec.extend(key);
    rec.extend(value.unwrap_or_default());
    let crc = crc32(&rec[4..]);
    rec[..4].copy_from_slice(&crc.to_le_bytes());
    rec
}

#[derive(Clone, Copy)]
struct Place { at: u64, len: u32 }

struct Store { path: PathBuf, file: File, index: HashMap<Vec<u8>, Place>, end: u64 }

impl Store {
    fn open(path: impl AsRef<Path>) -> io::Result<Store> {
        let path = path.as_ref().to_path_buf();
        let file = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&path)?;
        let size = file.metadata()?.len();
        let mut store = Store { path, file, index: HashMap::new(), end: 0 };
        store.replay(size)?;
        if store.end < size {
            eprintln!("recovery: cut {} damaged bytes at the end", size - store.end);
            store.file.set_len(store.end)?;
        }
        Ok(store)
    }

    fn replay(&mut self, size: u64) -> io::Result<()> {
        let mut input = BufReader::new(&self.file);
        input.seek(SeekFrom::Start(0))?;
        while size - self.end >= HEADER as u64 {
            let mut head = [0u8; HEADER];
            input.read_exact(&mut head)?;
            let word = |i: usize| u32::from_le_bytes([head[i], head[i + 1], head[i + 2], head[i + 3]]);
            let (crc, klen, vlen) = (word(0), word(4), word(8));
            let data = klen as u64 + if vlen == TOMBSTONE { 0 } else { vlen as u64 };
            if data > size - self.end - HEADER as u64 {
                break;
            }
            let mut body = head[4..].to_vec();
            body.resize(HEADER - 4 + data as usize, 0);
            input.read_exact(&mut body[HEADER - 4..])?;
            if crc32(&body) != crc {
                break;
            }
            let key = body[HEADER - 4..][..klen as usize].to_vec();
            if vlen == TOMBSTONE {
                self.index.remove(&key);
            } else {
                self.index.insert(key, Place { at: self.end + HEADER as u64 + klen as u64, len: vlen });
            }
            self.end += HEADER as u64 + data;
        }
        Ok(())
    }

    fn append(&mut self, key: &[u8], value: Option<&[u8]>) -> io::Result<u64> {
        let rec = encode(key, value);
        self.file.seek(SeekFrom::Start(self.end))?;
        self.file.write_all(&rec)?;
        let start = self.end;
        self.end += rec.len() as u64;
        Ok(start)
    }

    fn set(&mut self, key: &str, value: &[u8]) -> io::Result<()> {
        let start = self.append(key.as_bytes(), Some(value))?;
        let place = Place { at: start + (HEADER + key.len()) as u64, len: value.len() as u32 };
        self.index.insert(key.as_bytes().to_vec(), place);
        Ok(())
    }

    fn get(&mut self, key: &str) -> io::Result<Option<Vec<u8>>> {
        let Some(&Place { at, len }) = self.index.get(key.as_bytes()) else { return Ok(None) };
        let mut value = vec![0; len as usize];
        self.file.seek(SeekFrom::Start(at))?;
        self.file.read_exact(&mut value)?;
        Ok(Some(value))
    }

    fn remove(&mut self, key: &str) -> io::Result<()> {
        if self.index.contains_key(key.as_bytes()) {
            self.append(key.as_bytes(), None)?;
            self.index.remove(key.as_bytes());
        }
        Ok(())
    }

    fn sync(&self) -> io::Result<()> {
        self.file.sync_data()
    }

    fn compact(&mut self) -> io::Result<()> {
        let temp = self.path.with_extension("compact");
        let _ = fs::remove_file(&temp);
        let mut fresh = Store::open(&temp)?;
        let keys: Vec<Vec<u8>> = self.index.keys().cloned().collect();
        for key in keys {
            let key = String::from_utf8(key).map_err(io::Error::other)?;
            if let Some(value) = self.get(&key)? {
                fresh.set(&key, &value)?;
            }
        }
        fresh.sync()?;
        fs::rename(&temp, &self.path)?;
        fresh.path = self.path.clone();
        *self = fresh;
        Ok(())
    }
}

fn show(store: &mut Store, key: &str) -> io::Result<String> {
    Ok(store.get(key)?.map_or("(none)".into(), |v| String::from_utf8_lossy(&v).into_owned()))
}

fn main() -> io::Result<()> {
    let path = std::env::temp_dir().join(format!("store-{}.log", std::process::id()));
    let mut db = Store::open(&path)?;
    for i in 0..1000 {
        db.set("counter", i.to_string().as_bytes())?;
    }
    db.set("city", "Zürich".as_bytes())?;
    db.set("old", b"rubbish")?;
    db.remove("old")?;
    db.sync()?;
    println!("counter = {}, city = {}, old = {}", show(&mut db, "counter")?, show(&mut db, "city")?, show(&mut db, "old")?);
    println!("log: {} bytes for {} keys", db.end, db.index.len());
    drop(db);

    let mut file = OpenOptions::new().append(true).open(&path)?;
    let torn = encode(b"city", Some(b"Atlantis"));
    file.write_all(&torn[..torn.len() - 3])?;
    drop(file);

    let mut db = Store::open(&path)?;
    println!("after the crash: city = {}, counter = {}", show(&mut db, "city")?, show(&mut db, "counter")?);
    db.compact()?;
    let city = show(&mut db, "city")?;
    println!("compacted: {} bytes, city = {city}", db.end);
    drop(db);
    let mut db = Store::open(&path)?;
    let counter = show(&mut db, "counter")?;
    println!("reopened: {} keys, counter = {counter}", db.index.len());
    fs::remove_file(&path)
}
```

Output (the "recovery" line goes to standard error):

```text
counter = 999, city = Zürich, old = (none)
log: 21950 bytes for 2 keys
recovery: cut 21 damaged bytes at the end
after the crash: city = Zürich, counter = 999
compacted: 45 bytes, city = Zürich
reopened: 2 keys, counter = 999
```

- **L9–L17** CRC-32 as a fold.
- **L19–L28** One record in memory. The first four bytes are reserved for the checksum and filled in last.
- **L36–L47** Open or create the file without emptying it, replay the log, and cut off what `replay` didn't accept.
- **L52** Loop while a full header still fits.
- **L57–L60** The two lengths come from the disk and may be nonsense. They're compared with the rest of the file *before* anything is allocated. The sum is a `u64`, so it can't overflow.
- **L64–L66** The checksum covers the lengths as well as the data.
- **L67–L72** Apply the record to the index: remember the position, or forget the key.
- **L78–L85** Every change goes through `append`. A single `write_all` hands over the whole record.
- **L87–L92** The index is updated only after the write has succeeded.
- **L94–L100** One jump, one read. The value itself is never kept in memory.
- **L114–L130** Compaction: a second store in a temporary file, sync, rename, and take its place. `*self = fresh` drops the old file handle.
- **L146** `sync` once for all changes.
- **L151–L154** The simulated crash: a new value for `city`, but three bytes are missing.
- **L156** The torn record is recognised and cut off, and the old value still counts.

**Try it.** 1000 changes of the counter took 21 950 bytes; after compaction, 45 are left. **Extensions:** compact automatically when half of the log is garbage. Store the index in a "hint file", so that opening is faster. Offer the store over the network with the server of Module 31.
:::

## Five books, one chapter

:::merge
all: Files are bytes, and only a format, a checksum and a careful order of steps turn them into a database.
inaction | is the source of this topic: a chapter on files that grows into an append-only key-value store with checksums and an index. This module starts from the same idea with its own format, and adds recovery and compaction.
progrust | covers the tools: readers, writers, seeking, and the byte-order helpers.
trpl | contributes the habits: errors as values, a library and a thin `main`, tests for both.
rustaceans | helps with the next step: turning the program into a library whose interface can last.
differ: *Rust in Action* keeps the program short for teaching, and leaves torn writes and garbage for the reader. A database is mostly made of exactly those cases.
:::

**Further reading on this topic**

:::books
nomicon | Working with Uninitialized Memory | For faster reading, once you've measured
effective | Item 18 | Don't panic: especially not with other people's data
:::
