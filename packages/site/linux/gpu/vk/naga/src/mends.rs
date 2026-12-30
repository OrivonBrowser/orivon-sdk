//! What naga's SPIR-V front end reads wrongly, panics on or loses, put right or refused by name before it
//! sees it.

use std::collections::{HashMap, HashSet};

use crate::emit::*;
use crate::ir::*;

const QUERY_SAMPLES: u16 = 107;
const COMPOSITE_EXTRACT: u16 = 81;
const LABEL: u16 = 248;
const BRANCH: u16 = 249;
const BRANCH_CONDITIONAL: u16 = 250;
const SWITCH: u16 = 251;
const SELECTION_MERGE: u16 = 247;
const TYPE_SAMPLER: u16 = 26;

/// naga looks up the coordinate type of an arrayed image without its layer, and panics where the program never
/// declared it.
pub fn arrayed_coordinates(m: &mut Module) {
    if !m.all(TYPE_IMAGE, 7).any(|i| i.args[4] == 1) {
        return;
    }
    let float = m.declare(TYPE_FLOAT, &[32], 0);
    let int = m.declare(TYPE_INT, &[32, 1], 0);
    let uint = m.declare(TYPE_INT, &[32, 0], 0);
    for scalar in [float, int, uint] {
        for n in [2, 3] {
            m.declare(TYPE_VECTOR, &[scalar, n], 0);
        }
    }
}

/// naga answers the size of an arrayed image without its layers. The layers are asked for as the samples of an
/// image that has none, which `layer_count` turns back into what was meant.
pub fn size_with_layers(e: &mut Emit, i: &Inst) -> bool {
    let (kind, id, image) = (i.args[0], i.args[1], i.args[2]);
    let Some(found) = e.of(image).ok().and_then(|t| e.declared(t)).filter(|t| t.op == TYPE_IMAGE && t.args[4] == 1 && t.args[5] == 0) else {
        return false;
    };
    let across = if found.args[2] == 0 { 1 } else { 2 };
    let Ok(s) = e.shape(kind) else { return false };
    if s.n != across + 1 {
        return false;
    }
    let short = e.vector(s.scalar, across);
    let mut operands = vec![image];
    operands.extend(&i.args[3..]);
    let size = e.op(i.op, short, &operands);
    let layers = e.op(QUERY_SAMPLES, s.scalar, &[image]);
    e.op_as(COMPOSITE_CONSTRUCT, kind, id, &[size, layers]);
    true
}

/// WGSL has no atomic component of a vector, and naga panics on one.
pub fn atomics_on_vectors(m: &Module, types: &HashMap<u32, u32>) -> Result<(), String> {
    let pointees: HashMap<u32, u32> = m.all(TYPE_POINTER, 3).map(|p| (p.args[0], p.args[2])).collect();
    let vectors: HashSet<u32> = m.all(TYPE_VECTOR, 3).map(|v| v.args[0]).collect();
    let structs: HashMap<u32, &[u32]> = m.all(TYPE_STRUCT, 1).map(|t| (t.args[0], &t.args[1..])).collect();
    let arrays: HashMap<u32, u32> = m.code.iter().filter(|i| matches!(i.op, TYPE_ARRAY | 29) && i.args.len() >= 2).map(|i| (i.args[0], i.args[1])).collect();
    let constants = m.constants();
    let in_vector = |pointer: u32| {
        let Some(chain) = m.code.iter().find(|i| matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.get(1) == Some(&pointer)) else { return false };
        let Some(mut at) = types.get(&chain.args[2]).and_then(|p| pointees.get(p)).copied() else { return false };
        for index in &chain.args[3..] {
            if vectors.contains(&at) {
                return true;
            }
            let next = structs.get(&at).and_then(|members| members.get(*constants.get(index)? as usize)).or_else(|| arrays.get(&at));
            match next {
                Some(&next) => at = next,
                None => return false,
            }
        }
        false
    };
    // OpAtomicLoad to OpAtomicXor; the pointer follows the type and the result, but for OpAtomicStore.
    let bad = m.code.iter().any(|i| matches!(i.op, 227 | 229..=242) && i.args.get(2).is_some_and(|&p| in_vector(p)) || i.op == 228 && i.args.first().is_some_and(|&p| in_vector(p)));
    if bad {
        return Err("an atomic operation on one component of a vector: WGSL has atomic numbers only".into());
    }
    Ok(())
}

/// naga compares floats only as "ordered": every answer for a NaN is no, also where SPIR-V says yes.
pub fn unordered(e: &mut Emit, i: &Inst) -> bool {
    let (kind, id, x, y) = (i.args[0], i.args[1], i.args[2], i.args[3]);
    // OpFUnordEqual 181, OpFOrdNotEqual 182, OpFUnordNotEqual 183 and the unordered order comparisons.
    let opposite = match i.op {
        183 => 180,
        185 => 190,
        187 => 188,
        189 => 186,
        191 => 184,
        182 | 181 => {
            let less = e.op(184, kind, &[x, y]);
            let more = e.op(186, kind, &[x, y]);
            // Either, written as a choice: OpLogicalOr takes no vectors in WGSL.
            if i.op == 182 {
                e.op_as(SELECT, kind, id, &[less, less, more]);
            } else {
                let either = e.op(SELECT, kind, &[less, less, more]);
                e.op_as(168, kind, id, &[either]);
            }
            return true;
        }
        _ => return false,
    };
    let ordered = e.op(opposite, kind, &[x, y]);
    e.op_as(168, kind, id, &[ordered]);
    true
}

/// naga drops the offset of a texelFetch: it is added to the coordinate here.
pub fn fetch_offset(e: &mut Emit, i: &Inst) -> Result<bool, String> {
    let mask = i.args[4];
    if mask & 0x18 == 0 {
        return Ok(false);
    }
    // The ids follow in the order of their bits: Bias, Lod, Grad (two), ConstOffset, Offset.
    let at = 5 + usize::from(mask & 2 != 0);
    let Some(&offset) = i.args.get(at) else { return Ok(false) };
    let coordinate = i.args[3];
    let (ct, ot) = (e.of(coordinate)?, e.of(offset)?);
    let (c, o) = (e.shape(ct)?, e.shape(ot)?);
    let offsets: Vec<u32> = (0..c.n)
        .map(|k| match k < o.n {
            false => e.splat(c.scalar, 0, 1),
            true => {
                let part = if o.n == 1 { offset } else { e.op(COMPOSITE_EXTRACT, o.scalar, &[offset, k]) };
                e.op(BITCAST, c.scalar, &[part])
            }
        })
        .collect();
    let wide = if c.n == 1 { offsets[0] } else { e.op(COMPOSITE_CONSTRUCT, ct, &offsets) };
    let moved = e.op(128, ct, &[coordinate, wide]);
    let mut args = i.args.clone();
    args[3] = moved;
    args[4] = mask & !0x18;
    args.remove(at);
    e.out.push(Inst { op: i.op, args });
    Ok(true)
}

/// naga puts a switch's default case last. A label that shares the default's body is left out, or naga gives the
/// body to the default alone and another to the label. A default that runs on into a case, or a case that runs on
/// into the default with another case after it, would silently run another's body: refused by name.
pub fn default_falls(m: &mut Module) -> Result<(), String> {
    for i in &mut m.code {
        if i.op == SWITCH && i.args.len() >= 4 {
            let default = i.args[1];
            let kept: Vec<u32> = i.args[2..].chunks_exact(2).filter(|c| c[1] != default).flatten().copied().collect();
            i.args.truncate(2);
            i.args.extend(kept);
        }
    }
    for (at, i) in m.code.iter().enumerate() {
        if i.op != SWITCH || i.args.len() < 4 {
            continue;
        }
        let default = i.args[1];
        let cases: HashSet<u32> = i.args[2..].chunks_exact(2).map(|c| c[1]).collect();
        let merge = m.code[..at].iter().rev().find(|x| x.op == SELECTION_MERGE).map(|x| x.args[0]);
        if merge == Some(default) {
            continue;
        }
        let Some(start) = m.code.iter().position(|x| x.op == LABEL && x.args[0] == default) else { continue };
        let goes = |x: &Inst, to: &dyn Fn(u32) -> bool| match x.op {
            BRANCH => to(x.args[0]),
            BRANCH_CONDITIONAL => to(x.args[1]) || to(x.args[2]),
            _ => false,
        };
        // The default's blocks stand together, up to the next case or the switch's end.
        let out = m.code[start + 1..]
            .iter()
            .take_while(|x| !(x.op == LABEL && (cases.contains(&x.args[0]) || merge == Some(x.args[0]))))
            .any(|x| goes(x, &|l| cases.contains(&l)));
        if out {
            return Err("a switch whose default case falls through into a case after it: put default last".into());
        }
        // A case that runs on into the default runs on into what naga puts before it: the last of the targets.
        let last = i.args[2..].chunks_exact(2).last().map(|c| c[1]);
        let mut owner = None;
        for x in m.code[at + 1..].iter().take_while(|x| !(x.op == LABEL && merge == Some(x.args[0]))) {
            if x.op == LABEL && (cases.contains(&x.args[0]) || x.args[0] == default) {
                owner = Some(x.args[0]);
            } else if owner != last && owner.is_some_and(|o| cases.contains(&o)) && goes(x, &|l| l == default) {
                return Err("a switch whose case falls through into default while another case follows it: put default last".into());
            }
        }
    }
    Ok(())
}

/// naga's answer for OpSMod of vectors does not type check: the remainder with the divisor's sign, spelled out.
pub fn signed_mod(e: &mut Emit, i: &Inst) -> Result<bool, String> {
    let (kind, id, x, y) = (i.args[0], i.args[1], i.args[2], i.args[3]);
    let s = e.shape(kind)?;
    if s.n == 1 {
        return Ok(false);
    }
    let boolean = e.boolean(s.n);
    let zero = e.splat(s.scalar, 0, s.n);
    let rest = e.op(138, kind, &[x, y]);
    let some = e.op(171, boolean, &[rest, zero]);
    let signs = e.op(198, kind, &[rest, y]);
    let differ = e.op(177, boolean, &[signs, zero]);
    // Both: a choice, since OpLogicalAnd takes no vectors in WGSL.
    let turn = e.op(SELECT, boolean, &[some, differ, some]);
    let by = e.op(SELECT, kind, &[turn, y, zero]);
    e.op_as(128, kind, id, &[rest, by]);
    Ok(true)
}

/// Built-in inputs WGSL has not, by the name a developer knows.
pub fn builtins(m: &Module) -> Result<(), String> {
    for d in m.code.iter().filter(|i| matches!(i.op, DECORATE | 72)) {
        let at = usize::from(d.op == 72) + 1;
        if d.args.get(at) != Some(&DEC_BUILTIN) {
            continue;
        }
        match d.args.get(at + 1) {
            Some(19) => return Err("gl_SamplePosition: WGSL tells a shader which sample it is (gl_SampleID), not where".into()),
            Some(4426) => return Err("gl_DrawID: WGSL does not number the draws of an indirect draw".into()),
            Some(23) => return Err("gl_HelperInvocation: WGSL cannot tell a helper invocation from another".into()),
            Some(36 | 40 | 41 | 4416..=4420) => return Err("a subgroup built-in: the device offers no subgroup operations".into()),
            Some(4440) => return Err("gl_ViewIndex (multiview): the device draws one view".into()),
            _ => {}
        }
    }
    Ok(())
}

/// HLSL gives a texture and its sampler one binding, which Vulkan joins into a combined descriptor: the sampler
/// takes the second half of it, as one split from a combined sampler does.
pub fn shared_bindings(m: &mut Module) {
    let types: HashMap<u32, u16> = m.code.iter().filter(|i| matches!(i.op, TYPE_IMAGE | TYPE_SAMPLER) && !i.args.is_empty()).map(|i| (i.args[0], i.op)).collect();
    let pointers: HashMap<u32, u16> = m.all(TYPE_POINTER, 3).filter_map(|p| types.get(&p.args[2]).map(|&op| (p.args[0], op))).collect();
    let at = |m: &Module, v: u32| Some((m.decoration(v, DEC_DESCRIPTOR_SET)?, m.decoration(v, DEC_BINDING)?));
    let of = |m: &Module, kind: u16| -> Vec<u32> { m.all(VARIABLE, 3).filter(|v| pointers.get(&v.args[0]) == Some(&kind)).map(|v| v.args[1]).collect() };
    let images: HashSet<(u32, u32)> = of(m, TYPE_IMAGE).iter().filter_map(|&v| at(m, v)).collect();
    let samplers: HashSet<u32> = of(m, TYPE_SAMPLER).into_iter().filter(|&v| at(m, v).is_some_and(|b| images.contains(&b))).collect();
    for i in &mut m.code {
        if i.op == DECORATE && i.args.len() >= 3 && i.args[1] == DEC_BINDING && samplers.contains(&i.args[0]) {
            i.args[2] += 1;
        }
    }
}

/// gl_PointCoord: a WebGPU point is one pixel, so the one fragment of it is at its middle.
pub fn point_coord(m: &mut Module) {
    let marked: Vec<u32> = m.all(DECORATE, 3).filter(|d| d.args[1] == DEC_BUILTIN && d.args[2] == 16).map(|d| d.args[0]).collect();
    for var in marked {
        let Some(pointer) = m.all(VARIABLE, 3).find(|v| v.args[1] == var && v.args[2] == CLASS_INPUT).map(|v| v.args[0]) else { continue };
        let Some(vector) = m.all(TYPE_POINTER, 3).find(|p| p.args[0] == pointer).map(|p| p.args[2]) else { continue };
        let Some(float) = m.all(TYPE_VECTOR, 3).find(|v| v.args[0] == vector).map(|v| v.args[1]) else { continue };
        let half = m.declare(CONSTANT, &[float, 0.5f32.to_bits()], 1);
        let middle = m.declare(CONSTANT_COMPOSITE, &[vector, half, half], 1);
        let held = m.declare(TYPE_POINTER, &[6, vector], 0);
        let part = m.declare(TYPE_POINTER, &[6, float], 0);
        m.code.retain(|i| !(i.op == DECORATE && i.args.first() == Some(&var)) && !(i.op == VARIABLE && i.args.get(1) == Some(&var)));
        let end = m.functions_at();
        m.code.insert(end, inst(VARIABLE, &[held, var, 6, middle]));
        for i in &mut m.code {
            if matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.get(2) == Some(&var) {
                i.args[0] = part;
            }
        }
        m.interface(var, &[], false);
    }
}

/// An undefined integer is any integer, and naga takes it as 0: a divisor made of one, as a vector narrowed by
/// an optimiser is, would be refused for dividing by zero. In a divisor it is 1; elsewhere it stays 0, which
/// programs that never set a variable count on.
pub fn undefined_divisors(m: &mut Module) {
    let undefined: HashSet<u32> = m.all(1, 2).map(|i| i.args[1]).collect();
    if undefined.is_empty() {
        return;
    }
    // OpUDiv, OpSDiv, OpUMod, OpSRem, OpSMod
    let divisors: HashSet<u32> = m.code.iter().filter(|i| matches!(i.op, 134 | 135 | 137..=139) && i.args.len() == 4).map(|i| i.args[3]).collect();
    let types: HashMap<u32, u32> = m.all(1, 2).map(|i| (i.args[1], i.args[0])).collect();
    let mut at = 0;
    while at < m.code.len() {
        let i = &m.code[at];
        if i.op == COMPOSITE_CONSTRUCT && i.args.len() > 2 && divisors.contains(&i.args[1]) {
            for k in 2..m.code[at].args.len() {
                let part = m.code[at].args[k];
                if let Some(&kind) = types.get(&part) {
                    let end = m.functions_at();
                    let one = m.declare(CONSTANT, &[kind, 1], 1);
                    // Declared among the globals, which stand before: the list may have grown under us.
                    at += usize::from(m.functions_at() != end);
                    m.code[at].args[k] = one;
                }
            }
        }
        at += 1;
    }
}

/// naga keeps one type for two structs alike in all but their decorations, and so a uniform block with the
/// members of a storage block (BufferBlock, as SPIR-V 1.0 says it) was bound as storage and the card refused
/// it. Each storage block's struct gets a name of its own.
pub fn name_storage_blocks(m: &mut Module) {
    let blocks: HashSet<u32> = m.all(DECORATE, 2).filter(|d| d.args[1] == 3).map(|d| d.args[0]).collect();
    if blocks.is_empty() {
        return;
    }
    for id in blocks {
        name(m, id, "StorageBlock");
    }
}

/// Names a struct apart from every other, so that naga does not take two for one.
pub fn name(m: &mut Module, id: u32, what: &str) {
    m.code.retain(|i| !(i.op == NAME && i.args.first() == Some(&id)));
    // Names stand before the decorations.
    let at = m.code.iter().position(|i| matches!(i.op, DECORATE | 72)).unwrap_or(0);
    let mut text = format!("{what}{id}").into_bytes();
    text.resize(text.len() / 4 * 4 + 4, 0);
    let mut args = vec![id];
    args.extend(text.chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])));
    m.code.insert(at, Inst { op: NAME, args });
}

/// naga asks for the level of a fetch from an image that has levels; SPIR-V leaves out the first.
pub fn fetch_level(e: &mut Emit, i: &Inst) -> bool {
    let single = e.of(i.args[2]).ok().and_then(|t| e.declared(t)).is_some_and(|t| t.op == TYPE_IMAGE && t.args[5] == 0 && t.args[6] == 1);
    if !single {
        return false;
    }
    let int = e.m.declare(TYPE_INT, &[32, 1], 0);
    let zero = e.splat(int, 0, 1);
    let mut args = i.args.clone();
    args.truncate(4);
    args.extend([2, zero]);
    e.out.push(Inst { op: i.op, args });
    true
}
