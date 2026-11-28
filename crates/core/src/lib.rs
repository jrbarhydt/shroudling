//! Shroudling's core: reads an Enshrouded folder and works out which mod loaders and mods are in it.

pub mod fingerprint;
pub mod scan;
pub mod steam;

pub use scan::{Report, scan};
