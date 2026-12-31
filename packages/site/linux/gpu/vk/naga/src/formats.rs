//! A storage image has the format of the view that is bound, as the cards read it, where the shader declares another
//! (rgba8 over a BGRA image, or a format of the same kind of numbers).

use std::collections::HashMap;

use naga::{ImageClass, Module, StorageFormat, Type, TypeInner};

/// (set, binding as bound in WGSL) to a place in FORMATS.
pub type Bound = HashMap<(u32, u32), u32>;

/// In the order of STORED in src/display/vk/agree.ts.
const FORMATS: [StorageFormat; 21] = {
    use StorageFormat::*;
    [
        Rgba8Unorm, Bgra8Unorm, Rgba8Snorm, Rgba8Uint, Rgba8Sint, Rgba16Uint, Rgba16Sint, Rgba16Float, R32Uint, R32Sint, R32Float, Rg32Uint, Rg32Sint,
        Rg32Float, Rgba32Uint, Rgba32Sint, Rgba32Float, Rgb10a2Uint, Rgb10a2Unorm, Rg11b10Ufloat, R16Float,
    ]
};

pub fn apply(module: &mut Module, bound: &Bound) {
    for (_, var) in module.global_variables.iter_mut() {
        let Some(at) = &var.binding else { continue };
        let Some(&own) = bound.get(&(at.group, at.binding)).and_then(|&n| FORMATS.get(n as usize)) else { continue };
        let ty = module.types[var.ty].clone();
        let TypeInner::Image { dim, arrayed, class: ImageClass::Storage { access, .. } } = ty.inner else { continue };
        let inner = TypeInner::Image { dim, arrayed, class: ImageClass::Storage { access, format: own } };
        var.ty = module.types.insert(Type { name: None, inner }, naga::Span::UNDEFINED);
    }
}
