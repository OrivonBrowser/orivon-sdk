//! Arrays of descriptors become a variable an element: WebGPU has no binding arrays. Vulkan lets such an
//! array be indexed only by constants where the dynamic-indexing features are not offered.

use std::collections::HashMap;

use crate::dynamic::Dynamic;
use crate::ir::*;

/// Where the elements after the first of (set, binding) are bound: `base + 2 * (element - 1)`.
pub type Bases = HashMap<(u32, u32), u32>;

/// Answers the binding each new variable takes, where it is not the program's own doubled.
pub fn split(m: &mut Module, bases: &Bases) -> Result<HashMap<u32, u32>, String> {
    let mut placed = HashMap::new();
    let constants = m.constants();
    let arrays: HashMap<u32, (u32, u32)> =
        m.all(TYPE_ARRAY, 3).map(|i| (i.args[0], (i.args[1], i.args[2]))).collect();
    let pointers: HashMap<u32, (u32, u32)> =
        m.all(TYPE_POINTER, 3).map(|i| (i.args[0], (i.args[1], i.args[2]))).collect();
    let variables: Vec<(u32, u32, u32)> = m
        .all(VARIABLE, 3)
        .filter_map(|i| {
            let (class, pointee) = *pointers.get(&i.args[0])?;
            let (element, length) = *arrays.get(&pointee)?;
            let count = *constants.get(&length)?;
            matches!(i.args[2], 0 | 2 | 12).then_some(())?;
            let _ = class;
            Some((i.args[1], element, count))
        })
        .collect();
    let mut elements: HashMap<u32, Vec<u32>> = HashMap::new();
    for (var, element, count) in variables {
        let (Some(set), Some(binding)) = (m.decoration(var, DEC_DESCRIPTOR_SET), m.decoration(var, DEC_BINDING)) else {
            continue;
        };
        if count == 0 || count > 1024 {
            return Err("an array of descriptors of no fixed size".into());
        }
        let class = m.all(VARIABLE, 3).find(|i| i.args[1] == var).map_or(0, |i| i.args[2]);
        let base = bases.get(&(set, binding)).copied();
        if count > 1 && base.is_none() {
            return Err(format!("set {set} binding {binding} is an array the layout does not have"));
        }
        let pointer = m.declare(TYPE_POINTER, &[class, element], 0);
        let ids: Vec<u32> = (0..count).map(|_| m.fresh()).collect();
        // The pointer type may be new and stand at the end of the types: the variables follow it there.
        let at = m.code.iter().position(|i| i.op == VARIABLE && i.args.get(1) == Some(&var)).ok_or("lost a variable")?;
        m.code.remove(at);
        let end = m.functions_at();
        for (k, id) in ids.iter().enumerate() {
            m.code.insert(end + k, inst(VARIABLE, &[pointer, *id, class]));
        }
        let decorations: Vec<Inst> = m.all(DECORATE, 2).filter(|i| i.args[0] == var).cloned().collect();
        m.code.retain(|i| !(matches!(i.op, DECORATE | NAME) && i.args.first() == Some(&var)));
        let mut copies = Vec::new();
        for (k, id) in ids.iter().enumerate() {
            for d in &decorations {
                let mut d = d.clone();
                d.args[0] = *id;
                copies.push(d);
            }
            if k > 0 {
                placed.insert(*id, base.unwrap_or(0) + 2 * (k as u32 - 1));
            }
        }
        let first = m.code.iter().position(|i| i.op == DECORATE).ok_or("lost a decoration")?;
        m.code.splice(first..first, copies);
        m.interface(var, &ids, false);
        elements.insert(var, ids);
    }
    if elements.is_empty() {
        return Ok(placed);
    }
    let mut renamed: HashMap<u32, u32> = HashMap::new();
    let mut dynamic = Dynamic::declare(m, &elements, &constants)?;
    let mut out = Vec::with_capacity(m.code.len());
    for mut i in std::mem::take(&mut m.code) {
        let pointers: std::ops::Range<usize> = match i.op {
            LOAD | ARRAY_LENGTH | COPY_OBJECT | IMAGE_TEXEL_POINTER => 2..3,
            STORE => 0..1,
            COPY_MEMORY => 0..2,
            FUNCTION_CALL => 3..i.args.len(),
            ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN => 2..3,
            _ => 0..0,
        };
        for k in pointers.clone() {
            if let Some(a) = i.args.get_mut(k) {
                if let Some(to) = renamed.get(a) {
                    *a = *to;
                }
            }
        }
        if dynamic.take(m, &i, &mut out)? {
            continue;
        }
        if matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.len() >= 4 {
            if let Some(ids) = elements.get(&i.args[2]) {
                if i.args.len() == 4 && dynamic.chain(i.args[1], ids, i.args[3]) {
                    continue;
                }
                let index = constants.get(&i.args[3]).ok_or("an array of descriptors indexed by a value that is not constant")?;
                let element = *ids.get(*index as usize).ok_or("an array of descriptors indexed past its end")?;
                if i.args.len() == 4 {
                    renamed.insert(i.args[1], element);
                    continue;
                }
                i.args[2] = element;
                i.args.remove(3);
            }
        } else if pointers.clone().any(|k| i.args.get(k).is_some_and(|a| elements.contains_key(a))) {
            return Err("an array of descriptors used whole".into());
        }
        out.push(i);
    }
    m.code = out;
    // The array types of what was split must go: naga names a binding array where one is declared.
    let gone: Vec<u32> = pointers
        .iter()
        .filter(|(id, (_, pointee))| {
            arrays.contains_key(pointee) && !m.code.iter().any(|i| i.op == VARIABLE && i.args.first() == Some(*id))
        })
        .flat_map(|(id, (class, pointee))| matches!(class, 0 | 2 | 12).then_some([*id, *pointee]))
        .flatten()
        .collect();
    m.code.retain(|i| !(matches!(i.op, TYPE_ARRAY | TYPE_POINTER | DECORATE) && i.args.first().is_some_and(|a| gone.contains(a))));
    Ok(placed)
}
