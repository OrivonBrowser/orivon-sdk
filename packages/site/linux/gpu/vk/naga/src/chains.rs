//! naga keeps a value used outside the block that made it in a local variable, which a pointer cannot be in.
//! Optimising compilers (DXC, spirv-opt) make one access chain and use it from several blocks: each such block
//! gets a chain of its own.

use std::collections::HashMap;

use crate::ir::*;

const ARRAY_LENGTH: u16 = 68;
const LABEL: u16 = 248;
const ATOMIC_LOAD: u16 = 227;
const ATOMIC_STORE: u16 = 228;

/// Where in its operands an instruction takes a pointer.
fn pointers(i: &Inst) -> std::ops::Range<usize> {
    let at = match i.op {
        STORE | ATOMIC_STORE => return 0..1,
        COPY_MEMORY => return 0..2,
        FUNCTION_CALL => return 3..i.args.len(),
        LOAD | ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN | ARRAY_LENGTH | ATOMIC_LOAD => 2,
        229..=242 => 2,
        _ => return 0..0,
    };
    at..at + 1
}

pub fn apply(m: &mut Module) {
    let body = m.code.split_off(m.functions_at());
    let mut made: HashMap<u32, (Inst, u32)> = HashMap::new();
    let mut here: HashMap<u32, u32> = HashMap::new();
    let mut block = 0;
    for i in body {
        if i.op == LABEL {
            block = i.args[0];
            here.clear();
        }
        let mut i = i;
        for at in pointers(&i) {
            if let Some(&id) = i.args.get(at) {
                i.args[at] = local(m, &made, &mut here, block, id);
            }
        }
        if matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.len() >= 3 {
            made.insert(i.args[1], (i.clone(), block));
        }
        m.code.push(i);
    }
}

/// The chain `id` as this block has it, written here if it was made in another.
fn local(m: &mut Module, made: &HashMap<u32, (Inst, u32)>, here: &mut HashMap<u32, u32>, block: u32, id: u32) -> u32 {
    let Some((chain, of)) = made.get(&id) else { return id };
    if *of == block {
        return id;
    }
    if let Some(&copy) = here.get(&id) {
        return copy;
    }
    let mut chain = chain.clone();
    chain.args[2] = local(m, made, here, block, chain.args[2]);
    let copy = m.fresh();
    chain.args[1] = copy;
    here.insert(id, copy);
    m.code.push(chain);
    copy
}
