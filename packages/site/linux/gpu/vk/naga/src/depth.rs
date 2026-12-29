//! A viewport whose depth runs from far to near. WebGPU keeps minDepth below maxDepth, so the range is handed to it
//! the right way round and the vertex shader writes `w - z` for `z`: `z/w` becomes `1 - z/w`, over the same clip volume.

use naga::{BinaryOperator, Binding, Block, BuiltIn, Expression, Function, Handle, Module, ShaderStage, Span, Statement, Type, TypeInner};

/// Where a vertex shader's result holds the position: the member of a struct, or the result itself.
enum Position {
    Member(Handle<Type>, Vec<Handle<Type>>, usize),
    Whole(Handle<Type>),
}

fn is_position(binding: &Option<Binding>) -> bool {
    matches!(binding, Some(Binding::BuiltIn(BuiltIn::Position { .. })))
}

pub fn reverse(module: &mut Module) {
    let types = &module.types;
    for entry in module.entry_points.iter_mut().filter(|e| e.stage == ShaderStage::Vertex) {
        let Some(result) = &entry.function.result else { continue };
        let position = if is_position(&result.binding) {
            Position::Whole(result.ty)
        } else if let TypeInner::Struct { members, .. } = &types[result.ty].inner {
            let Some(at) = members.iter().position(|m| is_position(&m.binding)) else { continue };
            Position::Member(result.ty, members.iter().map(|m| m.ty).collect(), at)
        } else {
            continue;
        };
        let mut body = std::mem::take(&mut entry.function.body);
        returns(&mut entry.function, &mut body, &position);
        entry.function.body = body;
    }
}

fn returns(function: &mut Function, block: &mut Block, position: &Position) {
    for (mut statement, span) in std::mem::take(block).span_into_iter() {
        match &mut statement {
            Statement::Block(inner) => returns(function, inner, position),
            Statement::If { accept, reject, .. } => {
                returns(function, accept, position);
                returns(function, reject, position);
            }
            Statement::Switch { cases, .. } => cases.iter_mut().for_each(|c| returns(function, &mut c.body, position)),
            Statement::Loop { body, continuing, .. } => {
                returns(function, body, position);
                returns(function, continuing, position);
            }
            Statement::Return { value: Some(value) } => *value = turned(function, block, *value, position),
            _ => {}
        }
        block.push(statement, span);
    }
}

fn turned(function: &mut Function, block: &mut Block, value: Handle<Expression>, position: &Position) -> Handle<Expression> {
    let before = function.expressions.len();
    let mut add = |e: Expression| function.expressions.append(e, Span::UNDEFINED);
    let flip = |add: &mut dyn FnMut(Expression) -> Handle<Expression>, ty: Handle<Type>, from: Handle<Expression>| {
        let [x, y, z, w] = [0, 1, 2, 3].map(|index| add(Expression::AccessIndex { base: from, index }));
        let z = add(Expression::Binary { op: BinaryOperator::Subtract, left: w, right: z });
        add(Expression::Compose { ty, components: vec![x, y, z, w] })
    };
    let out = match position {
        Position::Whole(ty) => flip(&mut add, *ty, value),
        Position::Member(ty, members, at) => {
            let mut parts: Vec<_> = (0..members.len()).map(|index| add(Expression::AccessIndex { base: value, index: index as u32 })).collect();
            parts[*at] = flip(&mut add, members[*at], parts[*at]);
            add(Expression::Compose { ty: *ty, components: parts })
        }
    };
    block.push(Statement::Emit(function.expressions.range_from(before)), Span::UNDEFINED);
    out
}
