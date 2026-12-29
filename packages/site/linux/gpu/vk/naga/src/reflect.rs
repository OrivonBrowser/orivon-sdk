//! What a pipeline layout needs: the bindings, and which of them each entry point uses.

use std::fmt::Write;

use naga::valid::{GlobalUse, ModuleInfo};
use naga::{AddressSpace, ImageClass, ImageDimension, Module, ScalarKind, ShaderStage, StorageAccess, TypeInner};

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
        let outputs = if entry.stage == ShaderStage::Vertex { widths(module, entry.function.result.as_ref()) } else { Vec::new() };
        let _ = write!(entries, "{{\"name\":{},\"stage\":\"{stage}\",\"workgroup\":[{x},{y},{z}],\"used\":[{}],\"written\":[{}],\"outputs\":[{}]}}", quote(&entry.name), used.join(","), written.join(","), outputs.join(","));
    }
    format!("{{\"ok\":true,\"push\":{push},\"wgsl\":{},\"bindings\":[{bindings}],\"entries\":[{entries}]}}", quote(wgsl))
}

/// Location and components of each output of a vertex shader, for the fragment shader that reads fewer (widen.rs).
fn widths(module: &Module, result: Option<&naga::FunctionResult>) -> Vec<String> {
    let Some(result) = result else { return Vec::new() };
    let members: Vec<_> = match &module.types[result.ty].inner {
        TypeInner::Struct { members, .. } => members.iter().map(|m| (m.binding.clone(), m.ty)).collect(),
        _ => vec![(result.binding.clone(), result.ty)],
    };
    members
        .iter()
        .filter_map(|(binding, ty)| {
            let Some(naga::Binding::Location { location, .. }) = binding else { return None };
            let n = match module.types[*ty].inner {
                TypeInner::Scalar(_) => 1,
                TypeInner::Vector { size, .. } => size as u32,
                _ => return None,
            };
            Some(format!("{location},{n}"))
        })
        .collect()
}
