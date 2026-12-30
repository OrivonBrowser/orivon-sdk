//! A storage block that is not declared `readonly` and that nothing writes is bound as read-only: WebGPU has no
//! writable storage in a vertex shader, and counts a writable binding as a write, which refuses the same bytes used
//! elsewhere in one pass or dispatch, where Vulkan minds neither. A storage image declared neither `readonly` nor
//! `writeonly` and used one way only is bound that way: WebGPU reads and writes one image in 32-bit formats alone.

use naga::valid::{GlobalUse, ModuleInfo};
use naga::{AddressSpace, ImageClass, Module, StorageAccess, Type, TypeInner};

/// Whether an atomic is in it: WGSL reads one through a writable binding only.
fn atomic(module: &Module, ty: &Type) -> bool {
    match ty.inner {
        TypeInner::Atomic(_) => true,
        TypeInner::Array { base, .. } | TypeInner::BindingArray { base, .. } => atomic(module, &module.types[base]),
        TypeInner::Struct { ref members, .. } => members.iter().any(|m| atomic(module, &module.types[m.ty])),
        _ => false,
    }
}

/// Storage images of both accesses, narrowed to the one the shaders use.
fn images(module: &mut Module, info: &ModuleInfo) -> bool {
    let is_image = |module: &Module, ty| matches!(module.types[ty].inner, TypeInner::Image { class: ImageClass::Storage { .. }, .. });
    // A function that takes one by argument names its access too, which is left as it is.
    if module.functions.iter().any(|(_, f)| f.arguments.iter().any(|a| is_image(module, a.ty))) {
        return false;
    }
    let mut narrowed = Vec::new();
    for (handle, var) in module.global_variables.iter() {
        let TypeInner::Image { dim, arrayed, class: ImageClass::Storage { format, access } } = module.types[var.ty].inner else { continue };
        if !access.contains(StorageAccess::LOAD | StorageAccess::STORE) {
            continue;
        }
        let used = (0..module.entry_points.len())
            .map(|at| info.get_entry_point(at)[handle])
            .chain(module.functions.iter().map(|(f, _)| info[f][handle]))
            .fold(GlobalUse::empty(), |all, one| all | one);
        let access = if !used.intersects(GlobalUse::READ | GlobalUse::ATOMIC) {
            StorageAccess::STORE
        } else if !used.intersects(GlobalUse::WRITE | GlobalUse::ATOMIC) {
            StorageAccess::LOAD
        } else {
            continue;
        };
        narrowed.push((handle, TypeInner::Image { dim, arrayed, class: ImageClass::Storage { format, access } }));
    }
    let changed = !narrowed.is_empty();
    for (handle, inner) in narrowed {
        let ty = module.types.insert(naga::Type { name: None, inner }, Default::default());
        module.global_variables[handle].ty = ty;
    }
    changed
}

/// True where a binding changed, so that the module is validated again.
pub fn apply(module: &mut Module, info: &ModuleInfo) -> bool {
    let narrowed = images(module, info);
    let stores = GlobalUse::WRITE | GlobalUse::ATOMIC;
    let unwritten: Vec<_> = module
        .global_variables
        .iter()
        .filter(|(handle, var)| {
            matches!(var.space, AddressSpace::Storage { access } if access.contains(StorageAccess::STORE))
                && !atomic(module, &module.types[var.ty])
                && (0..module.entry_points.len()).all(|at| !info.get_entry_point(at)[*handle].intersects(stores))
                // A function no entry point calls must still agree with the declaration.
                && module.functions.iter().all(|(f, _)| !info[f][*handle].intersects(stores))
        })
        .map(|(handle, _)| handle)
        .collect();
    for &handle in &unwritten {
        if let AddressSpace::Storage { access } = &mut module.global_variables[handle].space {
            access.remove(StorageAccess::STORE);
        }
    }
    narrowed || !unwritten.is_empty()
}
