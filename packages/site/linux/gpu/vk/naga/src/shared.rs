//! naga types a workgroup variable that is used atomically anew, so a whole struct or array of it can no longer
//! be read or written at once: such a copy goes a member at a time.

use crate::emit::*;
use crate::ir::*;

const TYPE_STRUCT: u16 = 30;
const TYPE_ARRAY: u16 = 28;
const WORKGROUP: u32 = 4;
/// Beyond this a copy is left whole, and refused.
const MOST: u32 = 4096;

/// Whether the shader has an atomic operation at all, without which nothing is retyped.
pub fn used(m: &Module) -> bool {
    m.code.iter().any(|i| matches!(i.op, 227..=242))
}

/// The members of a struct or array type, by their types.
fn parts(e: &Emit, ty: u32) -> Option<Vec<u32>> {
    let found = e.declared(ty)?;
    match found.op {
        TYPE_STRUCT => Some(found.args[1..].to_vec()),
        TYPE_ARRAY => {
            let n = e.m.constants().get(&found.args[2]).copied().filter(|&n| n <= MOST)?;
            Some(vec![found.args[1]; n as usize])
        }
        _ => None,
    }
}

/// The type `pointer` points to, where that is workgroup memory holding a struct or array.
fn held(e: &Emit, pointer: u32) -> Option<u32> {
    let ty = e.declared(e.of(pointer).ok()?)?;
    let (class, pointee) = (*ty.args.get(1)?, *ty.args.get(2)?);
    (class == WORKGROUP && parts(e, pointee).is_some()).then_some(pointee)
}

fn member(e: &mut Emit, pointer: u32, ty: u32, k: u32) -> u32 {
    let to = e.m.declare(TYPE_POINTER, &[WORKGROUP, ty], 0);
    let index = e.ubits(k, 1);
    let at = e.op(ACCESS_CHAIN, to, &[pointer, index]);
    at
}

fn load(e: &mut Emit, pointer: u32, ty: u32, id: u32) {
    let Some(members) = parts(e, ty) else {
        e.op_as(LOAD, ty, id, &[pointer]);
        return;
    };
    let values: Vec<u32> = members
        .into_iter()
        .enumerate()
        .map(|(k, t)| {
            let at = member(e, pointer, t, k as u32);
            let to = e.m.fresh();
            load(e, at, t, to);
            to
        })
        .collect();
    e.op_as(COMPOSITE_CONSTRUCT, ty, id, &values);
}

fn store(e: &mut Emit, pointer: u32, ty: u32, value: u32) {
    let Some(members) = parts(e, ty) else {
        e.out.push(inst(STORE, &[pointer, value]));
        return;
    };
    for (k, t) in members.into_iter().enumerate() {
        let part = e.op(COMPOSITE_EXTRACT, t, &[value, k as u32]);
        let at = member(e, pointer, t, k as u32);
        store(e, at, t, part);
    }
}

/// True where `i` copied a whole struct or array of workgroup memory and has been written member by member.
pub fn copy(e: &mut Emit, i: &Inst) -> bool {
    match i.op {
        LOAD if i.args.len() >= 3 => held(e, i.args[2]).map(|ty| load(e, i.args[2], ty, i.args[1])).is_some(),
        STORE if i.args.len() >= 2 => held(e, i.args[0]).map(|ty| store(e, i.args[0], ty, i.args[1])).is_some(),
        _ => false,
    }
}
