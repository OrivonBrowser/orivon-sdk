//! Loads and stores between a turned type in a buffer and the program's own.

use std::collections::HashMap;

use crate::emit::*;
use crate::ir::*;
use crate::turned::{places, Kind, Turned};

pub fn matrix_type(e: &mut Emit, value: u32) -> Result<u32, String> {
    Ok(e.declared(value).ok_or("a matrix of no type")?.args[1])
}

pub fn count_of(constants: &HashMap<u32, u32>, length: Option<u32>) -> Result<u32, String> {
    match length.and_then(|l| constants.get(&l).copied()) {
        Some(n) if n <= 256 => Ok(n),
        _ => Err("a whole array of matrices of no size or of more than 256, read or written at once".into()),
    }
}

/// `from`, of the buffer's type `mem`, as a value of the program's type `value`, into `id`.
pub fn read(e: &mut Emit, t: &Turned, constants: &HashMap<u32, u32>, from: u32, mem: u32, value: u32, id: u32) -> Result<(), String> {
    if e.declared(mem).is_some_and(|x| x.op == TYPE_VECTOR) {
        // A widened number or vector: its first components are the program's.
        let own = e.shape(value)?;
        if own.n == 1 {
            e.op_as(COMPOSITE_EXTRACT, value, id, &[from, 0]);
        } else {
            let parts: Vec<u32> = (0..own.n).map(|k| e.op(COMPOSITE_EXTRACT, own.scalar, &[from, k])).collect();
            e.op_as(COMPOSITE_CONSTRUCT, value, id, &parts);
        }
        return Ok(());
    }
    let parts = match t.kinds.get(&mem).cloned() {
        Some(Kind::Wide(inner, own, length, _)) => {
            let mut parts = Vec::new();
            for k in 0..count_of(constants, length)? {
                let one = e.op(COMPOSITE_EXTRACT, inner, &[from, k]);
                let to = e.m.fresh();
                read(e, t, constants, one, inner, own, to)?;
                parts.push(to);
            }
            parts
        }
        Some(Kind::Matrix(l)) => {
            let column = matrix_type(e, value)?;
            (0..l.columns)
                .map(|c| {
                    let numbers: Vec<u32> = (0..l.rows)
                        .map(|r| {
                            let at = if l.by_rows { [r, c] } else { [c, r] };
                            e.op(COMPOSITE_EXTRACT, l.scalar, &[from, at[0], at[1]])
                        })
                        .collect();
                    e.op(COMPOSITE_CONSTRUCT, column, &numbers)
                })
                .collect()
        }
        Some(Kind::Array(inner, own, length)) => {
            let mut parts = Vec::new();
            for k in 0..count_of(constants, length)? {
                let one = e.op(COMPOSITE_EXTRACT, inner, &[from, k]);
                let to = e.m.fresh();
                read(e, t, constants, one, inner, own, to)?;
                parts.push(to);
            }
            parts
        }
        Some(Kind::Struct(members)) => {
            let mut parts = Vec::new();
            for (k, x) in places(&members).filter(|(_, x)| x.own != 0) {
                let (inner, own) = (x.inner, x.own);
                if x.parts > 1 {
                    let numbers: Vec<u32> = (0..x.parts).map(|c| e.op(COMPOSITE_EXTRACT, inner, &[from, k + c])).collect();
                    parts.push(e.op(COMPOSITE_CONSTRUCT, own, &numbers));
                    continue;
                }
                let one = e.op(COMPOSITE_EXTRACT, inner, &[from, k]);
                if inner == own {
                    parts.push(one);
                } else {
                    let to = e.m.fresh();
                    read(e, t, constants, one, inner, own, to)?;
                    parts.push(to);
                }
            }
            parts
        }
        _ => return Err("a value read from a block that is not understood".into()),
    };
    e.op_as(COMPOSITE_CONSTRUCT, value, id, &parts);
    Ok(())
}

/// Stores `from` through `to`, a pointer to the buffer's type `mem`. A struct and an array go a member at a
/// time: a struct in a buffer may hold padding, which no constructor could be given.
pub fn store(e: &mut Emit, t: &Turned, constants: &HashMap<u32, u32>, to: (u32, u32), from: u32, value: u32, mem: u32) -> Result<(), String> {
    let (pointer, class) = to;
    // (index in the buffer, its type, index in the value, its type)
    let parts: Vec<(u32, u32, u32, u32)> = match t.kinds.get(&mem) {
        Some(Kind::Struct(members)) => {
            let mut plain = Vec::new();
            for (k, (at, x)) in places(members).enumerate().filter(|(_, (_, x))| x.own != 0) {
                if x.parts == 1 {
                    plain.push((at, x.inner, k as u32, x.own));
                    continue;
                }
                let vector = e.op(COMPOSITE_EXTRACT, x.own, &[from, k as u32]);
                for c in 0..x.parts {
                    let number = e.op(COMPOSITE_EXTRACT, x.inner, &[vector, c]);
                    let held = e.m.declare(TYPE_POINTER, &[class, x.inner], 0);
                    let index = e.ubits(at + c, 1);
                    let into = e.op(ACCESS_CHAIN, held, &[pointer, index]);
                    e.out.push(inst(STORE, &[into, number]));
                }
            }
            plain
        }
        Some(&Kind::Array(inner, own, length)) | Some(&Kind::Wide(inner, own, length, _)) => (0..count_of(constants, length)?).map(|k| (k, inner, k, own)).collect(),
        _ => {
            let written = write(e, t, constants, from, value, mem)?;
            e.out.push(inst(STORE, &[pointer, written]));
            return Ok(());
        }
    };
    for (k, inner, at, own) in parts {
        let part = e.op(COMPOSITE_EXTRACT, own, &[from, at]);
        let held = e.m.declare(TYPE_POINTER, &[class, inner], 0);
        let index = e.ubits(k, 1);
        let into = e.op(ACCESS_CHAIN, held, &[pointer, index]);
        store(e, t, constants, (into, class), part, own, inner)?;
    }
    Ok(())
}

/// `from`, of the program's type `value`, as the buffer's type `mem`.
pub fn write(e: &mut Emit, t: &Turned, constants: &HashMap<u32, u32>, from: u32, value: u32, mem: u32) -> Result<u32, String> {
    if value == mem {
        return Ok(from);
    }
    if let Some(wide) = e.declared(mem).filter(|x| x.op == TYPE_VECTOR).map(|x| x.args[2]) {
        let own = e.shape(value)?;
        let zero = e.splat(own.scalar, 0, 1);
        let parts: Vec<u32> = (0..wide)
            .map(|k| match k < own.n {
                false => zero,
                true if own.n == 1 => from,
                true => e.op(COMPOSITE_EXTRACT, own.scalar, &[from, k]),
            })
            .collect();
        return Ok(e.op(COMPOSITE_CONSTRUCT, mem, &parts));
    }
    let parts = match t.kinds.get(&mem).cloned() {
        Some(Kind::Wide(inner, own, length, _)) => {
            let mut parts = Vec::new();
            for k in 0..count_of(constants, length)? {
                let one = e.op(COMPOSITE_EXTRACT, own, &[from, k]);
                parts.push(write(e, t, constants, one, own, inner)?);
            }
            parts
        }
        Some(Kind::Matrix(l)) => {
            let major = e.m.declare(TYPE_VECTOR, &[l.scalar, l.width], 0);
            let (majors, minors) = if l.by_rows { (l.rows, l.columns) } else { (l.columns, l.rows) };
            let zero = e.splat(l.scalar, 0, 1);
            (0..majors)
                .map(|a| {
                    let numbers: Vec<u32> = (0..l.width)
                        .map(|b| {
                            if b >= minors {
                                return zero;
                            }
                            let at = if l.by_rows { [b, a] } else { [a, b] };
                            e.op(COMPOSITE_EXTRACT, l.scalar, &[from, at[0], at[1]])
                        })
                        .collect();
                    e.op(COMPOSITE_CONSTRUCT, major, &numbers)
                })
                .collect()
        }
        Some(Kind::Array(inner, own, length)) => {
            let mut parts = Vec::new();
            for k in 0..count_of(constants, length)? {
                let one = e.op(COMPOSITE_EXTRACT, own, &[from, k]);
                parts.push(write(e, t, constants, one, own, inner)?);
            }
            parts
        }
        Some(Kind::Struct(members)) => {
            let mut parts = Vec::new();
            for (k, (_, x)) in places(&members).enumerate() {
                let (inner, own) = (x.inner, x.own);
                if own == 0 {
                    parts.push(e.splat(inner, 0, 1));
                    continue;
                }
                let one = e.op(COMPOSITE_EXTRACT, own, &[from, k as u32]);
                if x.parts > 1 {
                    parts.extend((0..x.parts).map(|c| e.op(COMPOSITE_EXTRACT, inner, &[one, c])));
                    continue;
                }
                parts.push(write(e, t, constants, one, own, inner)?);
            }
            parts
        }
        _ => return Err("a value written to a block that is not understood".into()),
    };
    Ok(e.op(COMPOSITE_CONSTRUCT, mem, &parts))
}
