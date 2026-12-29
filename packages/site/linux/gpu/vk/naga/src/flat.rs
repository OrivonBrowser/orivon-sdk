//! WGSL has no 1D array and no 1D depth texture, and a pipeline is made before anybody knows which view it will be
//! given: every 1D image is read and written as a 2D one of one row. The display makes 1D images that way.

use std::collections::{HashMap, HashSet};

use crate::emit::*;
use crate::ir::*;

const PROJ: std::ops::RangeInclusive<u16> = 91..=94;
const SAMPLES: std::ops::RangeInclusive<u16> = 87..=94;
const WRITE: u16 = 99;
const QUERY_SIZE_LOD: u16 = 103;
const HALF: f32 = 0.5;

pub fn apply(m: &mut Module) {
    let mut images = HashSet::new();
    for i in m.code.iter_mut().filter(|i| i.op == TYPE_IMAGE && i.args.len() >= 7 && i.args[2] == 0) {
        i.args[2] = 1;
        images.insert(i.args[0]);
    }
    if images.is_empty() {
        return;
    }
    let arrayed: HashMap<u32, bool> = m.all(TYPE_IMAGE, 7).filter(|i| images.contains(&i.args[0])).map(|i| (i.args[0], i.args[4] == 1)).collect();
    let sampled: HashMap<u32, u32> = m.all(TYPE_SAMPLED_IMAGE, 2).filter(|i| images.contains(&i.args[1])).map(|i| (i.args[0], i.args[1])).collect();
    let types = types_of(m);
    let body = m.code.split_off(m.functions_at());
    let mut e = Emit { m, out: Vec::with_capacity(body.len()), types };
    for mut i in body {
        // Where the image operand and the coordinate stand.
        let at = match i.op {
            op if SAMPLES.contains(&op) && i.args.len() >= 4 => Some((2, 3)),
            IMAGE_FETCH | IMAGE_READ if i.args.len() >= 4 => Some((2, 3)),
            WRITE if i.args.len() >= 3 => Some((0, 1)),
            QUERY_SIZE_LOD | QUERY_SIZE if i.args.len() >= 3 => Some((2, 0)),
            _ => None,
        };
        let found = at.and_then(|(image, coordinate)| {
            let ty = *e.types.get(&i.args[image])?;
            let ty = *sampled.get(&ty).unwrap_or(&ty);
            arrayed.get(&ty).map(|&array| (coordinate, array))
        });
        match found {
            Some((_, array)) if matches!(i.op, QUERY_SIZE_LOD | QUERY_SIZE) => size(&mut e, &i, array),
            Some((coordinate, array)) => {
                i.args[coordinate] = widened(&mut e, i.args[coordinate], array, PROJ.contains(&i.op));
                if SAMPLES.contains(&i.op) {
                    operands(&mut e, &mut i);
                }
                e.out.push(i);
            }
            None => e.out.push(i),
        }
    }
    let out = std::mem::take(&mut e.out);
    m.code.extend(out);
}

/// The coordinate of a 2D image whose one row is the 1D image: the middle of it where it is a fraction.
fn widened(e: &mut Emit, coordinate: u32, array: bool, projected: bool) -> u32 {
    let Some((scalar, n)) = e.of(coordinate).and_then(|t| e.shape(t)).ok().map(|s| (s.scalar, s.n)) else { return coordinate };
    let float = e.declared(scalar).is_some_and(|t| t.op == TYPE_FLOAT);
    let parts: Vec<u32> = if n == 1 {
        vec![coordinate]
    } else {
        (0..n.min(2)).map(|k| e.op(COMPOSITE_EXTRACT, scalar, &[coordinate, k])).collect()
    };
    let mut row = e.splat(scalar, if float { HALF.to_bits() } else { 0 }, 1);
    let mut out = vec![parts[0]];
    match parts.get(1) {
        // Projection divides by the last component, so the row is given times it.
        Some(&q) if projected => {
            row = e.op(133, scalar, &[row, q]);
            out.extend([row, q]);
        }
        Some(&layer) if array => out.extend([row, layer]),
        _ => out.push(row),
    }
    let ty = e.vector(scalar, out.len() as u32);
    e.op(COMPOSITE_CONSTRUCT, ty, &out)
}

/// Gradients and offsets have a second part too.
fn operands(e: &mut Emit, i: &mut Inst) {
    let dref = matches!(i.op, 89 | 90 | 93 | 94);
    let mut at = 4 + usize::from(dref);
    let Some(&mask) = i.args.get(at) else { return };
    at += 1 + usize::from(mask & 1 != 0) + usize::from(mask & 2 != 0);
    let mut pair = |e: &mut Emit, at: usize| {
        let Some(&value) = i.args.get(at) else { return };
        let Ok(scalar) = e.of(value).and_then(|t| e.shape(t)).map(|s| s.scalar) else { return };
        let zero = e.splat(scalar, 0, 1);
        let ty = e.vector(scalar, 2);
        i.args[at] = if e.m.constants().contains_key(&value) {
            e.m.declare(CONSTANT_COMPOSITE, &[ty, value, zero], 1)
        } else {
            e.op(COMPOSITE_CONSTRUCT, ty, &[value, zero])
        };
    };
    if mask & 4 != 0 {
        pair(e, at);
        pair(e, at + 1);
        at += 2;
    }
    if mask & 0x18 != 0 {
        pair(e, at);
    }
}

/// The size of the 2D image, without its one row.
fn size(e: &mut Emit, i: &Inst, array: bool) {
    let Ok(scalar) = e.shape(i.args[0]).map(|s| s.scalar) else { return };
    let wide = e.vector(scalar, if array { 3 } else { 2 });
    let whole = e.op(i.op, wide, &i.args[2..]);
    if array {
        e.op_as(VECTOR_SHUFFLE, i.args[0], i.args[1], &[whole, whole, 0, 2]);
    } else {
        e.op_as(COMPOSITE_EXTRACT, i.args[0], i.args[1], &[whole, 0]);
    }
}
