//! Rewrites SPIR-V before naga reads it, for what WebGPU has no word for:
//! combined image samplers become an image and a sampler, push constants a buffer,
//! specialization constants plain ones. Every descriptor binding N becomes 2N
//! (the sampler half of a combined one is 2N+1).

use std::collections::{HashMap, HashSet};

use crate::ir::*;
use crate::{arrays, fold, rare, reads};

pub const PUSH_BINDING: u32 = 999;

const EXECUTION_MODE: u16 = 16;
const TYPE_SAMPLER: u16 = 26;
const TYPE_FUNCTION: u16 = 33;
const CONSTANT_TRUE: u16 = 41;
const CONSTANT_FALSE: u16 = 42;
const FUNCTION_PARAMETER: u16 = 55;
const UNIFORM: u32 = 2;
const PUSH_CONSTANT: u32 = 9;
const STORAGE_BUFFER: u32 = 12;
const BUILTIN_WORKGROUP_SIZE: u32 = 25;
const MODE_LOCAL_SIZE: u32 = 17;
const DEC_NON_WRITABLE: u32 = 24;

pub struct Rewritten {
    pub module: Module,
    pub push: bool,
}

pub fn rewrite(words: &[u32], spec: &[(u32, u32)], bases: &arrays::Bases, push_as_storage: bool) -> Result<Rewritten, String> {
    let mut m = Module::parse(words)?;
    if m.code.iter().any(|i| i.args.is_empty() && matches!(i.op, DECORATE | TYPE_POINTER | VARIABLE)) {
        return Err("malformed SPIR-V".into());
    }
    rare::depth_hints(&mut m);
    let placed = arrays::split(&mut m, bases)?;
    reads::rewrite(&mut m)?;
    let head = m.head;
    let schema = m.schema;
    let code = std::mem::take(&mut m.code);
    let mut bound = m.bound;
    let mut fresh = || {
        bound += 1;
        bound - 1
    };

    // The types in play.
    let mut sampled: HashMap<u32, u32> = HashMap::new(); // sampled image type -> image type
    for i in &code {
        if i.op == TYPE_SAMPLED_IMAGE && i.args.len() >= 2 {
            sampled.insert(i.args[0], i.args[1]);
        }
    }
    let mut combined_ptr: HashMap<u32, u32> = HashMap::new(); // pointer type -> sampled image type
    for i in &code {
        if i.op == TYPE_POINTER && i.args.len() >= 3 && i.args[1] == CLASS_UNIFORM_CONSTANT && sampled.contains_key(&i.args[2]) {
            combined_ptr.insert(i.args[0], i.args[2]);
        }
    }
    // Every pointer to a combined sampler, variable or parameter, gets a sampler twin.
    let mut twin: HashMap<u32, u32> = HashMap::new();
    let mut vars: HashSet<u32> = HashSet::new();
    for i in &code {
        if (i.op == VARIABLE || i.op == FUNCTION_PARAMETER) && i.args.len() >= 2 && combined_ptr.contains_key(&i.args[0]) {
            twin.insert(i.args[1], fresh());
            if i.op == VARIABLE {
                vars.insert(i.args[1]);
            }
        }
    }
    let sampler_ty = fresh();
    let sampler_ptr = fresh();
    let mut image_ptr: HashMap<u32, u32> = HashMap::new(); // sampled image type -> pointer to its image
    for si in combined_ptr.values() {
        image_ptr.entry(*si).or_insert_with(&mut fresh);
    }

    let mut spec_of: HashMap<u32, u32> = HashMap::new(); // id -> value
    let mut push_vars: Vec<u32> = Vec::new();
    let mut set_binding: HashMap<u32, (Option<u32>, Option<u32>)> = HashMap::new();
    for i in &code {
        if i.op == DECORATE && i.args.len() >= 3 {
            match i.args[1] {
                DEC_SPEC_ID => {
                    if let Some((_, v)) = spec.iter().find(|(id, _)| *id == i.args[2]) {
                        spec_of.insert(i.args[0], *v);
                    }
                }
                DEC_DESCRIPTOR_SET => set_binding.entry(i.args[0]).or_default().0 = Some(i.args[2]),
                DEC_BINDING => set_binding.entry(i.args[0]).or_default().1 = Some(i.args[2]),
                _ => {}
            }
        }
        if i.op == VARIABLE && i.args.len() >= 3 && i.args[2] == PUSH_CONSTANT {
            push_vars.push(i.args[1]);
        }
    }
    let push_class = if push_as_storage { STORAGE_BUFFER } else { UNIFORM };

    let mut out: Vec<Inst> = Vec::with_capacity(code.len() + 32);
    let mut known = fold::Known::default();
    let mut decorated = false;
    let mut declared = false;
    let mut types_added: HashSet<u32> = HashSet::new();
    for mut i in code {
        // Decorations of our own go before the first type.
        let is_type = matches!(i.op, 19..=39);
        if !decorated && is_type {
            decorated = true;
            for v in &vars {
                if let Some((Some(set), Some(binding))) = set_binding.get(v) {
                    let at = placed.get(v).copied().unwrap_or(binding * 2);
                    out.push(inst(DECORATE, &[twin[v], DEC_DESCRIPTOR_SET, *set]));
                    out.push(inst(DECORATE, &[twin[v], DEC_BINDING, at + 1]));
                }
            }
            for v in &push_vars {
                out.push(inst(DECORATE, &[*v, DEC_DESCRIPTOR_SET, 0]));
                out.push(inst(DECORATE, &[*v, DEC_BINDING, PUSH_BINDING]));
                if push_as_storage {
                    out.push(inst(DECORATE, &[*v, DEC_NON_WRITABLE]));
                }
            }
        }
        if i.op == FUNCTION && !declared {
            declared = true;
        }
        match i.op {
            DECORATE if i.args.len() >= 3 && i.args[1] == DEC_BINDING => {
                i.args[2] = match placed.get(&i.args[0]) {
                    Some(at) => *at,
                    None => i.args[2].checked_mul(2).filter(|b| *b < PUSH_BINDING).ok_or("binding number too large")?,
                };
                out.push(i);
            }
            DECORATE if i.args.len() >= 2 && i.args[1] == DEC_SPEC_ID => {}
            48..=50 if i.args.len() >= 2 => {
                let id = i.args[1];
                let value = spec_of.get(&id).copied();
                if i.op == 50 {
                    i.op = CONSTANT;
                    if let (Some(v), Some(slot)) = (value, i.args.get_mut(2)) {
                        *slot = v;
                    }
                } else {
                    let on = value.map_or(i.op == 48, |v| v != 0);
                    i.op = if on { CONSTANT_TRUE } else { CONSTANT_FALSE };
                }
                known.see(&mut i);
                out.push(i);
            }
            51 => {
                i.op = CONSTANT_COMPOSITE;
                known.see(&mut i);
                out.push(i);
            }
            TYPE_SAMPLED_IMAGE => {
                if !types_added.contains(&sampler_ty) {
                    out.push(inst(TYPE_SAMPLER, &[sampler_ty]));
                    out.push(inst(TYPE_POINTER, &[sampler_ptr, CLASS_UNIFORM_CONSTANT, sampler_ty]));
                    types_added.insert(sampler_ty);
                }
                let si = i.args[0];
                let image = i.args[1];
                out.push(i);
                if let Some(p) = image_ptr.get(&si) {
                    out.push(inst(TYPE_POINTER, &[*p, CLASS_UNIFORM_CONSTANT, image]));
                }
            }
            TYPE_POINTER if i.args.len() >= 3 && i.args[1] == PUSH_CONSTANT => {
                i.args[1] = push_class;
                out.push(i);
            }
            // The combined pointer type has no use left once its users are split.
            TYPE_POINTER if combined_ptr.contains_key(&i.args[0]) => {}
            TYPE_FUNCTION => {
                let mut args = i.args[..2.min(i.args.len())].to_vec();
                for p in &i.args[2.min(i.args.len())..] {
                    match combined_ptr.get(p) {
                        Some(si) => args.extend([image_ptr[si], sampler_ptr]),
                        None => args.push(*p),
                    }
                }
                out.push(Inst { op: i.op, args });
            }
            VARIABLE if i.args.len() >= 3 && i.args[2] == PUSH_CONSTANT => {
                i.args[2] = push_class;
                out.push(i);
            }
            VARIABLE | FUNCTION_PARAMETER if i.args.len() >= 2 && twin.contains_key(&i.args[1]) => {
                let si = combined_ptr[&i.args[0]];
                let id = i.args[1];
                i.args[0] = image_ptr[&si];
                let op = i.op;
                out.push(i);
                let mut second = vec![sampler_ptr, twin[&id]];
                if op == VARIABLE {
                    second.push(CLASS_UNIFORM_CONSTANT);
                }
                out.push(Inst { op, args: second });
            }
            LOAD if i.args.len() >= 3 && twin.contains_key(&i.args[2]) => {
                let (si, result, pointer) = (i.args[0], i.args[1], i.args[2]);
                let image = *sampled.get(&si).ok_or("a sampler loaded as another type")?;
                let (a, b) = (fresh(), fresh());
                out.push(inst(LOAD, &[image, a, pointer]));
                out.push(inst(LOAD, &[sampler_ty, b, twin[&pointer]]));
                out.push(inst(SAMPLED_IMAGE, &[si, result, a, b]));
            }
            FUNCTION_CALL if i.args.len() >= 3 => {
                let mut args = i.args[..3].to_vec();
                for a in &i.args[3..] {
                    args.push(*a);
                    if let Some(s) = twin.get(a) {
                        args.push(*s);
                    }
                }
                out.push(Inst { op: i.op, args });
            }
            ENTRY_POINT => {
                let mut extra = Vec::new();
                // The interface list starts after the name; only there can a variable's id stand.
                let mut start = 2;
                while start < i.args.len() && i.args[start].to_le_bytes().iter().all(|b| *b != 0) {
                    start += 1;
                }
                for v in i.args.iter().skip(start + 1) {
                    if vars.contains(v) {
                        extra.push(twin[v]);
                    }
                }
                i.args.extend(extra);
                out.push(i);
            }
            _ => {
                known.see(&mut i);
                out.push(i);
            }
        }
    }

    local_size(&mut out);

    let module = Module { head, bound, schema, code: out };
    Ok(Rewritten { module, push: !push_vars.is_empty() })
}

/// naga takes a compute shader's size from its execution mode; a size set by
/// specialization constants is in the WorkgroupSize constant instead.
fn local_size(code: &mut [Inst]) {
    let Some(id) = code
        .iter()
        .find(|i| i.op == DECORATE && i.args.get(1) == Some(&DEC_BUILTIN) && i.args.get(2) == Some(&BUILTIN_WORKGROUP_SIZE))
        .map(|i| i.args[0])
    else {
        return;
    };
    let Some(parts) = code.iter().find(|i| i.op == CONSTANT_COMPOSITE && i.args.get(1) == Some(&id) && i.args.len() == 5).map(|i| i.args[2..].to_vec()) else {
        return;
    };
    let value = |part: u32| code.iter().find(|i| i.op == CONSTANT && i.args.get(1) == Some(&part)).and_then(|i| i.args.get(2).copied());
    let [Some(x), Some(y), Some(z)] = [value(parts[0]), value(parts[1]), value(parts[2])] else {
        return;
    };
    for i in code.iter_mut() {
        if i.op == EXECUTION_MODE && i.args.len() == 5 && i.args[1] == MODE_LOCAL_SIZE {
            i.args.splice(2.., [x, y, z]);
        }
    }
}
