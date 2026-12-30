//! What compilers write seldom and naga does not take as it stands, and what has to be said about a shader.

use std::collections::HashSet;

use crate::ir::*;

/// Numbers of a width WGSL has none of, by the name a developer knows.
pub fn widths(m: &Module) -> Result<(), String> {
    let wide = m.all(TYPE_INT, 3).map(|t| (t.args[1], "integers", "shaderInt")).chain(m.all(TYPE_FLOAT, 2).map(|t| (t.args[1], "floats", "shaderFloat")));
    for (bits, what, feature) in wide {
        if matches!(bits, 8 | 16 | 64) {
            return Err(format!("{bits}-bit {what} ({feature}{bits}): the device offers none"));
        }
    }
    Ok(())
}

/// OpDecorationGroup, a set of decorations given to several ids at once, is written out on each: naga has no
/// word for it.
pub fn decoration_groups(m: &mut Module) {
    let groups: HashSet<u32> = m.code.iter().filter(|i| i.op == 73).filter_map(|i| i.args.first().copied()).collect();
    if groups.is_empty() {
        return;
    }
    let of = |group: u32| m.code.iter().filter(move |d| d.op == DECORATE && d.args.first() == Some(&group));
    let mut given = Vec::new();
    for use_ in m.code.iter().filter(|i| i.op == 74) {
        for &target in &use_.args[1..] {
            for d in of(use_.args[0]) {
                let mut d = d.clone();
                d.args[0] = target;
                given.push(d);
            }
        }
    }
    for use_ in m.code.iter().filter(|i| i.op == 75) {
        for pair in use_.args[1..].chunks_exact(2) {
            for d in of(use_.args[0]) {
                let mut args = vec![pair[0], pair[1]];
                args.extend(&d.args[1..]);
                given.push(Inst { op: 72, args });
            }
        }
    }
    m.code.retain(|i| !(matches!(i.op, 73..=75) || i.op == DECORATE && i.args.first().is_some_and(|t| groups.contains(t))));
    let at = m.code.iter().position(|i| matches!(i.op, DECORATE | 72)).unwrap_or_else(|| m.code.iter().position(|i| matches!(i.op, 19..=39)).unwrap_or(0));
    m.code.splice(at..at, given);
}

/// What is translated and yet not as Vulkan has it, to be said once: WebGPU compares a depth texture at its first
/// level only, so textureLod and textureGrad of a shadow sampler read that one.
pub fn warnings(m: &Module) -> Vec<&'static str> {
    let constants = m.constants();
    // OpImageSampleDrefExplicitLod and its Proj form: the operands after the mask are a Lod (2) or a Grad (4).
    let other = m.code.iter().any(|i| matches!(i.op, 90 | 92) && i.args.len() > 6 && (i.args[5] & 4 != 0 || constants.get(&i.args[6]) != Some(&0)));
    other.then_some("textureLod or textureGrad of a shadow sampler reads the first level: WebGPU compares no other").into_iter().collect()
}
