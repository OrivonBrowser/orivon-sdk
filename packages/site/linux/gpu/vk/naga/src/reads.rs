//! What a shader reads that WebGPU has no kind for: an input attachment is a texture read at the fragment's
//! own place, and a texel buffer a texture 4096 texels wide.

use std::collections::{HashMap, HashSet};

use crate::ir::*;

const DIM_2D: u32 = 1;
const DIM_BUFFER: u32 = 5;
const DIM_SUBPASS: u32 = 6;
const BUILTIN_FRAG_COORD: u32 = 15;
const LOD: u32 = 2;
const SAMPLE: u32 = 0x40;

pub fn rewrite(m: &mut Module) -> Result<(), String> {
    let mut attachments = HashSet::new();
    let mut buffers = HashSet::new();
    for i in &mut m.code {
        if i.op != TYPE_IMAGE || i.args.len() < 8 {
            continue;
        }
        match i.args[2] {
            DIM_SUBPASS => {
                (i.args[2], i.args[6], i.args[7]) = (DIM_2D, 1, 0);
                attachments.insert(i.args[0]);
            }
            DIM_BUFFER if i.args[6] == 1 => {
                (i.args[2], i.args[7]) = (DIM_2D, 0);
                buffers.insert(i.args[0]);
            }
            _ => {}
        }
    }
    if attachments.is_empty() && buffers.is_empty() {
        return Ok(());
    }
    // InputAttachment, SampledBuffer.
    m.code.retain(|i| !(i.op == CAPABILITY && matches!(i.args.first(), Some(40 | 46))));
    m.code.retain(|i| !(i.op == DECORATE && i.args.get(1) == Some(&DEC_INPUT_ATTACHMENT)));
    combined_buffers(m, &buffers);

    let float = m.declare(TYPE_FLOAT, &[32], 0);
    let int = m.declare(TYPE_INT, &[32, 1], 0);
    let vec2 = m.declare(TYPE_VECTOR, &[float, 2], 0);
    let vec4 = m.declare(TYPE_VECTOR, &[float, 4], 0);
    let ivec2 = m.declare(TYPE_VECTOR, &[int, 2], 0);
    let zero = m.declare(CONSTANT, &[int, 0], 1);
    let low = m.declare(CONSTANT, &[int, 4095], 1);
    let shift = m.declare(CONSTANT, &[int, 12], 1);
    let coord = (!attachments.is_empty()).then(|| fragment_coordinate(m, vec4));

    let mut kinds: HashMap<u32, bool> = HashMap::new(); // loaded image -> attachment
    let mut out = Vec::with_capacity(m.code.len() + 16);
    for mut i in std::mem::take(&mut m.code) {
        match i.op {
            LOAD if i.args.len() >= 3 && (attachments.contains(&i.args[0]) || buffers.contains(&i.args[0])) => {
                kinds.insert(i.args[1], attachments.contains(&i.args[0]));
            }
            COPY_OBJECT | IMAGE if i.args.len() >= 3 => {
                if let Some(kind) = kinds.get(&i.args[2]).copied() {
                    kinds.insert(i.args[1], kind);
                }
            }
            IMAGE_READ if i.args.len() >= 4 && kinds.get(&i.args[2]) == Some(&true) => {
                let var = coord.ok_or("no fragment coordinate")?;
                let (at, xy, whole) = (m.fresh(), m.fresh(), m.fresh());
                out.push(inst(LOAD, &[vec4, at, var]));
                out.push(inst(VECTOR_SHUFFLE, &[vec2, xy, at, at, 0, 1]));
                out.push(inst(CONVERT_F_TO_S, &[ivec2, whole, xy]));
                // A multisampled attachment is read at the sample the shader names.
                let which = if i.args.get(4).is_some_and(|mask| mask & SAMPLE != 0) { [SAMPLE, i.args[5]] } else { [LOD, zero] };
                i = inst(IMAGE_FETCH, &[i.args[0], i.args[1], i.args[2], whole, which[0], which[1]]);
            }
            IMAGE_FETCH if i.args.len() >= 4 && kinds.get(&i.args[2]) == Some(&false) => {
                let (x, y, both) = (m.fresh(), m.fresh(), m.fresh());
                out.push(inst(BITWISE_AND, &[int, x, i.args[3], low]));
                out.push(inst(SHIFT_RIGHT, &[int, y, i.args[3], shift]));
                out.push(inst(COMPOSITE_CONSTRUCT, &[ivec2, both, x, y]));
                i = inst(IMAGE_FETCH, &[i.args[0], i.args[1], i.args[2], both, LOD, zero]);
            }
            QUERY_SIZE if i.args.len() >= 3 && kinds.get(&i.args[2]) == Some(&false) => {
                return Err("the size of a texel buffer asked in a shader".into());
            }
            _ => {}
        }
        out.push(i);
    }
    m.code = out;
    Ok(())
}

/// A `samplerBuffer` is declared as an image with a sampler; no sampler is bound for one.
fn combined_buffers(m: &mut Module, buffers: &HashSet<u32>) {
    let sampled: HashMap<u32, u32> = m
        .all(TYPE_SAMPLED_IMAGE, 2)
        .filter(|i| buffers.contains(&i.args[1]))
        .map(|i| (i.args[0], i.args[1]))
        .collect();
    for i in &mut m.code {
        match i.op {
            TYPE_POINTER if i.args.len() >= 3 => {
                if let Some(image) = sampled.get(&i.args[2]) {
                    i.args[2] = *image;
                }
            }
            LOAD if i.args.len() >= 3 => {
                if let Some(image) = sampled.get(&i.args[0]) {
                    i.args[0] = *image;
                }
            }
            IMAGE if i.args.len() >= 3 && buffers.contains(&i.args[0]) => i.op = COPY_OBJECT,
            _ => {}
        }
    }
}

fn fragment_coordinate(m: &mut Module, vec4: u32) -> u32 {
    let found = m.all(DECORATE, 3).find(|i| i.args[1] == DEC_BUILTIN && i.args[2] == BUILTIN_FRAG_COORD).map(|i| i.args[0]);
    if let Some(var) = found {
        return var;
    }
    let pointer = m.declare(TYPE_POINTER, &[CLASS_INPUT, vec4], 0);
    let var = m.fresh();
    let end = m.functions_at();
    m.code.insert(end, inst(VARIABLE, &[pointer, var, CLASS_INPUT]));
    let first = m.code.iter().position(|i| i.op == DECORATE).unwrap_or(0);
    m.code.insert(first, inst(DECORATE, &[var, DEC_BUILTIN, BUILTIN_FRAG_COORD]));
    m.interface(0, &[var], true);
    var
}
