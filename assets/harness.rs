// ---------------- Rust Mastery test harness ----------------
#[allow(dead_code)]
mod cm {
    use std::cell::Cell;
    thread_local! {
        static PASS: Cell<u32> = const { Cell::new(0) };
        static FAIL: Cell<u32> = const { Cell::new(0) };
    }
    pub fn report(ok: bool, expr: &str, msg: String) {
        let expr = expr.replace('\n', " ");
        if ok {
            PASS.with(|c| c.set(c.get() + 1));
            println!("\n@@CM:PASS@@{expr}");
        } else {
            FAIL.with(|c| c.set(c.get() + 1));
            println!("\n@@CM:FAIL@@{expr}@@{}", msg.replace('\n', " "));
        }
    }
    pub fn quiet_panics() {
        std::panic::set_hook(Box::new(|info| {
            let msg = info.payload().downcast_ref::<&str>().map(|s| s.to_string())
                .or_else(|| info.payload().downcast_ref::<String>().cloned())
                .unwrap_or_else(|| "panic".into());
            eprintln!("panic: {msg}");
        }));
    }
    pub fn panic_text(e: &(dyn std::any::Any + Send)) -> String {
        e.downcast_ref::<&str>().map(|s| s.to_string())
            .or_else(|| e.downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "panic".into())
    }
    pub fn done() {
        let p = PASS.with(|c| c.get());
        let f = FAIL.with(|c| c.get());
        println!("\n@@CM:END@@{p}/{}", p + f);
        if f > 0 { std::process::exit(1); }
    }
}
#[allow(unused_macros)]
macro_rules! check {
    ($c:expr) => {{
        cm::quiet_panics();
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| $c));
        match r {
            Ok(v) => cm::report(v, stringify!($c), "condition is false".to_string()),
            Err(e) => cm::report(false, stringify!($c), format!("panicked: {}", cm::panic_text(&*e))),
        }
    }};
}
#[allow(unused_macros)]
macro_rules! check_eq {
    ($a:expr, $b:expr) => {{
        cm::quiet_panics();
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| match (&$a, &$b) {
            (a_, b_) => (*a_ == *b_, format!("got {:?}, expected {:?}", a_, b_)),
        }));
        let name = concat!(stringify!($a), " == ", stringify!($b));
        match r {
            Ok((ok, msg)) => cm::report(ok, name, msg),
            Err(e) => cm::report(false, name, format!("panicked: {}", cm::panic_text(&*e))),
        }
    }};
}
#[allow(unused_macros)]
macro_rules! check_approx {
    ($a:expr, $b:expr, $tol:expr) => {{
        cm::quiet_panics();
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| ($a as f64, $b as f64)));
        let name = concat!(stringify!($a), " ≈ ", stringify!($b));
        match r {
            Ok((a_, b_)) => cm::report((a_ - b_).abs() <= $tol, name, format!("got {a_}, expected {b_}")),
            Err(e) => cm::report(false, name, format!("panicked: {}", cm::panic_text(&*e))),
        }
    }};
}
#[allow(unused_macros)]
macro_rules! check_panics {
    ($e:expr) => {{
        cm::quiet_panics();
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| { let _ = $e; }));
        cm::report(r.is_err(), concat!(stringify!($e), " panics"), "it did not panic".to_string());
    }};
}
// ---------------- end of harness ----------------
