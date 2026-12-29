//! gl_BaseVertex and gl_BaseInstance, which WGSL does not have: they are 0 in almost every draw (Direct3D's
//! SV_VertexID compiles to gl_VertexIndex minus the first of them), so a shader reads 0 and the display leaves out a
//! draw for which that would be wrong.

use crate::ir::*;

const BASES: [u32; 2] = [4424, 4425];
/// gl_DeviceIndex: there is one device in every group, so 0 is what it is.
const DEVICE_INDEX: u32 = 4438;
const PRIVATE: u32 = 6;

/// True where the shader reads gl_BaseVertex or gl_BaseInstance.
pub fn apply(m: &mut Module) -> bool {
    let vars: Vec<(u32, u32)> = m.all(DECORATE, 3).filter(|d| d.args[1] == DEC_BUILTIN && (BASES.contains(&d.args[2]) || d.args[2] == DEVICE_INDEX)).map(|d| (d.args[0], d.args[2])).collect();
    let mut found = false;
    for (var, builtin) in vars {
        let Some(at) = m.code.iter().position(|i| i.op == VARIABLE && i.args.len() == 3 && i.args[1] == var && i.args[2] == CLASS_INPUT) else { continue };
        let pointer = m.code[at].args[0];
        let Some(int) = m.all(TYPE_POINTER, 3).find(|p| p.args[0] == pointer).map(|p| p.args[2]) else { continue };
        let (private, zero) = (m.fresh(), m.fresh());
        m.code.splice(at..=at, [
            inst(TYPE_POINTER, &[private, PRIVATE, int]),
            inst(CONSTANT, &[int, zero, 0]),
            inst(VARIABLE, &[private, var, PRIVATE, zero]),
        ]);
        m.interface(var, &[], false);
        m.code.retain(|i| !(i.op == DECORATE && i.args.first() == Some(&var)));
        found |= builtin != DEVICE_INDEX;
    }
    found
}
