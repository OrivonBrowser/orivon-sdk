//! WGSL's switch does not fall through. One that does becomes two: the first only names the case the selector
//! enters at, the second holds each body once, in order, under `if start <= its place`, so that a body runs on
//! into the next until a `break`.

use naga::{BinaryOperator, Block, Expression, Function, Literal, LocalVariable, Module, Scalar, Span, Statement, SwitchCase, SwitchValue, Type, TypeInner};

fn needed(case: &SwitchCase) -> bool {
    case.fall_through && !case.body.is_empty()
}

fn literal(function: &mut Function, value: Literal) -> naga::Handle<Expression> {
    function.expressions.append(Expression::Literal(value), Span::UNDEFINED)
}

fn case(value: SwitchValue, body: Block) -> SwitchCase {
    SwitchCase { value, body, fall_through: false }
}

fn split(function: &mut Function, selector: naga::Handle<Expression>, cases: Vec<SwitchCase>, int: naga::Handle<Type>, out: &mut Block) {
    let start = function.local_variables.append(LocalVariable { name: Some("orivon_case".into()), ty: int, init: None }, Span::UNDEFINED);
    let pointer = function.expressions.append(Expression::LocalVariable(start), Span::UNDEFINED);
    let none = cases.len() as i32;
    let store = |function: &mut Function, k: i32| {
        let value = literal(function, Literal::I32(k));
        Statement::Store { pointer, value }
    };
    out.push(store(function, none), Span::UNDEFINED);
    let mut names = Vec::new();
    for (k, c) in cases.iter().enumerate() {
        let mut body = Block::new();
        body.push(store(function, k as i32), Span::UNDEFINED);
        body.push(Statement::Break, Span::UNDEFINED);
        names.push(case(c.value, body));
    }
    out.push(Statement::Switch { selector, cases: names }, Span::UNDEFINED);
    let mut run = Block::new();
    for (k, c) in cases.into_iter().enumerate() {
        let mut body = c.body;
        if body.is_empty() {
            continue;
        }
        if !c.fall_through {
            body.push(Statement::Break, Span::UNDEFINED);
        }
        let at = function.expressions.append(Expression::Load { pointer }, Span::UNDEFINED);
        let place = literal(function, Literal::I32(k as i32));
        // A literal is not emitted: the load and the comparison each are.
        let reached = function.expressions.append(Expression::Binary { op: BinaryOperator::LessEqual, left: at, right: place }, Span::UNDEFINED);
        run.push(Statement::Emit(naga::Range::new_from_bounds(at, at)), Span::UNDEFINED);
        run.push(Statement::Emit(naga::Range::new_from_bounds(reached, reached)), Span::UNDEFINED);
        run.push(Statement::If { condition: reached, accept: body, reject: Block::new() }, Span::UNDEFINED);
    }
    let zero = literal(function, Literal::I32(0));
    out.push(Statement::Switch { selector: zero, cases: vec![case(SwitchValue::Default, run)] }, Span::UNDEFINED);
}

fn walk(function: &mut Function, block: &mut Block, int: naga::Handle<Type>) {
    let mut out = Block::new();
    for (mut statement, span) in std::mem::take(block).span_into_iter() {
        match &mut statement {
            Statement::Block(b) => walk(function, b, int),
            Statement::If { accept, reject, .. } => {
                walk(function, accept, int);
                walk(function, reject, int);
            }
            Statement::Loop { body, continuing, .. } => {
                walk(function, body, int);
                walk(function, continuing, int);
            }
            Statement::Switch { selector, cases } => {
                cases.iter_mut().for_each(|c| walk(function, &mut c.body, int));
                if cases.iter().any(needed) {
                    split(function, *selector, std::mem::take(cases), int, &mut out);
                    continue;
                }
            }
            _ => {}
        }
        out.push(statement, span);
    }
    *block = out;
}

pub fn apply(module: &mut Module) {
    let int = module.types.insert(Type { name: None, inner: TypeInner::Scalar(Scalar::I32) }, Span::UNDEFINED);
    let handles: Vec<_> = module.functions.iter().map(|(h, _)| h).collect();
    for h in handles {
        let mut body = std::mem::take(&mut module.functions[h].body);
        walk(&mut module.functions[h], &mut body, int);
        module.functions[h].body = body;
    }
    for entry in &mut module.entry_points {
        let mut body = std::mem::take(&mut entry.function.body);
        walk(&mut entry.function, &mut body, int);
        entry.function.body = body;
    }
}
