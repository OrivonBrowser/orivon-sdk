//! Matrices and arrays in a block lie as SPIR-V says: a matrix row by row, or with columns further apart than
//! WGSL puts them, and an array with its elements spaced by 16 bytes (std140). WGSL has no word for either, so
//! such a member gets a type that fills the space (turned.rs), and every load and store goes through the
//! program's own (values.rs).

use std::collections::HashMap;

use crate::emit::*;
use crate::ir::*;
use crate::turned::{places, turn_type, Kind, Lies, Turned};
use crate::values::{read, store};

const ARRAY_LENGTH: u16 = 68;
const BLOCK_CLASSES: [u32; 3] = [2, 9, 12];

/// A pointer into a turned matrix that no SPIR-V pointer can stand for.
#[derive(Clone, Copy)]
struct Column {
    matrix: u32,
    column: u32,
    lies: Lies,
    class: u32,
}

/// A pointer to a vector that lies in the buffer as numbers of its own, one member each.
#[derive(Clone)]
struct Split {
    path: Vec<u32>,
    first: u32,
    n: u32,
    scalar: u32,
    class: u32,
}

/// A pointer to number `k` of a split vector.
fn number(e: &mut Emit, s: &Split, k: u32) -> u32 {
    let pointer = e.m.declare(TYPE_POINTER, &[s.class, s.scalar], 0);
    let mut path = s.path.clone();
    path.push(e.ubits(s.first + k, 1));
    e.op(ACCESS_CHAIN, pointer, &path)
}

pub fn apply(m: &mut Module) -> Result<(), String> {
    let blocks: Vec<(u32, u32, u32)> = m
        .all(VARIABLE, 3)
        .filter(|v| BLOCK_CLASSES.contains(&v.args[2]))
        .filter_map(|v| m.all(TYPE_POINTER, 3).find(|p| p.args[0] == v.args[0]).map(|p| (v.args[1], p.args[2], v.args[2])))
        .collect();
    let mut turned = Turned::default();
    for &(_, pointee, _) in &blocks {
        turn_type(m, &mut turned, pointee)?;
    }
    if turned.mem.is_empty() {
        return Ok(());
    }
    rewrite(m, &turned, &blocks)
}

fn rewrite(m: &mut Module, t: &Turned, blocks: &[(u32, u32, u32)]) -> Result<(), String> {
    let types = types_of(m);
    let constants = m.constants();
    let pointers: HashMap<u32, (u32, u32)> = m.all(TYPE_POINTER, 3).map(|p| (p.args[0], (p.args[1], p.args[2]))).collect();
    let body = m.code.split_off(m.functions_at());
    let mut e = Emit { m, out: Vec::with_capacity(body.len()), types };
    // pointer id -> (buffer type it points to, program type, storage class)
    let mut into: HashMap<u32, (u32, u32, u32)> = HashMap::new();
    let mut columns: HashMap<u32, Column> = HashMap::new();
    for &(var, pointee, class) in blocks {
        if let Some(&mem) = t.mem.get(&pointee) {
            let pointer = e.m.declare(TYPE_POINTER, &[class, mem], 0);
            let at = e.m.code.iter().position(|i| i.op == VARIABLE && i.args.get(1) == Some(&var)).ok_or("lost a variable")?;
            let mut found = e.m.code.remove(at);
            found.args[0] = pointer;
            e.m.code.push(found);
            into.insert(var, (mem, pointee, class));
        }
    }
    let mut splits: HashMap<u32, Split> = HashMap::new();
    for mut i in body {
        // A member is named by its number in the program's struct: ArrayLength's, in the buffer's.
        if i.op == ARRAY_LENGTH && i.args.len() >= 4 {
            if let Some(Kind::Struct(members)) = into.get(&i.args[2]).and_then(|x| t.kinds.get(&x.0)) {
                i.args[3] = places(members).nth(i.args[3] as usize).map_or(i.args[3], |x| x.0);
            }
        }
        let a = &i.args;
        match i.op {
            ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN if a.len() >= 4 && (into.contains_key(&a[2]) || columns.contains_key(&a[2])) => {
                let (result_type, id) = (a[0], a[1]);
                let &(_, value) = pointers.get(&result_type).ok_or("a chain of no pointer type")?;
                if let Some(c) = columns.get(&a[2]).copied() {
                    let chain = element(c, a[3]);
                    e.op_as(ACCESS_CHAIN, result_type, id, &chain);
                    continue;
                }
                let (mut mem, _, class) = into[&a[2]];
                let mut path = vec![a[2]];
                let mut column = None;
                let mut plain = false;
                let mut split: Option<Split> = None;
                for &index in &a[3..] {
                    if let Some(s) = split.take() {
                        let k = *constants.get(&index).filter(|&&k| k < s.n).ok_or("a component picked by the shader of a vector that WGSL cannot place in the buffer")?;
                        path = s.path;
                        path.push(e.ubits(s.first + k, 1));
                        plain = true;
                        continue;
                    }
                    if plain {
                        path.push(index);
                        continue;
                    }
                    if let Some(c) = column {
                        path = element(c, index);
                        column = None;
                        plain = true;
                        continue;
                    }
                    match t.kinds.get(&mem) {
                        Some(Kind::Struct(members)) => {
                            let k = *constants.get(&index).ok_or("a struct member named by no constant")? as usize;
                            let (at, x) = places(members).nth(k).ok_or("a struct member past the end")?;
                            if x.parts > 1 {
                                split = Some(Split { path: path.clone(), first: at, n: x.parts, scalar: x.inner, class });
                                mem = x.own;
                                continue;
                            }
                            path.push(e.ubits(at, 1));
                            mem = x.inner;
                            plain = x.inner == x.own;
                        }
                        Some(Kind::Array(next, _, _)) => {
                            path.push(index);
                            mem = *next;
                        }
                        Some(Kind::Wide(next, _, _, n)) => {
                            path.push(index);
                            mem = *next;
                            // One number of the widened element is a pointer of its own.
                            if *n == 1 {
                                path.push(e.ubits(0, 1));
                                plain = true;
                            }
                        }
                        None if e.declared(mem).is_some_and(|t| t.op == TYPE_VECTOR) => {
                            path.push(index);
                            plain = true;
                        }
                        Some(Kind::Matrix(lies)) => {
                            let matrix = chain_of(&mut e, class, mem, &path);
                            column = Some(Column { matrix, column: index, lies: *lies, class });
                        }
                        _ => return Err("a chain into a matrix in a block that is not understood".into()),
                    }
                }
                if let Some(s) = split {
                    splits.insert(id, s);
                } else if let Some(c) = column {
                    columns.insert(id, c);
                } else if plain {
                    e.op_as(ACCESS_CHAIN, result_type, id, &path);
                } else {
                    let pointer = e.m.declare(TYPE_POINTER, &[class, mem], 0);
                    e.op_as(ACCESS_CHAIN, pointer, id, &path);
                    into.insert(id, (mem, value, class));
                }
            }
            LOAD if a.len() >= 3 && splits.contains_key(&a[2]) => {
                let s = splits[&a[2]].clone();
                let parts: Vec<u32> = (0..s.n)
                    .map(|k| {
                        let at = number(&mut e, &s, k);
                        e.op(LOAD, s.scalar, &[at])
                    })
                    .collect();
                e.op_as(COMPOSITE_CONSTRUCT, a[0], a[1], &parts);
            }
            STORE if a.len() >= 2 && splits.contains_key(&a[0]) => {
                let s = splits[&a[0]].clone();
                for k in 0..s.n {
                    let part = e.op(COMPOSITE_EXTRACT, s.scalar, &[a[1], k]);
                    let at = number(&mut e, &s, k);
                    e.out.push(inst(STORE, &[at, part]));
                }
            }
            ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN if a.len() == 4 && splits.contains_key(&a[2]) => {
                let s = &splits[&a[2]];
                let k = *constants.get(&a[3]).filter(|&&k| k < s.n).ok_or("a component picked by the shader of a vector that WGSL cannot place in the buffer")?;
                let (mut path, first) = (s.path.clone(), s.first);
                path.push(e.ubits(first + k, 1));
                e.op_as(ACCESS_CHAIN, a[0], a[1], &path);
            }
            LOAD if a.len() >= 3 && columns.contains_key(&a[2]) => {
                let c = columns[&a[2]];
                let parts: Vec<u32> = (0..c.lies.rows).map(|r| load_element(&mut e, c, r)).collect();
                e.op_as(COMPOSITE_CONSTRUCT, a[0], a[1], &parts);
            }
            LOAD if a.len() >= 3 && into.contains_key(&a[2]) => {
                let (mem, value, _) = into[&a[2]];
                let loaded = e.op(LOAD, mem, &[a[2]]);
                read(&mut e, t, &constants, loaded, mem, value, a[1])?;
            }
            STORE if a.len() >= 2 && columns.contains_key(&a[0]) => {
                let c = columns[&a[0]];
                for r in 0..c.lies.rows {
                    let part = e.op(COMPOSITE_EXTRACT, c.lies.scalar, &[a[1], r]);
                    let row = e.ubits(r, 1);
                    let chain = element(c, row);
                    let pointer = e.m.declare(TYPE_POINTER, &[c.class, c.lies.scalar], 0);
                    let at = e.op(ACCESS_CHAIN, pointer, &chain);
                    e.out.push(inst(STORE, &[at, part]));
                }
            }
            STORE if a.len() >= 2 && into.contains_key(&a[0]) => {
                let (mem, value, class) = into[&a[0]];
                store(&mut e, t, &constants, (a[0], class), a[1], value, mem)?;
            }
            COPY_MEMORY | FUNCTION_CALL if a.iter().any(|x| into.contains_key(x) || columns.contains_key(x) || splits.contains_key(x)) => {
                return Err("a matrix in a block, row by row or with wide columns, copied or passed by pointer".into());
            }
            _ => e.out.push(i),
        }
    }
    let out = std::mem::take(&mut e.out);
    m.code.extend(out);
    Ok(())
}

fn chain_of(e: &mut Emit, class: u32, mem: u32, path: &[u32]) -> u32 {
    if path.len() == 1 {
        return path[0];
    }
    let pointer = e.m.declare(TYPE_POINTER, &[class, mem], 0);
    e.op(ACCESS_CHAIN, pointer, path)
}

/// The operands of a chain to row `row` of a column.
fn element(c: Column, row: u32) -> Vec<u32> {
    if c.lies.by_rows {
        vec![c.matrix, row, c.column]
    } else {
        vec![c.matrix, c.column, row]
    }
}

fn load_element(e: &mut Emit, c: Column, row: u32) -> u32 {
    let row = e.ubits(row, 1);
    let chain = element(c, row);
    let pointer = e.m.declare(TYPE_POINTER, &[c.class, c.lies.scalar], 0);
    let at = e.op(ACCESS_CHAIN, pointer, &chain);
    e.op(LOAD, c.lies.scalar, &[at])
}
