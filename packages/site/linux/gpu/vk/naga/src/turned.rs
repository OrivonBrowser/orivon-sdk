//! The types of a block as they lie in the buffer, declared beside the program's own where the two differ: a
//! matrix that is row by row or has wide columns, and an array whose stride WGSL would not give it (std140).

use std::collections::HashMap;

use crate::ir::*;
use crate::emit::*;

const TYPE_RUNTIME_ARRAY: u16 = 29;
pub const MEMBER_DECORATE: u16 = 72;
const ROW_MAJOR: u32 = 4;
const COL_MAJOR: u32 = 5;
const ARRAY_STRIDE: u32 = 6;
const MATRIX_STRIDE: u32 = 7;
const OFFSET: u32 = 35;

/// A matrix as it lies in the buffer: `majors` vectors of `width` components, the first `minors` of them its own.
#[derive(Clone, Copy)]
pub struct Lies {
    pub columns: u32,
    pub rows: u32,
    pub by_rows: bool,
    pub scalar: u32,
    pub width: u32,
}

/// What a type in the buffer is, where it differs from the type the program computes with.
#[derive(Clone)]
pub enum Kind {
    Matrix(Lies),
    /// An array of one of these, of this element type in the buffer and in the program.
    Array(u32, u32, Option<u32>),
    /// The same, its numbers or vectors widened to the array's stride: (program's element, its components).
    Wide(u32, u32, Option<u32>, u32),
    Struct(Vec<Member>),
}

/// A member of a struct: its type in the buffer and in the program (none for padding), and into how many numbers
/// of the buffer it is split: a vector where WGSL cannot place one (HLSL's `float a; float3 b;`) is one each.
#[derive(Clone, Copy)]
pub struct Member {
    pub inner: u32,
    pub own: u32,
    pub parts: u32,
}

/// Where the members lie among the buffer struct's own: (first place, member).
pub fn places(members: &[Member]) -> impl Iterator<Item = (u32, Member)> + '_ {
    members.iter().scan(0, |next, &m| {
        let at = *next;
        *next += m.parts;
        Some((at, m))
    })
}

#[derive(Default)]
pub struct Turned {
    /// The program types already looked at: a type a block holds twice is turned once.
    seen: std::collections::HashSet<u32>,
    /// type in the buffer -> what it is.
    pub kinds: HashMap<u32, Kind>,
    /// program type -> type in the buffer, for those that differ.
    pub mem: HashMap<u32, u32>,
}

pub fn member_decoration(m: &Module, of: u32, member: u32, which: u32) -> Option<u32> {
    m.all(MEMBER_DECORATE, 3).find(|d| d.args[0] == of && d.args[1] == member && d.args[2] == which).map(|d| d.args.get(3).copied().unwrap_or(0))
}

/// Declares the type `ty` as it lies in the buffer, where that differs.
pub fn turn_type(m: &mut Module, t: &mut Turned, ty: u32) -> Result<(), String> {
    if !t.seen.insert(ty) {
        return Ok(());
    }
    let Some(found) = m.code.iter().find(|i| matches!(i.op, TYPE_STRUCT | TYPE_ARRAY | TYPE_RUNTIME_ARRAY) && i.args.first() == Some(&ty)).cloned() else {
        return Ok(());
    };
    if found.op != TYPE_STRUCT {
        return turn_array(m, t, ty, &found);
    }
    let mut members: Vec<Member> = Vec::new();
    // The buffer offset of each of the split numbers, by member.
    let mut split: HashMap<usize, u32> = HashMap::new();
    let mut changed = false;
    let mut end = 0u32;
    for (k, &member) in found.args[1..].iter().enumerate() {
        let lies = match member_decoration(m, ty, k as u32, MATRIX_STRIDE) {
            Some(stride) => turn_matrix(m, t, member, stride, member_decoration(m, ty, k as u32, ROW_MAJOR).is_some())?,
            None => {
                turn_type(m, t, member)?;
                t.mem.get(&member).copied()
            }
        };
        changed |= lies.is_some();
        let offset = member_decoration(m, ty, k as u32, OFFSET);
        if let Some((scalar, n)) = offset.and_then(|at| misplaced(m, member, at)) {
            let at = offset.unwrap_or(0);
            changed = true;
            end = at + 4 * n;
            split.insert(k, at);
            members.push(Member { inner: scalar, own: member, parts: n });
            continue;
        }
        // A gap before a member is padding in WGSL: whole stores of such a struct go member by member.
        let (size, align) = layout(m, lies.unwrap_or(member));
        let natural = end.div_ceil(align) * align;
        let at = member_decoration(m, ty, k as u32, OFFSET).unwrap_or(natural);
        changed |= at > natural;
        end = at.max(natural) + size;
        members.push(Member { inner: lies.unwrap_or(member), own: member, parts: 1 });
    }
    if changed {
        let id = m.fresh();
        let mut args = vec![id];
        args.extend(members.iter().flat_map(|x| std::iter::repeat(x.inner).take(x.parts as usize)));
        let end = m.functions_at();
        m.code.insert(end, Inst { op: TYPE_STRUCT, args });
        let turned = |d: &Inst| {
            d.op == MEMBER_DECORATE && matches!(d.args[2], MATRIX_STRIDE | ROW_MAJOR | COL_MAJOR) && {
                let x = members[d.args[1] as usize];
                x.inner != x.own
            }
        };
        let firsts: Vec<u32> = places(&members).map(|(at, _)| at).collect();
        let mut copies = Vec::new();
        for d in m.code.iter().filter(|d| matches!(d.op, MEMBER_DECORATE | DECORATE) && d.args.first() == Some(&ty)) {
            let mut d = d.clone();
            d.args[0] = id;
            if d.op != MEMBER_DECORATE {
                copies.push(d);
                continue;
            }
            if turned(&d) {
                continue;
            }
            let k = d.args[1] as usize;
            for part in 0..members[k].parts {
                let mut one = d.clone();
                one.args[1] = firsts[k] + part;
                if let (OFFSET, Some(&at)) = (one.args[2], split.get(&k)) {
                    one.args[3] = at + 4 * part;
                }
                copies.push(one);
            }
        }
        let at = m.code.iter().position(|i| matches!(i.op, DECORATE | MEMBER_DECORATE)).ok_or("lost a decoration")?;
        m.code.splice(at..at, copies);
        // The program's own struct is a value from here on: its matrices lie as naga lays them out.
        m.code.retain(|d| !(d.args.first() == Some(&ty) && turned(d)));
        // Its offsets are the buffer's, which the matrices as naga lays them out would not fit: it gets roomy ones.
        let mut at = 0;
        for (k, x) in members.iter().enumerate() {
            for d in &mut m.code {
                if d.op == MEMBER_DECORATE && d.args.first() == Some(&ty) && d.args[1] == k as u32 && d.args[2] == OFFSET {
                    d.args[3] = at;
                }
            }
            at += room(m, x.own);
        }
        crate::mends::name(m, id, "Buffered");
        t.mem.insert(ty, id);
        t.kinds.insert(id, Kind::Struct(members));
    }
    Ok(())
}

/// A vector of 32-bit numbers at an offset WGSL cannot give it: its number's type and how many.
fn misplaced(m: &Module, ty: u32, at: u32) -> Option<(u32, u32)> {
    let vector = m.all(TYPE_VECTOR, 3).find(|v| v.args[0] == ty)?;
    let (scalar, n) = (vector.args[1], vector.args[2]);
    let align = if n == 2 { 8 } else { 16 };
    (at % align != 0 && layout(m, scalar).0 == 4).then_some((scalar, n))
}

/// An array whose stride is not the one WGSL would give it (std140 spaces numbers by 16 bytes) gets an element
/// that fills the stride; one of a turned element is made of that.
pub fn turn_array(m: &mut Module, t: &mut Turned, ty: u32, found: &Inst) -> Result<(), String> {
    let element = found.args[1];
    turn_type(m, t, element)?;
    let inner = t.mem.get(&element).copied().unwrap_or(element);
    let Some(stride) = m.decoration(ty, ARRAY_STRIDE) else { return Ok(()) };
    let length = found.args.get(2).copied();
    let (size, align) = layout(m, inner);
    let fills = size.div_ceil(align) * align == stride;
    if inner == element && fills {
        return Ok(());
    }
    let shape = m.code.iter().find(|i| matches!(i.op, TYPE_INT | TYPE_FLOAT | TYPE_VECTOR) && i.args.first() == Some(&inner)).cloned();
    let (mem, kind) = match shape {
        Some(shape) if !fills => {
            let (scalar, n) = if shape.op == TYPE_VECTOR { (shape.args[1], shape.args[2]) } else { (inner, 1) };
            if layout(m, scalar).0 != 4 || !matches!(stride, 8 | 16) {
                return Err(format!("an array in a block with a stride of {stride} bytes that WGSL has no layout for"));
            }
            let wide = m.declare(TYPE_VECTOR, &[scalar, stride / 4], 0);
            (wide, Kind::Wide(wide, element, length, n))
        }
        _ => {
            let padded = if fills { inner } else { pad(m, t, inner, stride)? };
            (padded, Kind::Array(padded, element, length))
        }
    };
    let id = array_of(m, found.op, mem, length, stride);
    t.mem.insert(ty, id);
    t.kinds.insert(id, kind);
    Ok(())
}

/// A copy of a struct that ends where the array's stride does.
pub fn pad(m: &mut Module, t: &mut Turned, ty: u32, stride: u32) -> Result<u32, String> {
    let found = m.code.iter().find(|i| i.op == TYPE_STRUCT && i.args.first() == Some(&ty)).cloned();
    let Some(found) = found else {
        return Err(format!("an array in a block with a stride of {stride} bytes that WGSL has no layout for"));
    };
    let mut members = match t.kinds.get(&ty) {
        Some(Kind::Struct(members)) => members.clone(),
        _ => found.args[1..].iter().map(|&k| Member { inner: k, own: k, parts: 1 }).collect(),
    };
    let word = m.declare(TYPE_INT, &[32, 0], 0);
    let id = m.fresh();
    let mut args = vec![id];
    args.extend(&found.args[1..]);
    args.push(word);
    let end = m.functions_at();
    m.code.insert(end, Inst { op: TYPE_STRUCT, args });
    let mut copies: Vec<Inst> = m.code.iter().filter(|d| matches!(d.op, MEMBER_DECORATE | DECORATE) && d.args.first() == Some(&ty)).cloned().collect();
    copies.iter_mut().for_each(|d| d.args[0] = id);
    copies.push(inst(MEMBER_DECORATE, &[id, found.args.len() as u32 - 1, OFFSET, stride - 4]));
    let at = m.code.iter().position(|i| matches!(i.op, DECORATE | MEMBER_DECORATE)).ok_or("lost a decoration")?;
    m.code.splice(at..at, copies);
    // The last member is no part of the program's struct: its program type is none.
    members.push(Member { inner: word, own: 0, parts: 1 });
    crate::mends::name(m, id, "Padded");
    t.kinds.insert(id, Kind::Struct(members));
    Ok(id)
}

/// Size and alignment in a buffer, as WGSL lays `ty` out.
pub fn layout(m: &Module, ty: u32) -> (u32, u32) {
    let Some(found) = m.code.iter().find(|i| matches!(i.op, TYPE_INT | TYPE_FLOAT | TYPE_VECTOR | TYPE_MATRIX | TYPE_STRUCT | TYPE_ARRAY) && i.args.first() == Some(&ty)) else {
        return (4, 4);
    };
    match found.op {
        TYPE_INT | TYPE_FLOAT => (found.args[1] / 8, found.args[1] / 8),
        TYPE_VECTOR => {
            let (one, _) = layout(m, found.args[1]);
            let n = found.args[2];
            (one * n, one * if n == 3 { 4 } else { n })
        }
        TYPE_MATRIX => {
            let (size, align) = layout(m, found.args[1]);
            (size.div_ceil(align) * align * found.args[2], align)
        }
        TYPE_ARRAY => {
            let count = m.constants().get(&found.args[2]).copied().unwrap_or(1);
            (count.saturating_mul(m.decoration(ty, ARRAY_STRIDE).unwrap_or(4)), layout(m, found.args[1]).1)
        }
        _ => {
            let (mut end, mut most) = (0u32, 4);
            for (k, &member) in found.args[1..].iter().enumerate() {
                let (size, align) = layout(m, member);
                let at = member_decoration(m, ty, k as u32, OFFSET).unwrap_or(end);
                end = end.max(at.saturating_add(size));
                most = most.max(align);
            }
            (end, most)
        }
    }
}

/// Bytes that hold a value of `ty` however it is laid out, in whole 16s.
pub fn room(m: &Module, ty: u32) -> u32 {
    let Some(found) = m.code.iter().find(|i| matches!(i.op, TYPE_MATRIX | TYPE_STRUCT | TYPE_ARRAY) && i.args.first() == Some(&ty)) else {
        return 16;
    };
    match found.op {
        TYPE_MATRIX => 16 * found.args[2],
        TYPE_STRUCT => found.args[1..].iter().map(|&k| room(m, k)).sum(),
        _ => {
            let count = m.constants().get(&found.args[2]).copied().unwrap_or(1);
            count.saturating_mul(room(m, found.args[1]).max(m.decoration(ty, ARRAY_STRIDE).unwrap_or(0))).min(1 << 24)
        }
    }
}

pub fn array_of(m: &mut Module, op: u16, element: u32, length: Option<u32>, stride: u32) -> u32 {
    let id = m.fresh();
    let mut args = vec![id, element];
    args.extend(length);
    let end = m.functions_at();
    m.code.insert(end, Inst { op, args });
    let at = m.code.iter().position(|i| matches!(i.op, DECORATE | MEMBER_DECORATE)).unwrap_or(0);
    m.code.insert(at, inst(DECORATE, &[id, ARRAY_STRIDE, stride]));
    id
}

/// The member type of a matrix (or arrays of one) with this stride, where WGSL would lay it out otherwise.
pub fn turn_matrix(m: &mut Module, t: &mut Turned, ty: u32, stride: u32, by_rows: bool) -> Result<Option<u32>, String> {
    let Some(found) = m.code.iter().find(|i| matches!(i.op, TYPE_MATRIX | TYPE_ARRAY | TYPE_RUNTIME_ARRAY) && i.args.first() == Some(&ty)).cloned() else {
        return Ok(None);
    };
    if found.op != TYPE_MATRIX {
        let Some(inner) = turn_matrix(m, t, found.args[1], stride, by_rows)? else { return Ok(None) };
        let length = found.args.get(2).copied();
        let outer = m.decoration(ty, ARRAY_STRIDE).ok_or("an array of matrices with no stride")?;
        let id = array_of(m, found.op, inner, length, outer);
        t.kinds.insert(id, Kind::Array(inner, found.args[1], length));
        return Ok(Some(id));
    }
    let (column, columns) = (found.args[1], found.args[2]);
    let vector = m.all(TYPE_VECTOR, 3).find(|v| v.args[0] == column).ok_or("a matrix of no vectors")?.args.clone();
    let (scalar, rows) = (vector[1], vector[2]);
    let natural = if rows == 2 { 8 } else { 16 };
    if !by_rows && stride == natural {
        return Ok(None);
    }
    if m.all(TYPE_FLOAT, 2).find(|f| f.args[0] == scalar).map(|f| f.args[1]) != Some(32) || stride % 4 != 0 || stride > 16 {
        return Err(format!("a matrix in a block with a stride of {stride} bytes that WGSL has no layout for"));
    }
    let width = stride / 4;
    let lies = Lies { columns, rows, by_rows, scalar, width };
    let major = m.declare(TYPE_VECTOR, &[scalar, width], 0);
    let int = m.declare(TYPE_INT, &[32, 0], 0);
    let count = m.declare(CONSTANT, &[int, if by_rows { rows } else { columns }], 1);
    let id = array_of(m, TYPE_ARRAY, major, Some(count), stride);
    t.kinds.insert(id, Kind::Matrix(lies));
    Ok(Some(id))
}
