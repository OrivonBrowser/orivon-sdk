//! SPIR-V lets an integer instruction take operands and give a result of either signedness, the instruction saying
//! how they are read (DXC and rust-gpu write it so). naga types by the operands, so each operand is cast to what
//! the instruction reads, and the result back to what the shader declared.

use crate::emit::*;
use crate::ir::*;

const TYPE_INT: u16 = 21;
const EXT_INST: u16 = 12;
const S_NEGATE: u16 = 126;

#[derive(Clone, Copy, PartialEq)]
enum Sign {
    Signed,
    Unsigned,
    /// As the result is declared.
    Result,
    /// As the first operand is.
    First,
}

/// How an instruction reads its operands, how many of them, and whether the result is a truth.
fn reads(i: &Inst) -> Option<(Sign, usize, bool)> {
    use Sign::{First, Result, Signed, Unsigned};
    if i.op == EXT_INST {
        return match i.args.get(3)? {
            73 => Some((First, 1, false)),
            5 | 7 | 74 => Some((Signed, 1, false)),
            75 => Some((Unsigned, 1, false)),
            39 | 42 => Some((Signed, 2, false)),
            38 | 41 => Some((Unsigned, 2, false)),
            45 => Some((Signed, 3, false)),
            44 => Some((Unsigned, 3, false)),
            _ => None,
        };
    }
    Some(match i.op {
        128 | 130 | 132 | 197..=199 => (Result, 2, false),
        200 => (Result, 1, false),
        S_NEGATE => (Signed, 1, false),
        134 | 137 => (Unsigned, 2, false),
        135 | 138 | 139 => (Signed, 2, false),
        // Shifts: only the base has a signedness that matters.
        194 => (Unsigned, 1, false),
        195 => (Signed, 1, false),
        196 => (Result, 1, false),
        205 => (First, 1, false),
        170 | 171 => (First, 2, true),
        172 | 174 | 176 | 178 => (Unsigned, 2, true),
        173 | 175 | 177 | 179 => (Signed, 2, true),
        _ => return None,
    })
}

/// Whether `ty` is a 32-bit integer or a vector of them: (signed, components).
fn integer(e: &Emit, ty: u32) -> Option<(bool, u32)> {
    let s = e.shape(ty).ok()?;
    let found = e.declared(s.scalar).filter(|t| t.op == TYPE_INT && t.args.get(1) == Some(&32))?;
    Some((found.args.get(2) == Some(&1), s.n))
}

fn typed(e: &mut Emit, signed: bool, n: u32) -> u32 {
    let scalar = e.m.declare(TYPE_INT, &[32, u32::from(signed)], 0);
    e.vector(scalar, n)
}

/// The instruction with its operands cast where their signedness is not the one it reads, and the cast that
/// gives the result its declared type, to be written after it. None where nothing differs.
pub fn cast(e: &mut Emit, i: &Inst) -> Option<(Inst, Option<Inst>)> {
    let (sign, operands, truth) = reads(i)?;
    let first = if i.op == EXT_INST { 4 } else { 2 };
    let a = &i.args;
    if a.len() < first + operands {
        return None;
    }
    let (kind, id) = (a[0], a[1]);
    let of = |e: &Emit, x: u32| e.of(x).ok().and_then(|t| integer(e, t));
    let signed = match sign {
        Sign::Signed => true,
        Sign::Unsigned => false,
        Sign::Result => integer(e, kind)?.0,
        Sign::First => of(e, a[first])?.0,
    };
    let mut args = a.clone();
    let mut changed = false;
    for at in first..first + operands {
        let (is, n) = of(e, a[at])?;
        if is != signed {
            let want = typed(e, signed, n);
            args[at] = e.op(BITCAST, want, &[a[at]]);
            changed = true;
        }
    }
    let mut back = None;
    if !truth {
        let (is, n) = integer(e, kind)?;
        if is != signed {
            let want = typed(e, signed, n);
            args[0] = want;
            args[1] = e.m.fresh();
            e.types.insert(args[1], want);
            back = Some(inst(BITCAST, &[kind, id, args[1]]));
            changed = true;
        }
    }
    changed.then(|| (Inst { op: i.op, args }, back))
}
