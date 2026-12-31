//! Several storage blocks at one binding, each reading the same bytes as another type (Slang's ByteAddressBuffer,
//! ggml's packed views). WGSL has one variable a binding, so where every block is an array of 32-bit numbers or vectors
//! of them, all become one array of unsigned integers, and what the shader reads and writes is put together of those.

use std::collections::{BTreeMap, HashMap};

use crate::emit::*;
use crate::ir::*;

const RUNTIME_ARRAY: u16 = 29;
const MEMBER_DECORATE: u16 = 72;
const DEC_BLOCK: u32 = 2;
const DEC_BUFFER_BLOCK: u32 = 3;
const DEC_ARRAY_STRIDE: u32 = 6;
const DEC_OFFSET: u32 = 35;
const CLASS_UNIFORM: u32 = 2;
const CLASS_STORAGE_BUFFER: u32 = 12;
const IADD: u16 = 128;
const UDIV: u16 = 134;
const IMUL: u16 = 132;

/// One block: its variable, the type of an element, and the words from one element to the next.
#[derive(Clone, Copy)]
struct View {
    element: u32,
    stride: u32,
    /// The variable that stands for all of its binding, a pointer to one word of it, and its struct's member 0.
    words: u32,
    word: u32,
}

/// A place the shader reaches: what it holds, and the number of its first word.
struct Reached {
    view: View,
    ty: u32,
    at: u32,
}

fn view_of(m: &Module, var: &Inst) -> Option<(u32, u32, u32)> {
    let pointer = m.all(TYPE_POINTER, 3).find(|p| p.args[0] == var.args[0])?;
    let block = m.all(TYPE_STRUCT, 2).find(|s| s.args[0] == pointer.args[2] && s.args.len() == 2)?;
    let array = m.all(RUNTIME_ARRAY, 2).find(|a| a.args[0] == block.args[1])?;
    let offset = m.all(MEMBER_DECORATE, 4).find(|d| d.args[0] == block.args[0] && d.args[2] == DEC_OFFSET).map_or(0, |d| d.args[3]);
    let stride = m.decoration(array.args[0], DEC_ARRAY_STRIDE)?;
    let scalar = m.all(TYPE_VECTOR, 3).find(|v| v.args[0] == array.args[1]).map_or(array.args[1], |v| v.args[1]);
    let number = m.code.iter().any(|t| matches!(t.op, TYPE_INT | TYPE_FLOAT) && t.args[0] == scalar && t.args[1] == 32);
    (offset == 0 && stride % 4 == 0 && number).then_some((block.args[0], array.args[1], stride / 4))
}

/// The variables of a binding that several share, where all are arrays of numbers and only read, written and measured.
fn shared(m: &mut Module) -> HashMap<u32, View> {
    let mut bindings: BTreeMap<(u32, u32), Vec<Inst>> = BTreeMap::new();
    for v in m.all(VARIABLE, 3).filter(|v| matches!(v.args[2], CLASS_UNIFORM | CLASS_STORAGE_BUFFER)) {
        if let (Some(set), Some(binding)) = (m.decoration(v.args[1], DEC_DESCRIPTOR_SET), m.decoration(v.args[1], DEC_BINDING)) {
            bindings.entry((set, binding)).or_default().push(v.clone());
        }
    }
    let mut out = HashMap::new();
    for ((set, binding), vars) in bindings.into_iter().filter(|(_, v)| v.len() > 1) {
        let Some(views) = vars.iter().map(|v| view_of(m, v)).collect::<Option<Vec<_>>>() else { continue };
        let ids: Vec<u32> = vars.iter().map(|v| v.args[1]).collect();
        let body = m.functions_at();
        let chains: Vec<u32> = m.code[body..].iter().filter(|i| matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && ids.contains(&i.args[2])).map(|i| i.args[1]).collect();
        // Whatever else is done with a block or a place in it (an atomic, a call) keeps the binding as it is: refused by name.
        let plain = m.code[body..].iter().all(|i| {
            let of = |id: &u32| ids.contains(id) || chains.contains(id);
            match i.op {
                LOAD => !ids.contains(&i.args[2]),
                STORE => !ids.contains(&i.args[0]) && !of(&i.args[1]),
                ARRAY_LENGTH => true,
                ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN => !chains.contains(&i.args[2]) && (!ids.contains(&i.args[2]) || matches!(i.args.len(), 5 | 6)),
                _ => !i.args.iter().any(of),
            }
        });
        if !plain {
            continue;
        }
        let class = vars[0].args[2];
        let kind = m.all(DECORATE, 2).find(|d| d.args[0] == views[0].0 && matches!(d.args[1], DEC_BLOCK | DEC_BUFFER_BLOCK)).map_or(DEC_BLOCK, |d| d.args[1]);
        let uint = m.declare(TYPE_INT, &[32, 0], 0);
        let word = m.declare(TYPE_POINTER, &[class, uint], 0);
        let (array, block, pointer, words) = (m.fresh(), m.fresh(), m.fresh(), m.fresh());
        let end = m.functions_at();
        m.code.splice(end..end, [
            inst(RUNTIME_ARRAY, &[array, uint]),
            inst(TYPE_STRUCT, &[block, array]),
            inst(TYPE_POINTER, &[pointer, class, block]),
            inst(VARIABLE, &[pointer, words, class]),
        ]);
        m.code.retain(|i| !(i.op == VARIABLE && ids.contains(&i.args[1])) && !(i.op == DECORATE && ids.contains(&i.args[0])));
        let at = m.code.iter().position(|i| i.op == DECORATE).unwrap_or(0);
        m.code.splice(at..at, [
            inst(DECORATE, &[array, DEC_ARRAY_STRIDE, 4]),
            inst(MEMBER_DECORATE, &[block, 0, DEC_OFFSET, 0]),
            inst(DECORATE, &[block, kind]),
            inst(DECORATE, &[words, DEC_DESCRIPTOR_SET, set]),
            inst(DECORATE, &[words, DEC_BINDING, binding]),
        ]);
        for (id, (_, element, stride)) in ids.into_iter().zip(views) {
            out.insert(id, View { element, stride, words, word });
        }
    }
    out
}

pub fn apply(m: &mut Module) -> Result<(), String> {
    let views = shared(m);
    if views.is_empty() {
        return Ok(());
    }
    // Every entry point lists the new variables, as those of 1.4 have to; the old are in no list a 1.3 module needs.
    for i in m.code.iter_mut().filter(|i| i.op == ENTRY_POINT) {
        i.args.retain(|a| !views.contains_key(a));
    }
    let types = types_of(m);
    let body = m.code.split_off(m.functions_at());
    let mut e = Emit { m, out: Vec::with_capacity(body.len() * 2), types };
    let mut reached: HashMap<u32, Reached> = HashMap::new();
    for i in body {
        let a = &i.args;
        match i.op {
            ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN if views.contains_key(&a[2]) => {
                let view = views[&a[2]];
                let uint = e.uint(1);
                let stride = e.ubits(view.stride, 1);
                let which = e.op(BITCAST, uint, &[a[4]]);
                let mut at = e.op(IMUL, uint, &[which, stride]);
                let mut ty = view.element;
                if let Some(&component) = a.get(5) {
                    let component = e.op(BITCAST, uint, &[component]);
                    at = e.op(IADD, uint, &[at, component]);
                    ty = e.shape(ty)?.scalar;
                }
                reached.insert(a[1], Reached { view, ty, at });
            }
            LOAD if reached.contains_key(&a[2]) => {
                let place = &reached[&a[2]];
                let s = e.shape(place.ty)?;
                let uint = e.uint(1);
                let parts: Vec<u32> = (0..s.n)
                    .map(|k| {
                        let word = word(&mut e, place, k);
                        e.op(LOAD, uint, &[word])
                    })
                    .collect();
                let whole = if s.n == 1 { parts[0] } else { let ty = e.uint(s.n); e.op(COMPOSITE_CONSTRUCT, ty, &parts) };
                e.op_as(if s.scalar == uint { COPY_OBJECT } else { BITCAST }, a[0], a[1], &[whole]);
            }
            STORE if reached.contains_key(&a[0]) => {
                let place = &reached[&a[0]];
                let s = e.shape(place.ty)?;
                let uint = e.uint(1);
                for k in 0..s.n {
                    let mut part = if s.n == 1 { a[1] } else { e.op(COMPOSITE_EXTRACT, s.scalar, &[a[1], k]) };
                    if s.scalar != uint {
                        part = e.op(BITCAST, uint, &[part]);
                    }
                    let word = word(&mut e, place, k);
                    e.out.push(inst(STORE, &[word, part]));
                }
            }
            ARRAY_LENGTH if views.contains_key(&a[2]) => {
                let view = views[&a[2]];
                let uint = e.uint(1);
                let all = e.op(ARRAY_LENGTH, uint, &[view.words, 0]);
                let stride = e.ubits(view.stride, 1);
                e.op_as(UDIV, a[0], a[1], &[all, stride]);
            }
            _ => e.out.push(i),
        }
    }
    let out = std::mem::take(&mut e.out);
    m.code.extend(out);
    Ok(())
}

/// A pointer to the `k`th word of a place.
fn word(e: &mut Emit, place: &Reached, k: u32) -> u32 {
    let uint = e.uint(1);
    let none = e.ubits(0, 1);
    let mut at = place.at;
    if k > 0 {
        let more = e.ubits(k, 1);
        at = e.op(IADD, uint, &[at, more]);
    }
    e.op(ACCESS_CHAIN, place.view.word, &[place.view.words, none, at])
}
