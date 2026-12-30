//! gl_SampleMask and gl_SampleMaskIn are arrays of one word in SPIR-V and one number in WGSL.

use crate::ir::*;

const BITCAST: u16 = 124;

const DEC_SAMPLE_MASK: u32 = 20;

pub fn apply(m: &mut Module) {
    let marked: Vec<u32> = m.all(DECORATE, 3).filter(|d| d.args[1] == DEC_BUILTIN && d.args[2] == DEC_SAMPLE_MASK).map(|d| d.args[0]).collect();
    for var in marked {
        let Some((pointer, class)) = m.all(VARIABLE, 3).find(|v| v.args[1] == var).map(|v| (v.args[0], v.args[2])) else { continue };
        let Some(array) = m.all(TYPE_POINTER, 3).find(|p| p.args[0] == pointer).map(|p| p.args[2]) else { continue };
        let Some(element) = m.all(TYPE_ARRAY, 3).find(|a| a.args[0] == array).map(|a| a.args[1]) else { continue };
        // Used whole (a load or a store of the array), it is left for the translator to refuse.
        let whole = m.code.iter().any(|i| (i.op == LOAD && i.args.get(2) == Some(&var)) || (i.op == STORE && i.args.first() == Some(&var)));
        if whole {
            continue;
        }
        let chains: Vec<u32> = m
            .code
            .iter()
            .filter(|i| matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.len() == 4 && i.args[2] == var)
            .map(|i| i.args[1])
            .collect();
        // Unsigned in WGSL, signed in GLSL: what is loaded and stored is cast.
        let word = m.declare(TYPE_INT, &[32, 0], 0);
        let held = m.declare(TYPE_POINTER, &[class, word], 0);
        m.code.retain(|i| !(i.op == VARIABLE && i.args.get(1) == Some(&var)) && !(matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.get(2) == Some(&var)));
        let end = m.functions_at();
        m.code.insert(end, inst(VARIABLE, &[held, var, class]));
        let code = std::mem::take(&mut m.code);
        for mut i in code {
            if i.op == LOAD && i.args.len() >= 3 && chains.contains(&i.args[2]) && element != word {
                let raw = m.fresh();
                let result = i.args[1];
                m.code.push(inst(LOAD, &[word, raw, var]));
                m.code.push(inst(BITCAST, &[element, result, raw]));
                continue;
            }
            if i.op == STORE && i.args.len() >= 2 && chains.contains(&i.args[0]) {
                if element != word {
                    let raw = m.fresh();
                    m.code.push(inst(BITCAST, &[word, raw, i.args[1]]));
                    i.args[1] = raw;
                }
                i.args[0] = var;
            }
            if i.op == LOAD && i.args.len() >= 3 && chains.contains(&i.args[2]) {
                i.args[2] = var;
            }
            m.code.push(i);
        }
    }
}
