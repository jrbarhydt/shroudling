//! Shroudling's core: reads an Enshrouded folder, works out which mod loaders and mods are in it,
//! and installs, updates and removes loaders with backups and undo.

pub mod changes;
pub mod fingerprint;
pub mod fixes;
pub mod github;
pub mod install;
pub mod kiln;
pub mod scan;
pub mod steam;

pub use scan::{Report, scan};
