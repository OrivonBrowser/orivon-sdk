//! What a vertex shader hands on that WGSL has no word for or insists on: gl_PointSize goes (a WebGPU point is
//! one pixel, as a size of 1 is), and an integer handed to the next stage is marked flat.

use naga::{Binding, Block, BuiltIn, Expression, Function, Handle, ImageClass, ImageQuery, Interpolation, Module, Sampling, ScalarKind, ShaderStage, Span, Statement, Type, TypeInner};

fn integer(types: &naga::UniqueArena<Type>, ty: Handle<Type>) -> bool {
    match types[ty].inner {
        TypeInner::Scalar(s) | TypeInner::Vector { scalar: s, .. } => matches!(s.kind, ScalarKind::Sint | ScalarKind::Uint),
        _ => false,
    }
}

/// An integer with a location that says nothing of how it is read is flat.
fn flatten(binding: &mut Option<Binding>, is_integer: bool) {
    if let Some(Binding::Location { interpolation, sampling, .. }) = binding {
        if is_integer && *interpolation != Some(Interpolation::Flat) {
            *interpolation = Some(Interpolation::Flat);
            *sampling = None;
        }
    }
}

pub fn apply(module: &mut Module) {
    layer_count(module);
    entries(module);
    // The private copy of gl_PerVertex keeps the builtins as marks, and the writer spells every one it sees.
    let sized: Vec<(Handle<Type>, Type)> = module
        .types
        .iter()
        .filter_map(|(handle, ty)| {
            let TypeInner::Struct { members, span } = &ty.inner else { return None };
            if !members.iter().any(is_size) {
                return None;
            }
            let mut members = members.clone();
            members.iter_mut().filter(|m| is_size(m)).for_each(|m| m.binding = None);
            Some((handle, Type { name: ty.name.clone(), inner: TypeInner::Struct { members, span: *span } }))
        })
        .collect();
    for (handle, ty) in sized {
        module.types.replace(handle, ty);
    }
}

/// The samples of an arrayed image without samples stand for its layers (lower.rs).
fn layer_count(module: &mut Module) {
    let globals = &module.global_variables;
    let types = &module.types;
    let turn = |function: &mut Function| {
        let found: Vec<Handle<Expression>> = function
            .expressions
            .iter()
            .filter(|(_, e)| {
                let Expression::ImageQuery { image, query: ImageQuery::NumSamples } = **e else { return false };
                let ty = match function.expressions[image] {
                    Expression::GlobalVariable(v) => globals[v].ty,
                    Expression::FunctionArgument(k) => function.arguments[k as usize].ty,
                    _ => return false,
                };
                matches!(types[ty].inner, TypeInner::Image { arrayed: true, class: ImageClass::Sampled { multi: false, .. } | ImageClass::Depth { multi: false } | ImageClass::Storage { .. }, .. })
            })
            .map(|(h, _)| h)
            .collect();
        for h in found {
            if let Expression::ImageQuery { query, .. } = &mut function.expressions[h] {
                *query = ImageQuery::NumLayers;
            }
        }
    };
    module.functions.iter_mut().for_each(|(_, f)| turn(f));
    module.entry_points.iter_mut().for_each(|e| turn(&mut e.function));
}

fn is_size(m: &naga::StructMember) -> bool {
    matches!(m.binding, Some(Binding::BuiltIn(BuiltIn::PointSize)))
}

fn entries(module: &mut Module) {
    for at in 0..module.entry_points.len() {
        let stage = module.entry_points[at].stage;
        if stage == ShaderStage::Compute {
            continue;
        }
        // Arguments of a fragment shader, and what a vertex shader returns.
        let types: Vec<Handle<Type>> = match stage {
            ShaderStage::Fragment => module.entry_points[at].function.arguments.iter().map(|a| a.ty).collect(),
            _ => module.entry_points[at].function.result.iter().map(|r| r.ty).collect(),
        };
        if stage == ShaderStage::Fragment {
            let flat: Vec<bool> = types.iter().map(|&t| integer(&module.types, t)).collect();
            for (argument, is_integer) in module.entry_points[at].function.arguments.iter_mut().zip(flat) {
                flatten(&mut argument.binding, is_integer);
            }
        }
        for ty in types {
            let TypeInner::Struct { members, span } = module.types[ty].inner.clone() else {
                if stage == ShaderStage::Vertex {
                    let is_integer = integer(&module.types, ty);
                    if let Some(result) = &mut module.entry_points[at].function.result {
                        flatten(&mut result.binding, is_integer);
                    }
                }
                continue;
            };
            let mut kept = members.clone();
            for m in &mut kept {
                let is_integer = integer(&module.types, m.ty);
                flatten(&mut m.binding, is_integer);
            }
            let gone: Vec<bool> = kept.iter().map(is_size).collect();
            kept.retain(|m| !is_size(m));
            if kept == members {
                continue;
            }
            let name = module.types[ty].name.clone();
            let made = module.types.insert(Type { name, inner: TypeInner::Struct { members: kept, span } }, Span::UNDEFINED);
            let function = &mut module.entry_points[at].function;
            match stage {
                ShaderStage::Vertex => {
                    if let Some(result) = &mut function.result {
                        result.ty = made;
                    }
                    let mut body = std::mem::take(&mut function.body);
                    returns(function, &mut body, made, &gone);
                    function.body = body;
                }
                _ => function.arguments.iter_mut().filter(|a| a.ty == ty).for_each(|a| a.ty = made),
            }
        }
    }
}

/// Each returned struct put together again without the members that went.
fn returns(function: &mut Function, block: &mut Block, ty: Handle<Type>, gone: &[bool]) {
    for (mut statement, span) in std::mem::take(block).span_into_iter() {
        match &mut statement {
            Statement::Block(inner) => returns(function, inner, ty, gone),
            Statement::If { accept, reject, .. } => {
                returns(function, accept, ty, gone);
                returns(function, reject, ty, gone);
            }
            Statement::Switch { cases, .. } => cases.iter_mut().for_each(|c| returns(function, &mut c.body, ty, gone)),
            Statement::Loop { body, continuing, .. } => {
                returns(function, body, ty, gone);
                returns(function, continuing, ty, gone);
            }
            Statement::Return { value: Some(value) } => {
                let before = function.expressions.len();
                let parts: Vec<_> = (0..gone.len())
                    .filter(|&k| !gone[k])
                    .map(|k| function.expressions.append(Expression::AccessIndex { base: *value, index: k as u32 }, Span::UNDEFINED))
                    .collect();
                *value = function.expressions.append(Expression::Compose { ty, components: parts }, Span::UNDEFINED);
                block.push(Statement::Emit(function.expressions.range_from(before)), Span::UNDEFINED);
            }
            _ => {}
        }
        block.push(statement, span);
    }
}

/// Location -> how the fragment shader reads it, as `how` numbers it.
pub type Reads = std::collections::HashMap<u32, u32>;

const INTERPOLATIONS: [Option<Interpolation>; 3] = [Some(Interpolation::Perspective), Some(Interpolation::Linear), Some(Interpolation::Flat)];
const SAMPLINGS: [Option<Sampling>; 6] = [None, Some(Sampling::Center), Some(Sampling::Centroid), Some(Sampling::Sample), Some(Sampling::First), Some(Sampling::Either)];

/// The interpolation of a location as a number. What is not said is what WGSL takes it for.
pub fn how(interpolation: Option<Interpolation>, sampling: Option<Sampling>) -> u32 {
    let i = INTERPOLATIONS.iter().position(|k| *k == interpolation).unwrap_or(0);
    let usual = if i == 2 { Sampling::First } else { Sampling::Center };
    let s = SAMPLINGS.iter().position(|k| *k == Some(sampling.unwrap_or(usual))).unwrap_or(0);
    (i * 8 + s) as u32
}

/// Vulkan goes by the fragment shader where the two stages say otherwise how a value is interpolated; WebGPU wants them
/// to say the same, so a vertex shader is told.
pub fn interpolate(module: &mut Module, reads: &Reads) {
    if reads.is_empty() {
        return;
    }
    let tell = |binding: &mut Option<Binding>| {
        if let Some(Binding::Location { location, interpolation, sampling, .. }) = binding {
            if let Some(&n) = reads.get(location) {
                *interpolation = INTERPOLATIONS.get(n as usize / 8).copied().flatten();
                *sampling = SAMPLINGS.get(n as usize % 8).copied().flatten();
            }
        }
    };
    for at in 0..module.entry_points.len() {
        if module.entry_points[at].stage != ShaderStage::Vertex {
            continue;
        }
        let Some(result) = &mut module.entry_points[at].function.result else { continue };
        tell(&mut result.binding);
        let ty = result.ty;
        let TypeInner::Struct { members, span } = &module.types[ty].inner else { continue };
        let (mut members, span) = (members.clone(), *span);
        members.iter_mut().for_each(|m| tell(&mut m.binding));
        let name = module.types[ty].name.clone();
        module.types.replace(ty, Type { name, inner: TypeInner::Struct { members, span } });
    }
}
