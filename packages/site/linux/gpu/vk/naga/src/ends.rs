//! What happens as an entry point begins and where it returns: copies between the variables of a stage and private
//! ones, and the value an output has before anything is stored to it, which naga takes for zero.

use std::collections::{HashMap, HashSet};

use crate::ir::*;

const LABEL: u16 = 248;
const RETURN: u16 = 253;
pub const CLASS_OUTPUT: u32 = 3;

/// Writes `begin` after the first block's variables of each entry point and `end` before each of its returns. Both are
/// given the entry point's function, and the module without its code: only fresh ids can be had of it.
pub fn around(m: &mut Module, mut begin: impl FnMut(&mut Module, u32, &mut Vec<Inst>), mut end: impl FnMut(&mut Module, u32, &mut Vec<Inst>)) {
    let entries: HashSet<u32> = m.all(ENTRY_POINT, 3).map(|i| i.args[1]).collect();
    let mut out = Vec::with_capacity(m.code.len() + 64);
    let (mut inside, mut fresh) = (None, false);
    for i in std::mem::take(&mut m.code) {
        if i.op == FUNCTION {
            inside = i.args.get(1).copied().filter(|id| entries.contains(id));
            fresh = inside.is_some();
        }
        if let Some(entry) = inside {
            if fresh && !matches!(i.op, FUNCTION | LABEL | VARIABLE) {
                fresh = false;
                begin(m, entry, &mut out);
            }
            if i.op == RETURN {
                end(m, entry, &mut out);
            }
        }
        out.push(i);
    }
    m.code = out;
}

/// An output declared with a value has it where nothing is stored: a depth so written, for one, before a discard of
/// other fragments. The value is stored as the entry point begins.
pub fn initial_values(m: &mut Module) {
    let mut values: HashMap<u32, u32> = HashMap::new();
    for i in m.code.iter_mut().filter(|i| i.op == VARIABLE && i.args.len() == 4 && i.args[2] == CLASS_OUTPUT) {
        if let Some(value) = i.args.pop() {
            values.insert(i.args[1], value);
        }
    }
    if values.is_empty() {
        return;
    }
    // An entry point lists the outputs it has after its name: only those are stored to.
    let mut listed: HashMap<u32, Vec<Inst>> = HashMap::new();
    for i in m.all(ENTRY_POINT, 3) {
        let stores = i.args[2..].iter().filter_map(|v| values.get(v).map(|value| inst(STORE, &[*v, *value]))).collect();
        listed.insert(i.args[1], stores);
    }
    around(m, |_, entry, out| out.extend(listed.remove(&entry).unwrap_or_default()), |_, _, _| {});
}
