//! What a pipeline layout needs: the bindings, and which of them each entry point uses.

use std::fmt::Write;

use naga::valid::{GlobalUse, ModuleInfo};
use naga::{AddressSpace, Binding, Handle, ImageClass, ImageDimension, Module, ScalarKind, ShaderStage, StorageAccess, Type, TypeInner};

pub fn quote(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            c if c < ' ' => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn dimension(dim: ImageDimension, arrayed: bool) -> &'static str {
    match (dim, arrayed) {
        (ImageDimension::D1, _) => "1d",
        (ImageDimension::D2, false) => "2d",
        (ImageDimension::D2, true) => "2d-array",
        (ImageDimension::D3, _) => "3d",
        (ImageDimension::Cube, false) => "cube",
        (ImageDimension::Cube, true) => "cube-array",
    }
}

fn kind(module: &Module, space: AddressSpace, ty: naga::Handle<naga::Type>) -> String {
    match space {
        AddressSpace::Uniform => "\"type\":\"uniform\"".into(),
        AddressSpace::Storage { access } => {
            format!("\"type\":\"{}\"", if access.contains(StorageAccess::STORE) { "storage" } else { "read-only-storage" })
        }
        _ => match module.types[ty].inner {
            TypeInner::Sampler { comparison } => format!("\"type\":\"sampler\",\"comparison\":{comparison}"),
            TypeInner::Image { dim, arrayed, class } => {
                let dim = dimension(dim, arrayed);
                match class {
                    ImageClass::Sampled { kind, multi } => {
                        let sample = match kind {
                            ScalarKind::Sint => "sint",
                            ScalarKind::Uint => "uint",
                            _ => "float",
                        };
                        format!("\"type\":\"texture\",\"dim\":\"{dim}\",\"sample\":\"{sample}\",\"multi\":{multi}")
                    }
                    ImageClass::Depth { multi } => format!("\"type\":\"texture\",\"dim\":\"{dim}\",\"sample\":\"depth\",\"multi\":{multi}"),
                    ImageClass::Storage { access, format } => {
                        let format = format!("{format:?}").to_lowercase();
                        let access = match (access.contains(StorageAccess::LOAD), access.contains(StorageAccess::STORE)) {
                            (true, true) => "read-write",
                            (false, _) => "write-only",
                            _ => "read-only",
                        };
                        format!("\"type\":\"storage-texture\",\"dim\":\"{dim}\",\"access\":\"{access}\",\"format\":\"{format}\"")
                    }
                    ImageClass::External => "\"type\":\"none\"".into(),
                }
            }
            _ => "\"type\":\"none\"".into(),
        },
    }
}

pub fn json(module: &Module, info: &ModuleInfo, wgsl: &str, push: &str) -> String {
    let placed: Vec<_> = module.global_variables.iter().filter(|(_, v)| v.binding.is_some()).map(|(h, _)| h).collect();
    let mut bound = Vec::new();
    let mut bindings = String::new();
    for (handle, var) in module.global_variables.iter() {
        let Some(at) = var.binding else { continue };
        if !bindings.is_empty() {
            bindings.push(',');
        }
        let _ = write!(bindings, "{{\"group\":{},\"binding\":{},{}", at.group, at.binding, kind(module, var.space, var.ty));
        // The smallest buffer range WebGPU takes here: the block as WGSL counts it, a runtime array as one element.
        if matches!(var.space, AddressSpace::Uniform | AddressSpace::Storage { .. }) {
            let _ = write!(bindings, ",\"size\":{}", module.types[var.ty].inner.size(module.to_ctx()));
        }
        // What is sampled through it, by any entry point.
        if matches!(module.types[var.ty].inner, TypeInner::Sampler { .. }) {
            let with: Vec<String> = placed
                .iter()
                .enumerate()
                .filter(|(_, image)| (0..module.entry_points.len()).any(|e| info.get_entry_point(e).sampling_set.iter().any(|k| k.sampler == handle && k.image == **image)))
                .map(|(i, _)| i.to_string())
                .collect();
            let _ = write!(bindings, ",\"with\":[{}]", with.join(","));
        }
        bindings.push('}');
        bound.push(handle);
    }
    let mut entries = String::new();
    for (index, entry) in module.entry_points.iter().enumerate() {
        let function = info.get_entry_point(index);
        let used: Vec<String> = bound.iter().enumerate().filter(|(_, h)| !function[**h].is_empty()).map(|(i, _)| i.to_string()).collect();
        // What it stores to, by statement or atomic: a storage binding declared writable and only read is not here.
        let stores = GlobalUse::WRITE | GlobalUse::ATOMIC;
        let written: Vec<String> = bound.iter().enumerate().filter(|(_, h)| function[**h].intersects(stores)).map(|(i, _)| i.to_string()).collect();
        let stage = match entry.stage {
            ShaderStage::Vertex => "vertex",
            ShaderStage::Fragment => "fragment",
            _ => "compute",
        };
        if !entries.is_empty() {
            entries.push(',');
        }
        let [x, y, z] = entry.workgroup_size;
        let function = &entry.function;
        let passed = match entry.stage {
            ShaderStage::Vertex => located(module, function.result.iter().map(|r| (&r.binding, r.ty))),
            ShaderStage::Fragment => located(module, function.arguments.iter().map(|a| (&a.binding, a.ty))),
            _ => Vec::new(),
        };
        let _ = write!(entries, "{{\"name\":{},\"stage\":\"{stage}\",\"workgroup\":[{x},{y},{z}],\"used\":[{}],\"written\":[{}],\"passed\":[{}]}}", quote(&entry.name), used.join(","), written.join(","), passed.join(","));
    }
    format!("{{\"ok\":true,\"push\":{push},\"wgsl\":{},\"bindings\":[{bindings}],\"entries\":[{entries}]}}", quote(wgsl))
}

/// Location, components and interpolation (outputs::how) of what a vertex shader hands on or a fragment shader is given:
/// the two have to agree (pipelines.ts).
fn located<'a>(module: &'a Module, values: impl Iterator<Item = (&'a Option<Binding>, Handle<Type>)>) -> Vec<String> {
    let mut out = Vec::new();
    let mut one = |binding: &Option<Binding>, ty: Handle<Type>| {
        let Some(Binding::Location { location, interpolation, sampling, .. }) = binding else { return };
        let n = match module.types[ty].inner {
            TypeInner::Scalar(_) => 1,
            TypeInner::Vector { size, .. } => size as u32,
            _ => return,
        };
        out.push(format!("{location},{n},{}", crate::outputs::how(*interpolation, *sampling)));
    };
    for (binding, ty) in values {
        match &module.types[ty].inner {
            TypeInner::Struct { members, .. } => members.iter().for_each(|m| one(&m.binding, m.ty)),
            _ => one(binding, ty),
        }
    }
    out
}
