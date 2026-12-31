//! Operations that naga's SPIR-V front end does not read, or that WGSL has no word for, written with ones it
//! does: isnan and isinf from the bits, the carry and high halves, modf and frexp, outerProduct, and the
//! geometric functions of a single number.

use crate::flat;
use crate::emit::*;
use crate::ir::*;
use crate::{chains, integer, mask, mends, rare, shared, signs, subgroups, switches, views};

const EXT_INST: u16 = 12;
const OUTER_PRODUCT: u16 = 147;
const IADD_CARRY: u16 = 149;
const ISUB_BORROW: u16 = 150;
const UMUL_EXTENDED: u16 = 151;
const SMUL_EXTENDED: u16 = 152;
const IS_NAN: u16 = 156;
const IS_INF: u16 = 157;
const QUANTIZE_TO_F16: u16 = 116;
const IMAGE_QUERY_LOD: u16 = 105;
const QUERY_SIZE_LOD: u16 = 103;
const IADD: u16 = 128;
const ISUB: u16 = 130;
const IMUL: u16 = 132;
const FSUB: u16 = 131;
const FMUL: u16 = 133;
const FNEGATE: u16 = 127;
const VECTOR_TIMES_SCALAR: u16 = 142;
const I_EQUAL: u16 = 170;
const U_GREATER: u16 = 172;
const U_GREATER_EQUAL: u16 = 174;
const U_LESS: u16 = 176;
const S_LESS: u16 = 177;
const F_ORD_LESS: u16 = 184;
const BITWISE_OR: u16 = 197;

const TRUNC: u32 = 3;
const FSIGN: u32 = 6;
const SQRT: u32 = 31;
const MODF: u32 = 35;
const MODF_STRUCT: u32 = 36;
const FREXP: u32 = 51;
const FREXP_STRUCT: u32 = 52;
const NORMALIZE: u32 = 69;
const FACE_FORWARD: u32 = 70;
const REFLECT: u32 = 71;
const REFRACT: u32 = 72;

/// Whether the shader has subgroup operations or reads what there is of a subgroup.
pub fn apply(m: &mut Module) -> Result<bool, String> {
    if m.code.iter().any(|i| i.op == IMAGE_TEXEL_POINTER) {
        return Err("atomics on a storage image (imageAtomic*): WebGPU has none".into());
    }
    if m.code.iter().any(|i| i.op == IMAGE_QUERY_LOD) {
        return Err("textureQueryLod (OpImageQueryLod): WGSL has no query of the level of detail".into());
    }
    // OpNop, and OpSourceContinued (the rest of a long source kept for debuggers): naga stops at both.
    m.code.retain(|i| !matches!(i.op, 0 | 2));
    rare::decoration_groups(m);
    chains::apply(m);
    views::apply(m)?;
    mends::name_storage_blocks(m);
    mends::undefined_divisors(m);
    flat::apply(m);
    mends::arrayed_coordinates(m);
    let subgroup = subgroups::prepare(m)?;
    let types = types_of(m);
    mends::atomics_on_vectors(m, &types)?;
    switches::apply(m, &types)?;
    mends::builtins(m)?;
    rare::widths(m)?;
    let atomics = shared::used(m);
    let body = m.code.split_off(m.functions_at());
    let mut e = Emit { m, out: Vec::with_capacity(body.len()), types };
    for i in body {
        let (i, back) = signs::cast(&mut e, &i).unwrap_or((i, None));
        let grouped = match &subgroup {
            Some(s) => s.one(&mut e, &i)?,
            None => false,
        };
        if !grouped && !(atomics && shared::copy(&mut e, &i)) && !one(&mut e, &i)? {
            e.out.push(i);
        }
        e.out.extend(back);
    }
    let out = std::mem::take(&mut e.out);
    m.code.extend(out);
    mends::shared_bindings(m);
    mends::point_coord(m);
    mask::apply(m);
    Ok(subgroup.is_some())
}

fn one(e: &mut Emit, i: &Inst) -> Result<bool, String> {
    let a = &i.args;
    match i.op {
        IS_NAN | IS_INF if a.len() == 3 => {
            let s = e.shape(e.of(a[2])?)?;
            e.float32(s)?;
            let uint = e.uint(s.n);
            let bits = e.op(BITCAST, uint, &[a[2]]);
            let mask = e.ubits(0x7fff_ffff, s.n);
            let magnitude = e.op(BITWISE_AND, uint, &[bits, mask]);
            let infinity = e.ubits(0x7f80_0000, s.n);
            e.op_as(if i.op == IS_NAN { U_GREATER } else { I_EQUAL }, a[0], a[1], &[magnitude, infinity]);
        }
        IADD_CARRY | ISUB_BORROW | UMUL_EXTENDED | SMUL_EXTENDED if a.len() == 4 => extended(e, i)?,
        OUTER_PRODUCT if a.len() == 4 => {
            let matrix = e.declared(a[0]).filter(|t| t.op == TYPE_MATRIX).ok_or("outerProduct with no matrix type")?.args.clone();
            let column = matrix[1];
            let scalar = e.shape(column)?.scalar;
            let columns: Vec<u32> = (0..matrix[2])
                .map(|k| {
                    let factor = e.op(COMPOSITE_EXTRACT, scalar, &[a[3], k]);
                    e.op(VECTOR_TIMES_SCALAR, column, &[a[2], factor])
                })
                .collect();
            e.op_as(COMPOSITE_CONSTRUCT, a[0], a[1], &columns);
        }
        EXT_INST if a.len() >= 5 => return extension(e, i),
        QUERY_SIZE_LOD | QUERY_SIZE if a.len() >= 3 => return Ok(mends::size_with_layers(e, i)),
        IMAGE_FETCH if a.len() >= 6 => return mends::fetch_offset(e, i),
        IMAGE_FETCH if a.len() == 4 || a.len() == 5 && a[4] == 0 => return Ok(mends::fetch_level(e, i)),
        139 if a.len() == 4 => return mends::signed_mod(e, i),
        QUANTIZE_TO_F16 if a.len() == 3 => quantize(e, i)?,
        SAMPLE_IMPLICIT | SAMPLE_EXPLICIT | 91 | 92 => return integer::sample(e, i),
        181..=191 if a.len() == 4 => return Ok(mends::unordered(e, i)),
        _ => return Ok(false),
    }
    Ok(true)
}

/// (result, carry, borrow or high half), as the two-member struct the instruction gives.
fn extended(e: &mut Emit, i: &Inst) -> Result<(), String> {
    let (kind, id, x, y) = (i.args[0], i.args[1], i.args[2], i.args[3]);
    let member = e.of(x)?;
    let s = e.shape(member)?;
    if e.declared(s.scalar).and_then(|t| t.args.get(1)) != Some(&32) {
        return Err("a carry or extended multiplication of another width than 32 bits".into());
    }
    let (uint, boolean) = (e.uint(s.n), e.boolean(s.n));
    let (zero, one) = (e.ubits(0, s.n), e.ubits(1, s.n));
    let (a, b) = (e.op(BITCAST, uint, &[x]), e.op(BITCAST, uint, &[y]));
    let (low, high) = match i.op {
        IADD_CARRY => {
            let sum = e.op(IADD, uint, &[a, b]);
            let carried = e.op(U_LESS, boolean, &[sum, a]);
            (sum, e.op(SELECT, uint, &[carried, one, zero]))
        }
        ISUB_BORROW => {
            let difference = e.op(ISUB, uint, &[a, b]);
            let borrowed = e.op(U_LESS, boolean, &[a, b]);
            (difference, e.op(SELECT, uint, &[borrowed, one, zero]))
        }
        _ => {
            let low = e.op(IMUL, uint, &[a, b]);
            let (half, mask) = (e.ubits(16, s.n), e.ubits(0xffff, s.n));
            let (al, ah) = (e.op(BITWISE_AND, uint, &[a, mask]), e.op(SHIFT_RIGHT_LOGICAL, uint, &[a, half]));
            let (bl, bh) = (e.op(BITWISE_AND, uint, &[b, mask]), e.op(SHIFT_RIGHT_LOGICAL, uint, &[b, half]));
            let ll = e.op(IMUL, uint, &[al, bl]);
            let lh = e.op(IMUL, uint, &[al, bh]);
            let hl = e.op(IMUL, uint, &[ah, bl]);
            let hh = e.op(IMUL, uint, &[ah, bh]);
            let carry = e.op(SHIFT_RIGHT_LOGICAL, uint, &[ll, half]);
            let cross = e.op(BITWISE_AND, uint, &[lh, mask]);
            let carry = e.op(IADD, uint, &[carry, cross]);
            let cross = e.op(BITWISE_AND, uint, &[hl, mask]);
            let carry = e.op(IADD, uint, &[carry, cross]);
            let mut high = hh;
            for part in [lh, hl, carry] {
                let top = e.op(SHIFT_RIGHT_LOGICAL, uint, &[part, half]);
                high = e.op(IADD, uint, &[high, top]);
            }
            if i.op == SMUL_EXTENDED {
                let int = e.m.declare(TYPE_INT, &[32, 1], 0);
                let signed = e.vector(int, s.n);
                let nothing = e.splat(int, 0, s.n);
                for (of, other) in [(a, b), (b, a)] {
                    let value = e.op(BITCAST, signed, &[of]);
                    let negative = e.op(S_LESS, boolean, &[value, nothing]);
                    let take = e.op(SELECT, uint, &[negative, other, zero]);
                    high = e.op(ISUB, uint, &[high, take]);
                }
            }
            (low, high)
        }
    };
    let low = e.op(BITCAST, member, &[low]);
    let high = e.op(BITCAST, member, &[high]);
    e.op_as(COMPOSITE_CONSTRUCT, kind, id, &[low, high]);
    Ok(())
}

fn extension(e: &mut Emit, i: &Inst) -> Result<bool, String> {
    let (kind, id, set, number, x) = (i.args[0], i.args[1], i.args[2], i.args[3], i.args[4]);
    let name = e.m.all(11, 2).find(|n| n.args[0] == set).map(|n| n.args[1]);
    if name != Some(u32::from_le_bytes(*b"GLSL")) {
        return Ok(false);
    }
    let ext = |e: &mut Emit, ty: u32, number: u32, operands: &[u32]| {
        let mut args = vec![set, number];
        args.extend(operands);
        e.op(EXT_INST, ty, &args)
    };
    match number {
        // InterpolateAtCentroid, AtSample, AtOffset
        76..=78 => return Err("interpolateAtCentroid, interpolateAtSample and interpolateAtOffset: WGSL interpolates an input where it is declared to, and nowhere else".into()),
        MODF | MODF_STRUCT => {
            let value = e.of(x)?;
            let whole = ext(e, value, TRUNC, &[x]);
            if number == MODF {
                e.out.push(inst(STORE, &[i.args[5], whole]));
                e.op_as(FSUB, kind, id, &[x, whole]);
            } else {
                let part = e.op(FSUB, value, &[x, whole]);
                e.op_as(COMPOSITE_CONSTRUCT, kind, id, &[part, whole]);
            }
        }
        FREXP | FREXP_STRUCT => {
            let value = e.of(x)?;
            let s = e.shape(value)?;
            e.float32(s)?;
            let exponent_type = match number {
                FREXP => e.declared(e.of(i.args[5])?).map(|p| p.args[2]),
                _ => e.declared(kind).map(|t| t.args[2]),
            }
            .ok_or("frexp with no exponent type")?;
            let (uint, boolean) = (e.uint(s.n), e.boolean(s.n));
            let bits = e.op(BITCAST, uint, &[x]);
            let by = e.ubits(23, s.n);
            let shifted = e.op(SHIFT_RIGHT_LOGICAL, uint, &[bits, by]);
            let low = e.ubits(0xff, s.n);
            let biased = e.op(BITWISE_AND, uint, &[shifted, low]);
            let nothing = e.ubits(0, s.n);
            // Zero (and what is flushed to it) has exponent 0 and is its own mantissa.
            let none = e.op(I_EQUAL, boolean, &[biased, nothing]);
            let bias = e.ubits(126, s.n);
            let less = e.op(ISUB, uint, &[biased, bias]);
            let exponent = e.op(SELECT, uint, &[none, nothing, less]);
            let kept = e.ubits(0x807f_ffff, s.n);
            let kept = e.op(BITWISE_AND, uint, &[bits, kept]);
            let half = e.ubits(0x3f00_0000, s.n);
            let joined = e.op(BITWISE_OR, uint, &[kept, half]);
            let mantissa = e.op(SELECT, uint, &[none, bits, joined]);
            let exponent = e.op(BITCAST, exponent_type, &[exponent]);
            if number == FREXP {
                e.out.push(inst(STORE, &[i.args[5], exponent]));
                e.op_as(BITCAST, kind, id, &[mantissa]);
            } else {
                let mantissa = e.op(BITCAST, value, &[mantissa]);
                e.op_as(COMPOSITE_CONSTRUCT, kind, id, &[mantissa, exponent]);
            }
        }
        NORMALIZE | REFLECT | FACE_FORWARD | REFRACT => {
            let s = e.shape(kind)?;
            if s.n != 1 {
                return Ok(false);
            }
            e.float32(s)?;
            match number {
                NORMALIZE => {
                    e.op_as(EXT_INST, kind, id, &[set, FSIGN, x]);
                }
                REFLECT => {
                    let n = i.args[5];
                    let dot = e.op(FMUL, kind, &[n, x]);
                    let twice = e.splat(kind, 2.0f32.to_bits(), 1);
                    let dot = e.op(FMUL, kind, &[dot, twice]);
                    let back = e.op(FMUL, kind, &[dot, n]);
                    e.op_as(FSUB, kind, id, &[x, back]);
                }
                FACE_FORWARD => {
                    let (incident, reference) = (i.args[5], i.args[6]);
                    let dot = e.op(FMUL, kind, &[reference, incident]);
                    let boolean = e.boolean(1);
                    let zero = e.splat(kind, 0, 1);
                    let away = e.op(F_ORD_LESS, boolean, &[dot, zero]);
                    let negated = e.op(FNEGATE, kind, &[x]);
                    e.op_as(SELECT, kind, id, &[away, x, negated]);
                }
                _ => {
                    let (n, eta) = (i.args[5], i.args[6]);
                    let one = e.splat(kind, 1.0f32.to_bits(), 1);
                    let zero = e.splat(kind, 0, 1);
                    let dot = e.op(FMUL, kind, &[n, x]);
                    let squared = e.op(FMUL, kind, &[dot, dot]);
                    let sine = e.op(FSUB, kind, &[one, squared]);
                    let ratio = e.op(FMUL, kind, &[eta, eta]);
                    let scaled = e.op(FMUL, kind, &[ratio, sine]);
                    let k = e.op(FSUB, kind, &[one, scaled]);
                    let root = ext(e, kind, SQRT, &[k]);
                    let along = e.op(FMUL, kind, &[eta, dot]);
                    let along = e.op(129, kind, &[along, root]);
                    let across = e.op(FMUL, kind, &[eta, x]);
                    let back = e.op(FMUL, kind, &[along, n]);
                    let through = e.op(FSUB, kind, &[across, back]);
                    let boolean = e.boolean(1);
                    let total = e.op(F_ORD_LESS, boolean, &[k, zero]);
                    e.op_as(SELECT, kind, id, &[total, zero, through]);
                }
            }
        }
        _ => return Ok(false),
    }
    Ok(true)
}

/// The nearest half, from the bits: the mantissa rounded to even at 10 bits, what is too large for a half made
/// infinite, what is too small made zero, a NaN left alone.
fn quantize(e: &mut Emit, i: &Inst) -> Result<(), String> {
    let (kind, id, x) = (i.args[0], i.args[1], i.args[2]);
    let s = e.shape(kind)?;
    e.float32(s)?;
    let (uint, boolean) = (e.uint(s.n), e.boolean(s.n));
    let number = |e: &mut Emit, v: u32| e.ubits(v, s.n);
    let (sign, rest, one, thirteen) = (number(e, 0x8000_0000), number(e, 0x7fff_ffff), number(e, 1), number(e, 13));
    let (below_half, kept, infinity) = (number(e, 0x0fff), number(e, 0xffff_e000), number(e, 0x7f80_0000));
    // 65520 rounds up to infinity; 2^-14 is the smallest normal half.
    let (largest, smallest, zero) = (number(e, 0x477f_f000), number(e, 0x3880_0000), number(e, 0));
    let bits = e.op(BITCAST, uint, &[x]);
    let signed = e.op(BITWISE_AND, uint, &[bits, sign]);
    let size = e.op(BITWISE_AND, uint, &[bits, rest]);
    let odd = e.op(SHIFT_RIGHT_LOGICAL, uint, &[size, thirteen]);
    let odd = e.op(BITWISE_AND, uint, &[odd, one]);
    let up = e.op(IADD, uint, &[size, below_half]);
    let up = e.op(IADD, uint, &[up, odd]);
    let mut value = e.op(BITWISE_AND, uint, &[up, kept]);
    let large = e.op(U_GREATER_EQUAL, boolean, &[size, largest]);
    value = e.op(SELECT, uint, &[large, infinity, value]);
    let small = e.op(U_LESS, boolean, &[size, smallest]);
    value = e.op(SELECT, uint, &[small, zero, value]);
    let nan = e.op(U_GREATER, boolean, &[size, infinity]);
    value = e.op(SELECT, uint, &[nan, size, value]);
    let value = e.op(BITWISE_OR, uint, &[value, signed]);
    e.op_as(BITCAST, kind, id, &[value]);
    Ok(())
}
