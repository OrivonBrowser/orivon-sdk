//! A fragment input may have fewer components than the vertex output it reads, in Vulkan; WebGPU wants the two
//! the same. The display says how wide each output is, and a narrower input is declared as wide and cut after.

use std::collections::HashMap;

use crate::emit::*;
use crate::ir::*;

const DEC_LOCATION: u32 = 30;
const DEC_COMPONENT: u32 = 31;

/// Location -> components of the vertex output there.
pub type Widths = HashMap<u32, u32>;

pub fn apply(m: &mut Module, widths: &Widths) {
    let mut wide: HashMap<u32, (u32, u32)> = HashMap::new();
    let inputs: Vec<(u32, u32)> = m.all(VARIABLE, 3).filter(|v| v.args[2] == CLASS_INPUT).map(|v| (v.args[1], v.args[0])).collect();
    for (var, pointer) in inputs {
        let Some(&want) = m.decoration(var, DEC_LOCATION).and_then(|l| widths.get(&l)) else { continue };
        if m.decoration(var, DEC_COMPONENT).is_some() {
            continue;
        }
        let Some(ty) = m.all(TYPE_POINTER, 3).find(|p| p.args[0] == pointer).map(|p| p.args[2]) else { continue };
        let (scalar, n) = m.all(TYPE_VECTOR, 3).find(|v| v.args[0] == ty).map_or((ty, 1), |v| (v.args[1], v.args[2]));
        if n >= want || want > 4 || !m.code.iter().any(|i| matches!(i.op, 21 | 22) && i.args.first() == Some(&scalar)) {
            continue;
        }
        let Some(at) = m.code.iter().position(|i| i.op == VARIABLE && i.args.get(1) == Some(&var)) else { continue };
        let (vector, wider) = (m.fresh(), m.fresh());
        m.code[at].args[0] = wider;
        m.code.splice(at..at, [inst(TYPE_VECTOR, &[vector, scalar, want]), inst(TYPE_POINTER, &[wider, CLASS_INPUT, vector])]);
        wide.insert(var, (vector, n));
    }
    if wide.is_empty() {
        return;
    }
    let types = types_of(m);
    let body = m.code.split_off(m.functions_at());
    let mut e = Emit { m, out: Vec::with_capacity(body.len()), types };
    for i in body {
        match wide.get(i.args.get(2).unwrap_or(&0)).filter(|_| i.op == LOAD) {
            Some(&(vector, n)) => {
                let whole = e.op(LOAD, vector, &i.args[2..]);
                if n == 1 {
                    e.op_as(COMPOSITE_EXTRACT, i.args[0], i.args[1], &[whole, 0]);
                } else {
                    let mut operands = vec![whole, whole];
                    operands.extend(0..n);
                    e.op_as(VECTOR_SHUFFLE, i.args[0], i.args[1], &operands);
                }
            }
            None => e.out.push(i),
        }
    }
    let out = std::mem::take(&mut e.out);
    m.code.extend(out);
}
