//! The layer of an arrayed image is the coordinate rounded to the nearest, as Vulkan has it. naga's SPIR-V front
//! end cuts it off instead, so a layer that arrives a hair under its number would read the one below.

use std::collections::HashMap;

use crate::ir::*;

const EXT_IMPORT: u16 = 11;
const EXT_INST: u16 = 12;
const FUNCTION_PARAMETER: u16 = 55;
const COMPOSITE_EXTRACT: u16 = 81;
const SAMPLE_DREF_IMPLICIT: u16 = 89;
const SAMPLE_DREF_EXPLICIT: u16 = 90;
const DREF_GATHER: u16 = 97;
const ROUND_EVEN: u32 = 2;

pub fn apply(m: &mut Module) {
    // Sampled image type -> coordinates before the layer (1D, 2D, cube).
    let images: HashMap<u32, u32> = m
        .all(TYPE_IMAGE, 7)
        .filter(|i| i.args[4] == 1)
        .filter_map(|i| {
            let dims = match i.args[2] {
                0 => 1,
                1 => 2,
                3 => 3,
                _ => return None,
            };
            Some((i.args[0], dims))
        })
        .collect();
    let sampled: HashMap<u32, u32> = m
        .all(TYPE_SAMPLED_IMAGE, 2)
        .filter_map(|i| images.get(&i.args[1]).map(|d| (i.args[0], *d)))
        .collect();
    if sampled.is_empty() {
        return;
    }
    let values: HashMap<u32, u32> = m
        .code
        .iter()
        .filter(|i| matches!(i.op, SAMPLED_IMAGE | LOAD | COPY_OBJECT | FUNCTION_PARAMETER) && i.args.len() >= 2)
        .filter_map(|i| sampled.get(&i.args[0]).map(|d| (i.args[1], *d)))
        .collect();
    let is_sample = |i: &Inst| {
        matches!(i.op, SAMPLE_IMPLICIT | SAMPLE_EXPLICIT | SAMPLE_DREF_IMPLICIT | SAMPLE_DREF_EXPLICIT | IMAGE_GATHER | DREF_GATHER)
            && i.args.len() >= 4
            && values.contains_key(&i.args[2])
    };
    if !m.code.iter().any(is_sample) {
        return;
    }
    // Types and the import first: declaring one moves the instructions that follow.
    let float = m.declare(TYPE_FLOAT, &[32], 0);
    let vectors: HashMap<u32, u32> = [2, 3, 4].iter().map(|&n| (n, m.declare(TYPE_VECTOR, &[float, n], 0))).collect();
    let name: Vec<u32> = b"GLSL.std.450\0\0\0\0".chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
    let found = m.all(EXT_IMPORT, 2).find(|i| i.args[1..] == name[..]).map(|i| i.args[0]);
    let glsl = match found {
        Some(id) => id,
        None => {
            let id = m.fresh();
            let mut args = vec![id];
            args.extend(&name);
            // Imports stand before the memory model (op 14).
            let at = m.code.iter().position(|i| i.op == 14).unwrap_or(0);
            m.code.insert(at, Inst { op: EXT_IMPORT, args });
            id
        }
    };
    let mut out = Vec::with_capacity(m.code.len() + 8);
    for mut i in std::mem::take(&mut m.code) {
        if is_sample(&i) {
            let dims = values[&i.args[2]];
            let coordinate = i.args[3];
            let mut parts = Vec::new();
            for k in 0..=dims {
                let part = m.fresh();
                out.push(inst(COMPOSITE_EXTRACT, &[float, part, coordinate, k]));
                parts.push(part);
            }
            let rounded = m.fresh();
            out.push(inst(EXT_INST, &[float, rounded, glsl, ROUND_EVEN, parts[dims as usize]]));
            parts[dims as usize] = rounded;
            let joined = m.fresh();
            let mut args = vec![vectors[&(dims + 1)], joined];
            args.extend(&parts);
            out.push(Inst { op: COMPOSITE_CONSTRUCT, args });
            i.args[3] = joined;
        }
        out.push(i);
    }
    m.code = out;
}
