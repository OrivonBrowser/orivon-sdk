//! SPIR-V to WGSL, with what a WebGPU pipeline layout needs to know about it.

mod access;
mod arrays;
mod base;
mod breaks;
mod chains;
mod depth;
mod dynamic;
mod emit;
mod fall;
mod flat;
mod fold;
mod integer;
mod ir;
mod layers;
mod lower;
mod mask;
mod matrices;
mod turned;
mod values;
mod mends;
mod offsets;
mod outputs;
mod prune;
mod rare;
mod readonly;
mod reads;
mod reflect;
mod shared;
mod signs;
mod spirv;
mod swizzle;
mod uniform;
mod varyings;
mod widen;

use std::alloc::{alloc as raw_alloc, dealloc, Layout};

use naga::back::wgsl;
use naga::front::spv;
use naga::valid::{Capabilities, ValidationFlags, Validator};

/// What the decoder and this module say to each other: raised with every change to the calls below or to the
/// JSON, and with TRANSLATOR_VERSION of src/display/vk/naga.ts.
pub const VERSION: u32 = 3;

#[no_mangle]
pub extern "C" fn vk_version() -> u32 {
    VERSION
}

/// `flags`: keep the clip space as SPIR-V has it (the caller flips by its viewport).
pub const NO_FLIP: u32 = 1;
/// The viewport's depth runs from far to near (depth.rs).
pub const REVERSE_Z: u32 = 2;

/// What the pipeline asks of a shader beyond its specialization constants.
#[derive(Default)]
pub struct Options {
    pub bases: arrays::Bases,
    pub swizzles: swizzle::Swizzles,
    pub widths: widen::Widths,
}

impl Options {
    /// n, n * (set, binding, base), m, m * (set, binding, swizzle), k, k * (location, components).
    fn read(words: &[u32]) -> Options {
        let mut out = Options::default();
        let mut rest = words;
        for which in 0..2 {
            let Some((&n, tail)) = rest.split_first() else { break };
            let n = (n as usize).min(tail.len() / 3);
            for e in tail[..n * 3].chunks_exact(3) {
                if which == 0 {
                    out.bases.insert((e[0], e[1]), e[2]);
                } else {
                    out.swizzles.insert((e[0], e[1]), e[2]);
                }
            }
            rest = &tail[n * 3..];
        }
        if let Some((&n, tail)) = rest.split_first() {
            out.widths.extend(tail.chunks_exact(2).take(n as usize).map(|p| (p[0], p[1])));
        }
        out
    }
}

fn attempt(words: &[u32], spec: &[(u32, u32)], options: &Options, flags: u32, push_as_storage: bool) -> Result<String, String> {
    let mut rewritten = spirv::rewrite(words, spec, &options.bases, push_as_storage)?;
    breaks::apply(&mut rewritten.module);
    lower::apply(&mut rewritten.module)?;
    matrices::apply(&mut rewritten.module)?;
    varyings::apply(&mut rewritten.module)?;
    swizzle::apply(&mut rewritten.module, &options.swizzles)?;
    access::apply(&mut rewritten.module);
    layers::apply(&mut rewritten.module);
    let zero_base = base::apply(&mut rewritten.module);
    widen::apply(&mut rewritten.module, &options.widths);
    let warnings = rare::warnings(&rewritten.module);
    let bytes: Vec<u8> = rewritten.module.words().iter().flat_map(|w| w.to_le_bytes()).collect();
    let parse = spv::Options {
        adjust_coordinate_space: flags & NO_FLIP == 0,
        strict_capabilities: false,
        block_ctx_dump_prefix: None,
    };
    let mut module = spv::parse_u8_slice(&bytes, &parse).map_err(|e| format!("SPIR-V: {e}"))?;
    uniform::apply(&mut module);
    fall::apply(&mut module);
    prune::apply(&mut module);
    outputs::apply(&mut module);
    if flags & REVERSE_Z != 0 {
        depth::reverse(&mut module);
    }
    let check = |module: &naga::Module| {
        Validator::new(ValidationFlags::all(), Capabilities::all())
            .validate(module)
            .map_err(|e| refusal(format!("shader: {}", e.as_inner()) + &chain(e.as_inner())))
    };
    let mut info = check(&module)?;
    if readonly::apply(&mut module, &info) {
        info = check(&module)?;
    }
    let written = wgsl::write_string(&module, &info, wgsl::WriterFlags::empty()).map_err(|e| format!("WGSL: {e}"))?;
    // GLSL samples with implicit derivatives wherever it likes; WGSL refuses that unless told.
    // The largest f32 is written in decimals that round up past it, which WGSL refuses.
    let written = offsets::pad(&module, &written)?;
    let placed = written.replace("340282350000000000000000000000000000000f", "0x1.fffffep+127f");
    let text = format!("diagnostic(off, derivative_uniformity);\n{placed}");
    let push = if !rewritten.push {
        "null"
    } else if push_as_storage {
        "\"storage\""
    } else {
        "\"uniform\""
    };
    let mut json = reflect::json(&module, &info, &text, push);
    if !warnings.is_empty() {
        let said: Vec<String> = warnings.iter().map(|w| reflect::quote(w)).collect();
        json.insert_str(json.len() - 1, &format!(",\"warnings\":[{}]", said.join(",")));
    }
    if zero_base {
        json.insert_str(json.len() - 1, ",\"zeroBase\":true");
    }
    Ok(json)
}

/// naga's words for what a developer knows by another name.
fn refusal(said: String) -> String {
    if said.contains("conflict with other resource") {
        return format!("two variables of a shader share one set and binding, which WGSL does not have ({said})");
    }
    if said.contains("overlaps the previous member") {
        return format!("a block laid out as WGSL cannot (Direct3D's packing, -fvk-use-dx-layout): use the default layout ({said})");
    }
    if said.contains("Multiple bindings at location") {
        return format!("two inputs or outputs share one location (the component qualifier), which WGSL does not have ({said})");
    }
    said
}

fn chain(e: &dyn std::error::Error) -> String {
    let mut out = String::new();
    let mut next = e.source();
    while let Some(cause) = next {
        out.push_str(": ");
        out.push_str(&cause.to_string());
        next = cause.source();
    }
    out
}

/// The whole translation: a JSON object with `ok`, and `wgsl` or `error`.
pub fn translate_words(words: &[u32], spec: &[(u32, u32)], options: &Options, flags: u32) -> String {
    // A push constant block whose layout a uniform buffer cannot have is read as storage.
    match attempt(words, spec, options, flags, false).or_else(|first| attempt(words, spec, options, flags, true).map_err(|_| first)) {
        Ok(json) => json,
        Err(error) => format!("{{\"ok\":false,\"error\":{}}}", reflect::quote(&error)),
    }
}

#[no_mangle]
pub extern "C" fn vk_alloc(len: usize) -> *mut u8 {
    match Layout::from_size_align(len.max(1), 4) {
        // SAFETY: the layout has a size.
        Ok(layout) => unsafe { raw_alloc(layout) },
        Err(_) => std::ptr::null_mut(),
    }
}

/// # Safety
/// `at` came from `vk_alloc(len)` or `vk_translate` (then `len` counts its length word).
#[no_mangle]
pub unsafe extern "C" fn vk_free(at: *mut u8, len: usize) {
    if let Ok(layout) = Layout::from_size_align(len.max(1), 4) {
        dealloc(at, layout);
    }
}

/// `code`: `words` words of SPIR-V. `spec`: `pairs` pairs of (constant id, value). `extra`: `extras` words,
/// see `Options::read`.
/// Answers a length word and that many bytes of JSON.
///
/// # Safety
/// The ranges were got from `vk_alloc` and filled.
#[no_mangle]
pub unsafe extern "C" fn vk_translate(
    code: *const u32,
    words: usize,
    spec: *const u32,
    pairs: usize,
    extra: *const u32,
    extras: usize,
    flags: u32,
) -> *mut u8 {
    let code = std::slice::from_raw_parts(code, words);
    let spec: Vec<(u32, u32)> = if pairs == 0 {
        Vec::new()
    } else {
        std::slice::from_raw_parts(spec, pairs * 2).chunks_exact(2).map(|p| (p[0], p[1])).collect()
    };
    let extra = if extras == 0 { &[][..] } else { std::slice::from_raw_parts(extra, extras) };
    let json = translate_words(code, &spec, &Options::read(extra), flags);
    let out = vk_alloc(json.len() + 4);
    if !out.is_null() {
        out.copy_from_nonoverlapping((json.len() as u32).to_le_bytes().as_ptr(), 4);
        out.add(4).copy_from_nonoverlapping(json.as_ptr(), json.len());
    }
    out
}
