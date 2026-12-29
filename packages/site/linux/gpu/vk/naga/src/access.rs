//! WGSL has no write-only storage buffer: what SPIR-V calls unreadable is bound to be read and written. Storage
//! images keep the word, which WGSL has for them.

use std::collections::HashSet;

use crate::ir::*;

const MEMBER_DECORATE: u16 = 72;
const NON_READABLE: u32 = 25;
const CLASS_UNIFORM: u32 = 2;
const CLASS_STORAGE_BUFFER: u32 = 12;

pub fn apply(m: &mut Module) {
    let buffers: HashSet<u32> = m
        .all(VARIABLE, 3)
        .filter(|i| matches!(i.args[2], CLASS_UNIFORM | CLASS_STORAGE_BUFFER))
        .map(|i| i.args[1])
        .collect();
    m.code.retain(|i| match i.op {
        DECORATE => !(i.args.len() >= 2 && i.args[1] == NON_READABLE && buffers.contains(&i.args[0])),
        MEMBER_DECORATE => !(i.args.len() >= 3 && i.args[2] == NON_READABLE),
        _ => true,
    });
}
