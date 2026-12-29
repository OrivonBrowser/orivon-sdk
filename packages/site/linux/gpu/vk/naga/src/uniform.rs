//! GLSL asks that a barrier be reached by all invocations or none, and leaves that to the program. WGSL wants
//! to see it: an `if` around a barrier takes its condition through `workgroupUniformLoad`, and so does one
//! whose `return`, `break` or `continue` decides whether a later barrier is reached.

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

/// Which statement may be left by: a `return` leaves from anywhere; a `continue` of a loop inside is that loop's
/// own; a `break` is that of the loop or the switch around it.
#[derive(Clone, Copy)]
enum Exit {
    Return,
    Continue,
    Break,
}

fn leaves(block: &Block, how: Exit) -> bool {
    block.iter().any(|s| match s {
        Statement::Return { .. } => matches!(how, Exit::Return),
        Statement::Continue => matches!(how, Exit::Continue),
        Statement::Break => matches!(how, Exit::Break),
        Statement::Block(b) => leaves(b, how),
        Statement::If { accept, reject, .. } => leaves(accept, how) || leaves(reject, how),
        Statement::Loop { body, continuing, .. } => matches!(how, Exit::Return) && (leaves(body, how) || leaves(continuing, how)),
        Statement::Switch { cases, .. } => !matches!(how, Exit::Break) && cases.iter().any(|c| leaves(&c.body, how)),
        _ => false,
    })
}

/// `after`: a barrier may follow this block. `round`: it is in a loop that has one. `switch`: a `break` here leaves a
/// switch and not the loop, and whether a barrier of that switch follows; an early return is written so.
fn walk(block: &mut Block, function: &mut Function, flag: Handle<GlobalVariable>, boolean: Handle<Type>, after: bool, round: bool, switch: Option<bool>) {
    let mut follows = Vec::with_capacity(block.len());
    let (mut later, mut here) = (after, switch);
    for statement in block.iter().rev() {
        follows.push((later, here));
        let barrier = has_barrier(&Block::from_vec(vec![statement.clone()]));
        later = later || barrier;
        here = here.map(|h| h || barrier);
    }
    let mut out = Block::new();
    for (mut statement, span) in std::mem::take(block).span_into_iter() {
        let (after, switch) = follows.pop().unwrap_or((after, switch));
        match &mut statement {
            Statement::Block(b) => walk(b, function, flag, boolean, after, round, switch),
            Statement::Loop { body, continuing, .. } => {
                let inside = has_barrier(body) || has_barrier(continuing);
                walk(body, function, flag, boolean, after || inside, inside, None);
                walk(continuing, function, flag, boolean, after || inside, inside, None);
            }
            Statement::Switch { cases, .. } => cases.iter_mut().for_each(|c| walk(&mut c.body, function, flag, boolean, after, round, Some(false))),
            Statement::If { condition, accept, reject } => {
                walk(accept, function, flag, boolean, after, round, switch);
                walk(reject, function, flag, boolean, after, round, switch);
                let decides = |how: Exit| leaves(accept, how) || leaves(reject, how);
                if has_barrier(accept)
                    || has_barrier(reject)
                    || (after && decides(Exit::Return))
                    || (round && decides(Exit::Continue))
                    || (switch.unwrap_or(round) && decides(Exit::Break))
                {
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
    walk(&mut body, function, flag, boolean, false, false, None);
    function.body = body;
}
