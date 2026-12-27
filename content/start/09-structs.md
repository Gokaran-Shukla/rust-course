---
title: Building your own things
time: 15 min
idea: A struct puts values together that belong together. impl teaches it to do something.
---
A cat has a name, an age and a weight. Three separate names in the program would soon get mixed up. So build your own type:

```rust
struct Cat {
    name: String,
    age: u32,
    weight: f64,
}

fn main() {
    let tom = Cat { name: String::from("Tom"), age: 3, weight: 4.2 };
    println!("{} is {} years old and weighs {} kg", tom.name, tom.age, tom.weight);
}
```

`struct` is the form, `tom` is one filled-in copy of it. The dot opens a drawer.

## Teaching it something

```rust
struct Cat {
    name: String,
    weight: f64,
}

impl Cat {
    fn new(name: &str) -> Cat {               // makes a new cat
        Cat { name: name.to_string(), weight: 4.0 }
    }
    fn eat(&mut self, kg: f64) {              // changes this cat
        self.weight += kg;
    }
    fn is_heavy(&self) -> bool {              // only looks
        self.weight > 5.0
    }
}

fn main() {
    let mut tom = Cat::new("Tom");
    tom.eat(0.7);
    tom.eat(0.6);
    println!("{} weighs {:.1} kg. Too heavy? {}", tom.name, tom.weight, tom.is_heavy());
}
```

Functions inside `impl` are called **methods**. `self` is the cat in question. Look at the three kinds, you know them from lessons 7 and 8:

| Written | Meaning |
|---|---|
| `&self` | look at me |
| `&mut self` | change me |
| `self` | take me away (rare) |

:::tip Print whole structs
Write `#[derive(Debug)]` above a struct, and `println!("{tom:?}")` shows all its contents. Very useful when looking for a mistake.
:::

:::quiz single
A method should count how often a door was opened, and store it in the door. How does it begin?
- [ ] `fn open(&self)`
- [x] `fn open(&mut self)`
- [ ] `fn open(self)`
- [ ] `fn open()`
> It changes something inside: `&mut self`.
:::

:::exercise A savings account
Complete `Account`: `deposit` adds money; `withdraw` takes it out only if there's enough, and says whether it worked.
```rust starter
struct Account {
    balance: i32,
}

impl Account {
    fn deposit(&mut self, amount: i32) {
    }
    fn withdraw(&mut self, amount: i32) -> bool {
        self.balance -= amount;
        true
    }
}
```
```rust solution
struct Account {
    balance: i32,
}

impl Account {
    fn deposit(&mut self, amount: i32) {
        self.balance += amount;
    }
    fn withdraw(&mut self, amount: i32) -> bool {
        if amount > self.balance {
            return false;
        }
        self.balance -= amount;
        true
    }
}
```
```rust tests
fn main() {
    let mut a = Account { balance: 100 };
    a.deposit(50);
    check_eq!(a.balance, 150);
    check!(a.withdraw(120));
    check_eq!(a.balance, 30);
    check!(!a.withdraw(31));
    check_eq!(a.balance, 30);
    check!(a.withdraw(30));
    cm::done();
}
```
- **L6–L8** `&mut self`, because the balance changes.
- **L10–L12** First test, then act. `return false` leaves at once, and nothing has been touched.
- **L13–L14** Enough money: subtract, and report success.
:::
