# Glossary: one entry per line, "term, alias :: definition". The first use of each term in a module becomes tappable.
ABI :: The rules for how compiled functions call each other: registers, stack, layout.
Acquire ordering :: On a load: see everything that was published before the value was stored.
adapter, adapters :: An iterator method that returns another iterator, such as `map` or `filter`. It does nothing until somebody asks for items.
aliasing :: Two pointers or references that lead to the same memory.
alignment :: An address is aligned to N when it's a multiple of N. Each type has an alignment that its values must respect.
alloc library :: `Box`, `Vec`, `String` and the like: everything that needs only an allocator.
allocation, allocations :: Asking for a block of heap memory while the program runs.
allocator :: The part of a program that hands out heap memory and takes it back.
Amdahl's law :: The part of a program that can't run in parallel limits the total speed-up.
amortised :: Averaged over many operations. One push into a `Vec` may be slow, but a thousand pushes are cheap on average.
API, public API :: The functions and types that a piece of code offers to others.
append-only log :: A file to which you only add at the end. Old entries are never changed.
arena, arenas :: One container that owns many nodes, which refer to each other by index.
argument, arguments :: The value you pass when you call a function.
array, arrays :: A fixed number of values of one type, side by side.
associated function :: A function that belongs to a type but takes no `self`, such as `String::new`.
associated type, associated types :: A type that each implementation of a trait chooses, such as the `Item` of an iterator.
async :: Marks code that can pause while it waits, so that other work runs in the meantime.
async stream, async streams :: An iterator whose items arrive over time.
async task, async tasks :: A future that an executor runs independently.
atomic rename :: Replacing a file in one step, so that nobody sees half a file.
atomic, atomics :: Happening as one indivisible step, so that no other thread can see it half done.
await point, await points :: A place where an async function may pause.
B-tree :: A sorted tree with many entries per node, which suits caches and disks.
backtrace :: The list of function calls that led to a panic.
base case :: The case in which a recursive function answers without calling itself.
benchmark, benchmarks :: A careful measurement of speed.
big-O :: A way to say how running time grows with the input: O(n), O(n log n), …
binary heap :: A tree stored in an array in which every parent is at least as large as its children.
binary search :: Finding something in sorted data by halving the range again and again.
binary tree, binary trees :: A tree whose nodes have at most two children.
blanket implementation, blanket implementations :: A trait implementation for every type that meets a condition.
borrow checker :: The part of the compiler that makes sure references are never misused.
borrow, borrowing :: Using a value through a reference, without becoming its owner.
boxed value :: A value on the heap with one owner, held by a `Box`.
breadth-first search :: Exploring a graph in rings: first all neighbours, then their neighbours.
buffer, buffers :: Memory in which data waits, so that fewer slow operations are needed.
byte, bytes :: Eight bits, the smallest piece of memory with its own address.
bytecode :: Compact instructions for a virtual machine.
cache line, cache lines :: The unit in which processors move memory, usually 64 bytes.
callback, callbacks :: A function you hand over so that somebody else calls it later.
cancellation :: Stopping work before it's finished. For a future: dropping it.
capacity :: How many elements a `Vec` or `String` can hold before it needs more memory.
capture, captures :: A closure captures a variable when it uses one from the surrounding code.
Cargo :: Rust's tool for building, testing and fetching libraries.
channel, channels :: A queue through which threads or tasks send values to each other.
char boundary, character boundary :: A position in a string between two characters, where you may cut.
checksum :: A short number calculated from data, used to notice damage.
Clippy :: Rust's tool for advice on style and likely mistakes.
clone, cloning :: Making an independent copy, visibly.
closure, closures :: A function without a name that can use variables from its surroundings.
code point :: One number of the Unicode table, roughly one character.
coherence :: The rule that a type has at most one implementation of each trait.
command pattern :: Represents an action as a value that can be stored and undone.
compaction :: Rewriting a log so that only the current values remain.
compare-exchange, compare-and-exchange :: An atomic operation that writes only if the value is still the one you expected.
compiler :: The program that turns source text into a runnable program, and rejects it if something is wrong.
complexity :: How the need for time or memory grows with the input.
composition :: Building a type from parts instead of inheriting.
condition variable, Condvar :: Lets a thread sleep until another one says that something has changed.
constructor, constructors :: A function that creates a value, usually called `new`.
consuming method, consuming methods :: An iterator method that runs the pipeline, such as `sum` or `collect`.
continuous integration :: A server that builds and tests every change automatically.
Copy type, Copy types :: A type whose values are duplicated on assignment instead of being moved.
core library :: The part of Rust's library that needs neither a heap nor an operating system.
crash recovery :: Returning to a correct state after a crash.
crate, crates :: Rust's unit of compilation: a library or a program.
critical section :: Code that only one thread at a time may run.
dangling pointer, dangling reference :: A pointer to memory that no longer holds the value.
data race, data races :: Two threads use the same memory at the same time, at least one of them writes, and nothing coordinates them.
deadlock, deadlocks :: Threads that wait for each other for ever.
dependency, dependencies :: A library that your project uses.
deref coercion :: The compiler turns `&String` into `&str`, and the like, for you.
dereference, dereferencing :: Following a pointer to the value behind it, written `*p`.
derive macro, derive macros :: A macro that writes a trait implementation from a type's definition.
derive, derived :: Letting the compiler write a trait implementation for you: `#[derive(Debug)]`.
design pattern, design patterns :: A proven solution to a problem of organisation that comes up again and again.
destructor :: Code that runs when a value is dropped.
dropping :: Ending a value's life: its destructor runs and its memory is freed.
dynamic dispatch :: Choosing the function to call while the program runs, through a vtable.
dynamic programming :: Solving a problem by storing the answers to smaller ones.
edition, editions :: A version of the language rules that a crate chooses. This course uses edition 2024.
elision :: The rules that let you leave out obvious lifetimes.
embedded system, embedded systems :: A small computer inside a device.
emulator, emulators :: A program that behaves like another computer.
encapsulation :: Hiding the inside of a type, so that its rules can't be broken.
endianness, little-endian, big-endian :: The order in which the bytes of a number are stored.
enum, enums :: A type whose value is exactly one of several variants.
error type, error types :: A type that describes what went wrong.
executor :: The part of an async program that runs the tasks.
exhaustive :: Covering every possible case. A `match` must be.
exit code, exit codes :: The number a program leaves behind: 0 means success.
expression, expressions :: A piece of code that produces a value.
extension trait, extension traits :: A trait of your own that adds methods to somebody else's type.
false sharing :: Two threads slow each other down because their separate data lies in the same cache line.
fat pointer, fat pointers :: A pointer with extra information: a length or a vtable.
feature flag, feature flags :: A switch that includes optional parts of a crate.
fence, fences :: An instruction that forbids moving memory accesses across it.
FFI, foreign function interface :: The way in which Rust and other languages call each other.
field, fields :: One named part of a struct.
file descriptor, file descriptors :: The number by which the system knows an open file.
file path, file paths :: The way to a file, such as `src/main.rs`.
fragment specifier, fragment specifiers :: The part after the colon in `$x:expr`. It says what a macro argument may be.
fragmentation :: Free memory in so many small pieces that a large request fails.
fsync :: Asks the system to bring data all the way to the disk.
function pointer, function pointers :: A value of a type like `fn(i32) -> i32`, which points to a function.
futex :: A Linux call that lets a thread sleep until an integer changes.
future, futures :: A value that stands for a result that will be ready later.
fuzzing :: Feeding a program with random input to find crashes.
garbage collector, garbage collection :: A part of some languages that finds and frees unused memory. Rust doesn't need one.
generic, generics :: Code that works for many types.
graceful shutdown :: Ending a service without breaking off work that has begun.
graph, graphs :: Points (nodes) and the connections (edges) between them.
half-open range :: `a..b`: from a up to, but not including, b.
happens-before :: The relation that says what one thread is certain to see of another.
hash function :: Turns a key into a number that says where to look for it.
hash map, hash maps :: A collection that finds a value by its key in roughly constant time.
hash set, hash sets :: A collection that stores each value once and finds it quickly.
heap :: Memory for data whose size or lifetime isn't known in advance. It's reached through a pointer.
higher-ranked trait bound, HRTB :: A bound that must hold for every possible lifetime.
HTTP :: The language of the web: text requests and responses.
HTTP header, HTTP headers :: A line with a name and a value in front of the body.
hygiene :: Names inside a macro don't clash with the names around it.
I/O stream :: A sequence of bytes that you read or write bit by bit.
index, indices :: The position of an element. The first has index 0.
inlining, inlined :: Copying a function's code to the place of the call.
integration test, integration tests :: A test that uses a crate from outside, like a customer.
interior mutability :: Changing a value through a shared reference, under control.
interrupt, interrupts :: A device makes the processor stop and run a handler.
invariant, invariants :: A rule that is always true for a value, such as "sorted".
iterator invalidation :: Changing a collection while something still points into it. Rust refuses to compile it.
iterator, iterators :: A value that hands out items one after the other.
lazy, laziness :: Doing nothing until the result is needed.
lexer :: Cuts source text into tokens.
lifetime annotation, lifetime annotations :: A name such as `'a` that links references in a signature.
lifetime, lifetimes :: The part of a program during which a reference is valid.
linked list, linked lists :: A chain of nodes, each of which points to the next.
linker :: Joins compiled pieces and libraries into one program.
load factor :: How full a hash table is.
lock guard, lock guards :: The value you get from locking. Dropping it unlocks.
lock-free :: Several threads can share it, and none can block the others by falling asleep.
loop label, loop labels :: A name such as `'outer:` that lets `break` leave a chosen loop.
macro repetition :: `$( … )*` in a macro: do this for each item.
macro, macros :: Code that writes code before compilation. Calls end in `!`.
mantissa :: The digits of a floating-point number, without its scale.
match expression :: Compares a value with patterns and runs the first arm that fits.
match guard, match guards :: An extra `if` condition on a `match` arm.
memory leak, memory leaks :: Memory that's never given back.
memory ordering :: Rules about when one thread's writes become visible to others.
memory-mapped I/O :: Controlling devices by reading and writing special addresses.
method, methods :: A function that belongs to a type and takes `self`.
Miri :: A tool that runs a program slowly and reports undefined behaviour.
module system :: Named parts of a crate, each with its own privacy, declared with `mod`.
monomorphisation :: The compiler makes a separate copy of generic code for each type.
monotonic clock :: A clock that never goes backwards, for measuring.
move, moves, moved :: Handing over ownership. The old variable can't be used afterwards.
mutable reference, mutable references :: A reference through which you may change the value. While it exists, there's no other.
mutex :: A lock around a value. Only its holder may touch the value.
newtype :: A struct around a single value, used to give it its own type.
niche :: A bit pattern that a type never uses, so that `Option` can store `None` in it.
no_std :: Rust without its standard library, for devices without an operating system.
null pointer :: A pointer to nothing. Safe Rust uses `Option` instead.
null-terminated string, null-terminated strings :: C's kind of text: bytes that end with a zero.
opaque pointer, opaque pointers :: A pointer whose target only the library understands.
opcode :: The number that tells a processor which instruction to carry out.
operator overloading :: Giving `+`, `[]` and others a meaning for your own types.
Option type :: `Option<T>`: either `Some(value)` or `None`.
orphan rule :: You may implement a trait for a type only if one of the two is yours.
overflow :: A result too large for its type.
owner, ownership :: The variable that is responsible for a value and frees it.
padding :: Unused bytes between fields, inserted for alignment.
panic handler :: The function that runs after a panic when there's no standard library.
panic, panics, panicked :: A controlled stop because of a bug. It unwinds the thread and runs destructors.
parameter, parameters :: A variable in a function's signature that receives an argument.
parser :: Builds a tree from tokens.
pattern matching :: Comparing a value with shapes, and taking out its parts.
PhantomData, phantom type :: A field without a size that tells the compiler about a type.
pin, pinned, pinning :: A promise that a value won't be moved in memory any more.
pipe, pipes :: Connects the output of one process to the input of another.
polymorphism :: One piece of code that works with values of different types.
port :: The number that tells which program on a computer a connection is for.
precedence :: Which operator binds first: `*` before `+`.
priority queue :: A queue that always hands out the most important item next.
procedural macro, procedural macros :: A macro written as a Rust program that runs in the compiler.
process container :: A process that sees only its own files, network and processes.
process, processes :: A running program with its own memory.
profiler :: A tool that shows where a program spends its time.
program counter :: The address of the next instruction.
propagate, propagating :: Passing an error on to the caller.
question-mark operator :: `?` hands an error to the caller at once, or gives you the value.
RAII :: Tying a resource to a value, so that dropping the value releases it.
raw pointer, raw pointers :: `*const T` or `*mut T`: a pointer without any guarantees.
recursion, recursive :: A function that calls itself, or a type that contains itself.
reference counting :: Counting the owners of a value, and freeing it when the last one leaves.
reference, references :: A borrowed pointer, `&T` or `&mut T`, which is always valid.
refutable pattern, refutable patterns :: A pattern that may fail to match, such as `Some(x)`.
register, registers :: A tiny, very fast storage place in a processor, or a control address of a device.
release build, release builds :: A build with optimisation: slower to compile, much faster to run.
Release ordering :: On a store: publish everything written before it.
request, requests :: What a client sends to a server.
response, responses :: What a server sends back.
Result type :: `Result<T, E>`: either `Ok(value)` or `Err(error)`.
ring buffer :: A queue in a fixed array whose end wraps round to the start.
safety comment, safety comments :: The note that explains why an unsafe block is correct.
scope, scopes :: The part of the code in which a name is valid, usually a block.
semantic versioning :: Version numbers that say whether an update can break your code.
Send trait :: Marks types that may be handed to another thread.
serialisation :: Turning values into bytes or text to store or send them.
shadowing :: A new variable with the same name as an old one.
signal, signals :: A short message from the operating system to a process, for example after Ctrl-C.
SIMD :: One instruction that works on several numbers at once.
slice, slices :: A borrowed view of neighbouring elements.
smart pointer, smart pointers :: A type that acts like a pointer and does something more, such as `Box` or `Rc`.
socket, sockets :: One end of a network connection.
source error :: The underlying error that caused another one.
spin lock :: A lock whose waiters keep trying instead of sleeping.
stable sort :: A sort that keeps equal items in their original order.
stack :: Memory for local variables. It grows with each call and shrinks with each return.
stack frame, stack frames :: The part of the stack that belongs to one function call.
stack overflow :: The stack has run out, usually because of endless recursion.
standard input :: The stream from which a program reads by default, usually the keyboard.
state machine, state machines :: A system that's always in one of a few states and follows rules for changing between them.
statement, statements :: A piece of code that does something and produces no value.
static dispatch :: The compiler knows which function is called, so it can inline it.
static lifetime :: `'static`: valid for the whole run of the program.
status code, status codes :: The number in an HTTP answer: 200 is fine, 404 is not found.
store buffer, store buffers :: A small queue in each core where writes wait before others see them.
string literal, string literals :: Text in quotes in the source. It's stored in the program itself.
struct, structs :: A type with named fields.
Sync trait :: Marks types that several threads may use through shared references.
syntax tree, syntax trees :: Source code as a tree, with operators above their operands.
TCP :: A network connection that delivers bytes reliably and in order.
test double, test doubles :: A stand-in for a real service in a test.
thread pool, thread pools :: A fixed group of threads that take jobs from a queue.
thread, threads :: A line of execution within a process. Threads share the memory.
token, tokens :: The smallest meaningful piece of source text: a word, a number, a sign.
tombstone :: A record that says "this key was deleted".
trait bound, trait bounds :: The condition `T: Trait` on a generic type.
trait object, trait objects :: `dyn Trait`: a value of any type that implements the trait, used through a pointer.
trait, traits :: A set of methods that a type can offer.
transmute :: Reading the bits of one type as another. Rarely the right tool.
trie :: A tree in which each edge is a letter, so that words share their beginnings.
tuple, tuples :: A few values of different types grouped together: `(1, "a")`.
turbofish :: The syntax `::<T>` for stating a generic type by hand.
two's complement :: The usual way to store negative integers.
type inference :: The compiler works out a type that you didn't write.
typestate :: Representing the state of an object by its type, so that wrong steps don't compile.
undefined behaviour :: A broken rule after which anything may happen. Safe Rust can't cause it.
union-find :: A structure that quickly answers whether two items belong to the same group.
unit test, unit tests :: A test of a small part, next to its code.
Unix time :: Seconds since the start of 1970, in UTC.
unsafe :: Marks code in which you, not the compiler, guarantee certain rules.
UnsafeCell :: The only legal way to change data behind a shared reference. All other cells are built on it.
unwinding :: Going back through the stack after a panic and running destructors.
unwrap, unwrapping :: Taking the value out of an `Option` or `Result`, with a panic if there's none.
use after free, use-after-free :: Using memory that has been given back. One of the most dangerous bugs in C.
UTF-8 :: The usual encoding of text. A character takes one to four bytes.
variance :: Which lifetimes may stand in for which others.
variant, variants :: One of the alternatives of an enum.
vector, vectors :: `Vec<T>`: a list that can grow.
virtual machine :: A processor made of software.
virtual memory :: Every process sees its own addresses, which the processor translates.
visibility :: Who may use a name: only this module, the crate, or everybody.
visitor pattern :: Separates walking through a structure from what's done at each node.
volatile :: A memory access that the compiler must carry out exactly as written.
vtable :: A table of function pointers behind a trait object.
waker :: Tells the executor that a task is worth polling again.
weak reference :: A pointer that doesn't keep its target alive: `Weak`.
WebAssembly :: A portable code format that runs in browsers.
zero-cost abstraction, zero-cost abstractions :: Convenience in the source that costs nothing in the compiled program.
