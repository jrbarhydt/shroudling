//! Prints a scan of an Enshrouded folder as JSON: `cargo run --example scan -- <game folder>`
fn main() {
    let dir = std::env::args().nth(1).expect("usage: scan <game folder>");
    let report = shroudling_core::scan(std::path::Path::new(&dir));
    println!("{}", serde_json::to_string_pretty(&report).unwrap());
}
