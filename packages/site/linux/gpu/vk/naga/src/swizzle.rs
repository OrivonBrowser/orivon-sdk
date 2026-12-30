//! An image view's component swizzle, applied to what the shader reads from the texture at that binding.

use std::collections::HashMap;

use crate::ir::*;

/// (set, binding as bound in WGSL) to four 3-bit sources, red first: 0 to 3 a channel, 4 zero, 5 one.
pub type Swizzles = HashMap<(u32, u32), u32>;

pub fn apply(m: &mut Module, swizzles: &Swizzles) -> Result<(), String> {
    if swizzles.is_empty() {
        return Ok(());
    }
    let variables: HashMap<u32, u32> = m
        .all(VARIABLE, 3)
        .filter_map(|i| {
            let at = (m.decoration(i.args[1], DEC_DESCRIPTOR_SET)?, m.decoration(i.args[1], DEC_BINDING)?);
            swizzles.get(&at).map(|s| (i.args[1], *s))
        })
        .collect();
    let vectors: HashMap<u32, u32> =
        m.all(TYPE_VECTOR, 3).filter(|i| i.args[2] == 4).map(|i| (i.args[0], i.args[1])).collect();
    let floats: Vec<u32> = m.all(TYPE_FLOAT, 2).map(|i| i.args[0]).collect();
    // The constants first: declaring one moves the instructions that follow.
    let mut both: HashMap<u32, u32> = HashMap::new(); // result type -> (0, 1, 0, 1) of it
    for (ty, component) in &vectors {
        let one = if floats.contains(component) { 0x3f80_0000 } else { 1 };
        let used = m.code.iter().any(|i| matches!(i.op, SAMPLE_IMPLICIT | SAMPLE_EXPLICIT | IMAGE_FETCH) && i.args.first() == Some(ty));
        if used && !variables.is_empty() {
            let zero = m.declare(CONSTANT, &[*component, 0], 1);
            let one = m.declare(CONSTANT, &[*component, one], 1);
            both.insert(*ty, m.declare(CONSTANT_COMPOSITE, &[*ty, zero, one, zero, one], 1));
        }
    }
    // What a gather of a swizzled view is written with: the channel to gather as a constant of the program's type,
    // or four zeros or ones where the swizzle gives no channel.
    let numbers = m.constants();
    let gathers: Vec<(u32, u32)> =
        m.code.iter().filter(|i| i.op == IMAGE_GATHER && i.args.len() >= 5).map(|i| (i.args[0], i.args[4])).collect();
    let mut channels: HashMap<u32, [u32; 4]> = HashMap::new(); // the component's constant -> constants 0 to 3 of its type
    let mut flat: HashMap<u32, [u32; 2]> = HashMap::new(); // result type -> four zeros, four ones
    for (ty, which) in gathers {
        let Some(kind) = m.all(CONSTANT, 3).find(|c| c.args[1] == which).map(|c| c.args[0]) else { continue };
        let four = [0, 1, 2, 3].map(|k| m.declare(CONSTANT, &[kind, k], 1));
        channels.insert(which, four);
        let Some(&component) = vectors.get(&ty) else { continue };
        let one = if floats.contains(&component) { 0x3f80_0000 } else { 1 };
        let both = [0, one].map(|bits| {
            let part = m.declare(CONSTANT, &[component, bits], 1);
            m.declare(CONSTANT_COMPOSITE, &[ty, part, part, part, part], 1)
        });
        flat.insert(ty, both);
    }
    let mut loaded: HashMap<u32, u32> = HashMap::new(); // value -> swizzle
    let mut out = Vec::with_capacity(m.code.len() + 8);
    for mut i in std::mem::take(&mut m.code) {
        match i.op {
            LOAD if i.args.len() >= 3 => {
                if let Some(s) = variables.get(&i.args[2]) {
                    loaded.insert(i.args[1], *s);
                }
            }
            SAMPLED_IMAGE | IMAGE | COPY_OBJECT if i.args.len() >= 3 => {
                if let Some(s) = loaded.get(&i.args[2]).copied() {
                    loaded.insert(i.args[1], s);
                }
            }
            SAMPLE_IMPLICIT | SAMPLE_EXPLICIT | IMAGE_FETCH if i.args.len() >= 4 => {
                let (ty, result) = (i.args[0], i.args[1]);
                if let (Some(swizzle), Some(constant)) = (loaded.get(&i.args[2]).copied(), both.get(&ty).copied()) {
                    let raw = m.fresh();
                    i.args[1] = raw;
                    out.push(i);
                    let mut args = vec![ty, result, raw, constant];
                    args.extend((0..4).map(|k| (swizzle >> (3 * k)) & 7));
                    out.push(Inst { op: VECTOR_SHUFFLE, args });
                    continue;
                }
            }
            IMAGE_GATHER if i.args.len() >= 4 && loaded.contains_key(&i.args[2]) => {
                let swizzle = loaded.get(&i.args[2]).copied().unwrap_or(0);
                let which = i.args.get(4).and_then(|c| Some((numbers.get(c).copied()?, channels.get(c)?, flat.get(&i.args[0])?)));
                let Some((component, four, both)) = which.filter(|w| w.0 < 4) else {
                    return Err("a gather from a swizzled image view".into());
                };
                let from = (swizzle >> (3 * component)) & 7;
                if from >= 4 {
                    out.push(Inst { op: COPY_OBJECT, args: vec![i.args[0], i.args[1], both[usize::from(from == 5)]] });
                    continue;
                }
                i.args[4] = four[from as usize];
            }
            _ => {}
        }
        out.push(i);
    }
    m.code = out;
    Ok(())
}
