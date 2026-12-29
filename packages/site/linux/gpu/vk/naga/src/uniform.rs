//! GLSL asks that a barrier be reached by all invocations or none, and leaves that to the program. WGSL wants
//! to see it: an `if` around a barrier takes its condition through `workgroupUniformLoad`.

use naga::{AddressSpace, Barrier, Block, Expression, Function, GlobalVariable, Handle, Module, Scalar, Span, Statement, Type, TypeInner};

fn has_barrier(block: &Block) -> bool {
    block.iter().any(|s| match s {
        Statement::ControlBarrier(b) | Statement::MemoryBarrier(b) => b.intersects(Barrier::WORK_GROUP | Barrier::STORAGE),
        Statement::Block(b) => has_barrier(b),
        Statement::If { accept, reject, .. } => has_barrier(accept) || has_barrier(reject),
        Statement::Loop { body, continuing, .. } => has_barrier(body) || has_barrier(continuing),
        Statement::Switch { cases, .. } => cases.iter().any(|c| has_barrier(&c.body)),
        _ => false,
    })
}

fn walk(block: &mut Block, function: &mut Function, flag: Handle<GlobalVariable>, boolean: Handle<Type>) {
    let mut out = Block::new();
    for (mut statement, span) in std::mem::take(block).span_into_iter() {
        match &mut statement {
            Statement::Block(b) => walk(b, function, flag, boolean),
            Statement::Loop { body, continuing, .. } => {
                walk(body, function, flag, boolean);
                walk(continuing, function, flag, boolean);
            }
            Statement::Switch { cases, .. } => cases.iter_mut().for_each(|c| walk(&mut c.body, function, flag, boolean)),
            Statement::If { condition, accept, reject } => {
                walk(accept, function, flag, boolean);
                walk(reject, function, flag, boolean);
                if has_barrier(accept) || has_barrier(reject) {
                    let pointer = function.expressions.append(Expression::GlobalVariable(flag), Span::UNDEFINED);
                    let result = function.expressions.append(Expression::WorkGroupUniformLoadResult { ty: boolean }, Span::UNDEFINED);
                    out.push(Statement::Store { pointer, value: *condition }, span);
                    out.push(Statement::WorkGroupUniformLoad { pointer, result }, span);
                    *condition = result;
                }
            }
            _ => {}
        }
        out.push(statement, span);
    }
    *block = out;
}

pub fn apply(module: &mut Module) {
    let needed = |f: &Function| f.body.iter().any(|s| matches!(s, Statement::If { .. } | Statement::Loop { .. } | Statement::Block(_) | Statement::Switch { .. })) && has_barrier(&f.body);
    if !module.entry_points.iter().any(|e| needed(&e.function)) && !module.functions.iter().any(|(_, f)| needed(f)) {
        return;
    }
    let boolean = module.types.insert(Type { name: None, inner: TypeInner::Scalar(Scalar::BOOL) }, Span::UNDEFINED);
    let flag = module.global_variables.append(
        GlobalVariable { name: Some("orivon_uniform".into()), space: AddressSpace::WorkGroup, binding: None, ty: boolean, init: None, memory_decorations: Default::default() },
        Span::UNDEFINED,
    );
    let handles: Vec<_> = module.functions.iter().map(|(h, _)| h).collect();
    for h in handles {
        walk_in(&mut module.functions[h], flag, boolean);
    }
    for entry in &mut module.entry_points {
        walk_in(&mut entry.function, flag, boolean);
    }
}

fn walk_in(function: &mut Function, flag: Handle<GlobalVariable>, boolean: Handle<Type>) {
    let mut body = std::mem::take(&mut function.body);
    walk(&mut body, function, flag, boolean);
    function.body = body;
}
