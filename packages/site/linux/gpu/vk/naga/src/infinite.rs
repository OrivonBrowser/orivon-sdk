//! Infinities and NaNs written as numbers. WGSL has neither among its constants, but a shader may make them of their
//! bits as it runs: the translator is given a finite number no shader is likely to have, and where that is written the
//! text then has a call.

use crate::emit::BITCAST;
use crate::ir::*;

/// What stands for infinity, for minus infinity and for a NaN until the text is there.
const STANDS: [u32; 3] = [0x7f6d_2c1b, 0x7f6d_2c2d, 0x7f6d_2c3f];
const NAMES: [&str; 3] = ["orivon_infinity", "orivon_minus_infinity", "orivon_nan"];
const BITS: [&str; 3] = ["0x7f800000u", "0xff800000u", "0x7fc00000u"];

/// Puts them in, and says which of the three there are.
pub fn stand_in(m: &mut Module) -> [bool; 3] {
    let floats: Vec<u32> = m.all(TYPE_FLOAT, 2).filter(|t| t.args[1] == 32).map(|t| t.args[0]).collect();
    // The bits of one, turned into a float as the shader runs, are worked out ahead by the browser's compiler.
    let constants = m.constants();
    for at in 0..m.code.len() {
        let i = &m.code[at];
        let Some(&bits) = i.args.get(2).and_then(|v| constants.get(v)).filter(|b| **b & 0x7f80_0000 == 0x7f80_0000) else { continue };
        if i.op == BITCAST && floats.contains(&i.args[0]) {
            let (ty, id, before) = (i.args[0], i.args[1], m.code.len());
            let number = m.declare(CONSTANT, &[ty, bits], 1);
            let now = at + m.code.len() - before;
            m.code[now] = inst(COPY_OBJECT, &[ty, id, number]);
        }
    }
    let mut found = [false; 3];
    let mut named = Vec::new();
    for i in m.code.iter_mut().filter(|i| i.op == CONSTANT && i.args.len() == 3 && floats.contains(&i.args[0])) {
        let which = match i.args[2] {
            0x7f80_0000 => 0,
            0xff80_0000 => 1,
            bits if bits & 0x7fff_ffff > 0x7f80_0000 => 2,
            _ => continue,
        };
        found[which] = true;
        i.args[2] = STANDS[which];
        named.push(i.args[1]);
    }
    // A constant with a name is declared, where no function can be called; one without is written where it is used.
    m.code.retain(|i| !(i.op == NAME && i.args.first().is_some_and(|id| named.contains(id))));
    found
}

pub fn spelled(mut wgsl: String, found: [bool; 3]) -> String {
    for k in (0..3).filter(|&k| found[k]) {
        wgsl = wgsl.replace(&format!("{}f", f32::from_bits(STANDS[k])), &format!("{}()", NAMES[k]));
        // Read from a variable, so that no compiler works it out ahead.
        wgsl.push_str(&format!("\nvar<private> {0}_bits: u32 = {1};\nfn {0}() -> f32 {{ return bitcast<f32>({0}_bits); }}\n", NAMES[k], BITS[k]));
    }
    wgsl
}
