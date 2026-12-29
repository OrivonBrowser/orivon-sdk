//! texture() of an integer texture, which WGSL does not sample: the four texels a gather reads are those a
//! linear filter would mix. They are gathered at the corner above the texel a nearest filter takes, so that the
//! card's own rounding cannot move the four, and that one is the lower of them; the sampler's address modes hold. The first level is read; another level asked for by number is read with texelFetch.

use crate::emit::*;
use crate::ir::*;

const TYPE_SAMPLED: u16 = 27;
const COMPOSITE_EXTRACT: u16 = 81;
const IMAGE_OF: u16 = 100;
const QUERY_SIZE_LOD: u16 = 103;
const EXT_INST: u16 = 12;
const CONVERT_S_TO_F: u16 = 111;
const FLOOR: u32 = 8;
const FMAX: u32 = 40;
const FMIN: u32 = 37;
const CONVERT_F_TO_S: u16 = 110;
const FMUL: u16 = 133;
const FSUB: u16 = 131;
const FADD: u16 = 129;

const EXPLICIT: u16 = 88;
const PROJ_IMPLICIT: u16 = 91;
const PROJ_EXPLICIT: u16 = 92;
const FDIV: u16 = 136;

/// True where `i` was an integer sample and has been written as something else.
pub fn sample(e: &mut Emit, i: &Inst) -> Result<bool, String> {
    let a = &i.args;
    if !matches!(i.op, SAMPLE_IMPLICIT | EXPLICIT | PROJ_IMPLICIT | PROJ_EXPLICIT) || a.len() < 4 {
        return Ok(false);
    }
    let Some(sampled) = e.of(a[2]).ok().and_then(|t| e.declared(t)).filter(|t| t.op == TYPE_SAMPLED) else { return Ok(false) };
    let image_type = sampled.args[1];
    let image = e.declared(image_type).ok_or("a sampled image of no image type")?.args.clone();
    let Some(channel) = e.declared(image[1]).filter(|t| t.op == TYPE_INT).map(|_| image[1]) else { return Ok(false) };
    // 2D, not multisampled: what an integer texture is in practice.
    if image[2] != 1 || image[5] != 0 {
        return Err("an integer texture that is not 2D sampled with a sampler: WGSL reads one with texelFetch only".into());
    }
    let (kind, id, mut coordinate) = (a[0], a[1], a[3]);
    let arrayed = image[4] == 1;
    let (mask, ids) = (a.get(4).copied().unwrap_or(0), a.get(5..).unwrap_or(&[]));
    // Bias 1, Lod 2, Grad 4, ConstOffset 8: the ids follow in that order.
    if mask & !0xf != 0 {
        return Err("an integer texture sampled with an offset the shader works out, or a minimum level".into());
    }
    let offset = (mask & 8 != 0).then(|| ids.last().copied()).flatten();
    let level = (mask & 2 != 0).then(|| ids[usize::from(mask & 1 != 0)]);
    let level = level.filter(|l| e.m.constants().get(l) != Some(&0));
    let float = e.m.declare(TYPE_FLOAT, &[32], 0);
    let int = e.m.declare(TYPE_INT, &[32, 1], 0);
    let ivec2 = e.vector(int, 2);
    if matches!(i.op, PROJ_IMPLICIT | PROJ_EXPLICIT) {
        let q = e.op(COMPOSITE_EXTRACT, float, &[coordinate, 2]);
        let parts: Vec<u32> = (0..2)
            .map(|k| {
                let part = e.op(COMPOSITE_EXTRACT, float, &[coordinate, k]);
                e.op(FDIV, float, &[part, q])
            })
            .collect();
        let vec2 = e.vector(float, 2);
        coordinate = e.op(COMPOSITE_CONSTRUCT, vec2, &parts);
    }
    let picture = e.op(IMAGE_OF, image_type, &[a[2]]);
    let glsl = e.glsl();
    let none = e.splat(int, 0, 1);
    if let Some(level) = level {
        if arrayed || offset.is_some() {
            return Err("an integer texture array, or with an offset, sampled at a level above the first".into());
        }
        // The level is a number: the texel under the coordinate, held to the edge.
        let half = e.splat(float, 0.5f32.to_bits(), 1);
        let level = e.op(FADD, float, &[level, half]);
        let level = e.op(CONVERT_F_TO_S, int, &[level]);
        let size = e.op(QUERY_SIZE_LOD, ivec2, &[picture, level]);
        let zero = e.splat(float, 0, 1);
        let at: Vec<u32> = (0..2)
            .map(|k| {
                let at = e.op(COMPOSITE_EXTRACT, float, &[coordinate, k]);
                let wide = e.op(COMPOSITE_EXTRACT, int, &[size, k]);
                let wide = e.op(CONVERT_S_TO_F, float, &[wide]);
                let texels = e.op(FMUL, float, &[at, wide]);
                let one = e.splat(float, 1.0f32.to_bits(), 1);
                let last = e.op(FSUB, float, &[wide, one]);
                let held = e.op(EXT_INST, float, &[glsl, FMAX, texels, zero]);
                let held = e.op(EXT_INST, float, &[glsl, FMIN, held, last]);
                e.op(CONVERT_F_TO_S, int, &[held])
            })
            .collect();
        let at = e.op(COMPOSITE_CONSTRUCT, ivec2, &at);
        e.op_as(IMAGE_FETCH, kind, id, &[picture, at, 2, level]);
        return Ok(true);
    }
    let size = e.op(QUERY_SIZE_LOD, ivec2, &[picture, none]);
    let one = e.splat(float, 1.0f32.to_bits(), 1);
    let mut corner: Vec<u32> = (0..2)
        .map(|k| {
            let at = e.op(COMPOSITE_EXTRACT, float, &[coordinate, k]);
            let wide = e.op(COMPOSITE_EXTRACT, int, &[size, k]);
            let wide = e.op(CONVERT_S_TO_F, float, &[wide]);
            let texels = e.op(FMUL, float, &[at, wide]);
            let down = e.op(EXT_INST, float, &[glsl, FLOOR, texels]);
            let above = e.op(FADD, float, &[down, one]);
            e.op(FDIV, float, &[above, wide])
        })
        .collect();
    if arrayed {
        corner.push(e.op(COMPOSITE_EXTRACT, float, &[coordinate, 2]));
    }
    let place = e.vector(float, corner.len() as u32);
    let corner = e.op(COMPOSITE_CONSTRUCT, place, &corner);
    let mut channels = Vec::new();
    for component in 0..4 {
        let which = e.splat(int, component, 1);
        let mut args = vec![a[2], corner, which];
        if let Some(offset) = offset {
            args.extend([8, offset]);
        }
        let four = e.op(IMAGE_GATHER, kind, &args);
        // A gather's order: (low x, high y), (high, high), (high, low), (low, low).
        channels.push(e.op(COMPOSITE_EXTRACT, channel, &[four, 3]));
    }
    e.op_as(COMPOSITE_CONSTRUCT, kind, id, &channels);
    Ok(true)
}
