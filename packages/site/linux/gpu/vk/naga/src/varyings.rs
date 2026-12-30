//! WGSL takes only numbers and vectors between stages: an input or output that is an array, a matrix or
//! a struct with a location becomes a variable a location, copied into a private one of the old shape as the entry point begins,
//! and out of it where the entry point returns.

use crate::ir::*;

const TYPE_MATRIX: u16 = 24;
const TYPE_STRUCT: u16 = 30;
const LABEL: u16 = 248;
const RETURN: u16 = 253;
const DEC_LOCATION: u32 = 30;
const CLASS_OUTPUT: u32 = 3;
const CLASS_PRIVATE: u32 = 6;
const MEMBER_DECORATE: u16 = 72;
/// The most locations there are.
const MOST: u32 = 64;

struct Split {
    old: u32,
    output: bool,
    leaves: Vec<Leaf>,
}

/// One location of what was split: its variable, its type, a private pointer to it, and the constants that index it.
struct Leaf {
    part: u32,
    kind: u32,
    into: u32,
    path: Vec<u32>,
    decorated: Marks,
}

/// What a struct member is decorated with, which its variable must carry: (decoration, operands).
type Marks = Vec<Vec<u32>>;

fn marks(m: &Module, of: u32, member: u32) -> Marks {
    m.all(MEMBER_DECORATE, 3).filter(|d| d.args[0] == of && d.args[1] == member).map(|d| d.args[2..].to_vec()).collect()
}

/// Each number or vector in `kind`, as (the indices that lead to it, its type, its decorations).
fn leaves(m: &Module, kind: u32, path: &mut Vec<u32>, inherited: &Marks, out: &mut Vec<(Vec<u32>, u32, Marks)>) -> Result<(), String> {
    let found = m.code.iter().find(|i| matches!(i.op, TYPE_ARRAY | TYPE_MATRIX | TYPE_STRUCT) && i.args.first() == Some(&kind));
    let members: Vec<u32> = match found {
        None => Vec::new(),
        Some(i) if i.op == TYPE_STRUCT => i.args[1..].to_vec(),
        Some(i) if i.args.len() >= 3 => {
            let count = if i.op == TYPE_MATRIX { i.args[2] } else { m.constants().get(&i.args[2]).copied().unwrap_or(0) };
            vec![i.args[1]; count.min(MOST + 1) as usize]
        }
        Some(_) => Vec::new(),
    };
    if found.is_none() {
        out.push((path.clone(), kind, inherited.clone()));
    }
    let is_struct = found.is_some_and(|i| i.op == TYPE_STRUCT);
    for (k, member) in members.into_iter().enumerate() {
        if out.len() > MOST as usize || path.len() > 4 {
            return Err("an input or output of more locations than there are".into());
        }
        path.push(k as u32);
        let mut own = inherited.clone();
        if is_struct {
            own.extend(marks(m, kind, k as u32));
        }
        leaves(m, member, path, &own, out)?;
        path.pop();
    }
    Ok(())
}

fn split(m: &mut Module) -> Result<Vec<Split>, String> {
    let found: Vec<(u32, u32, u32)> = m
        .all(VARIABLE, 3)
        .filter(|i| matches!(i.args[2], CLASS_INPUT | CLASS_OUTPUT) && m.decoration(i.args[1], DEC_LOCATION).is_some())
        .map(|i| (i.args[0], i.args[1], i.args[2]))
        .collect();
    let mut out = Vec::new();
    for (pointer, old, class) in found {
        let Some(pointee) = m.all(TYPE_POINTER, 3).find(|i| i.args[0] == pointer).map(|i| i.args[2]) else { continue };
        let mut all = Vec::new();
        leaves(m, pointee, &mut Vec::new(), &Vec::new(), &mut all)?;
        if all.len() == 1 && all[0].0.is_empty() {
            continue;
        }
        let location = m.decoration(old, DEC_LOCATION).unwrap_or(0);
        let kept: Vec<Inst> = m.all(DECORATE, 2).filter(|i| i.args[0] == old && i.args[1] != DEC_LOCATION).cloned().collect();
        m.code.retain(|i| !(i.op == DECORATE && i.args.first() == Some(&old)) && !(i.op == VARIABLE && i.args.get(1) == Some(&old)));
        let whole = m.declare(TYPE_POINTER, &[CLASS_PRIVATE, pointee], 0);
        let int = m.declare(TYPE_INT, &[32, 0], 0);
        let mut made = Vec::new();
        let mut variables = vec![inst(VARIABLE, &[whole, old, CLASS_PRIVATE])];
        for (path, kind, decorated) in all {
            let one = m.declare(TYPE_POINTER, &[class, kind], 0);
            let into = m.declare(TYPE_POINTER, &[CLASS_PRIVATE, kind], 0);
            let path = path.iter().map(|&k| m.declare(CONSTANT, &[int, k], 1)).collect();
            let part = m.fresh();
            variables.push(inst(VARIABLE, &[one, part, class]));
            made.push(Leaf { part, kind, into, path, decorated });
        }
        let end = m.functions_at();
        m.code.splice(end..end, variables);
        let first = m.code.iter().position(|i| i.op == DECORATE).ok_or("lost a decoration")?;
        let mut decorations = Vec::new();
        let mut next = location;
        for leaf in &made {
            let at = leaf.decorated.iter().find(|d| d[0] == DEC_LOCATION && d.len() > 1).map_or(next, |d| d[1]);
            next = at + 1;
            decorations.push(inst(DECORATE, &[leaf.part, DEC_LOCATION, at]));
            for d in leaf.decorated.iter().filter(|d| d[0] != DEC_LOCATION) {
                let mut args = vec![leaf.part];
                args.extend(d);
                decorations.push(Inst { op: DECORATE, args });
            }
            for d in &kept {
                let mut d = d.clone();
                d.args[0] = leaf.part;
                decorations.push(d);
            }
        }
        m.code.splice(first..first, decorations);
        let parts: Vec<u32> = made.iter().map(|l| l.part).collect();
        m.interface(old, &parts, false);
        out.push(Split { old, output: class == CLASS_OUTPUT, leaves: made });
    }
    Ok(out)
}

/// A pointer to the leaf within the private copy.
fn reach(m: &mut Module, s: &Split, leaf: &Leaf, out: &mut Vec<Inst>) -> u32 {
    let at = m.fresh();
    let mut args = vec![leaf.into, at, s.old];
    args.extend(&leaf.path);
    out.push(inst(ACCESS_CHAIN, &args));
    at
}

pub fn apply(m: &mut Module) -> Result<(), String> {
    let splits = split(m)?;
    if splits.is_empty() {
        return Ok(());
    }
    let entries: Vec<u32> = m.all(ENTRY_POINT, 3).map(|i| i.args[1]).collect();
    let mut out = Vec::with_capacity(m.code.len() + 64);
    let (mut inside, mut begin) = (false, false);
    for i in std::mem::take(&mut m.code) {
        if i.op == FUNCTION {
            inside = i.args.get(1).is_some_and(|id| entries.contains(id));
            begin = inside;
        }
        // The copies in stand after the first block's variables.
        if begin && !matches!(i.op, FUNCTION | LABEL | VARIABLE) {
            begin = false;
            for s in splits.iter().filter(|s| !s.output) {
                for leaf in &s.leaves {
                    let value = m.fresh();
                    out.push(inst(LOAD, &[leaf.kind, value, leaf.part]));
                    let at = reach(m, s, leaf, &mut out);
                    out.push(inst(STORE, &[at, value]));
                }
            }
        }
        if inside && i.op == RETURN {
            for s in splits.iter().filter(|s| s.output) {
                for leaf in &s.leaves {
                    let at = reach(m, s, leaf, &mut out);
                    let value = m.fresh();
                    out.push(inst(LOAD, &[leaf.kind, value, at]));
                    out.push(inst(STORE, &[leaf.part, value]));
                }
            }
        }
        out.push(i);
    }
    m.code = out;
    Ok(())
}
