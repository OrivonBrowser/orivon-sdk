//! A branch on a condition the specialization constants settle is replaced by the side taken, as a Linux driver
//! compiles it. A binding the other side writes is then not written: WebGPU refuses one range bound twice as
//! writable storage, which programs do with blocks of which one side writes one (ncnn's packing shaders).
//! SPIR-V writes `a && b` as branches that store into a local, so what a local was last given is kept too.

use std::collections::HashMap;

use naga::compact::{compact, KeepUnused};
use naga::{Arena, BinaryOperator, Block, Constant, Expression, Function, Literal, LocalVariable, Module, Statement, UnaryOperator};

fn known(expression: naga::Handle<Expression>, expressions: &Arena<Expression>, constants: &Arena<Constant>, globals: &Arena<Expression>) -> Option<bool> {
    let again = |e| known(e, expressions, constants, globals);
    match expressions[expression] {
        Expression::Literal(Literal::Bool(value)) => Some(value),
        Expression::Constant(c) => match globals[constants[c].init] {
            Expression::Literal(Literal::Bool(value)) => Some(value),
            _ => None,
        },
        Expression::Unary { op: UnaryOperator::LogicalNot, expr } => again(expr).map(|v| !v),
        Expression::Binary { op: BinaryOperator::LogicalAnd, left, right } => match (again(left), again(right)) {
            (Some(false), _) | (_, Some(false)) => Some(false),
            (Some(true), Some(true)) => Some(true),
            _ => None,
        },
        Expression::Binary { op: BinaryOperator::LogicalOr, left, right } => match (again(left), again(right)) {
            (Some(true), _) | (_, Some(true)) => Some(true),
            (Some(false), Some(false)) => Some(false),
            _ => None,
        },
        _ => None,
    }
}

fn ends(statement: &Statement) -> bool {
    matches!(statement, Statement::Return { .. } | Statement::Kill | Statement::Break | Statement::Continue)
}

/// By the local itself: two expressions may name one.
type Stored = HashMap<naga::Handle<LocalVariable>, bool>;

fn walk(block: &mut Block, expressions: &Arena<Expression>, settle: &dyn Fn(naga::Handle<Expression>) -> Option<bool>, stored: &mut Stored) {
    let mut out = Block::new();
    'all: for (mut statement, span) in std::mem::take(block).span_into_iter() {
        match &mut statement {
            Statement::Store { pointer, value } => {
                if let Expression::LocalVariable(local) = expressions[*pointer] {
                    match settle(*value) {
                        Some(v) => stored.insert(local, v),
                        None => stored.remove(&local),
                    };
                }
            }
            Statement::If { condition, accept, reject } => {
                let taken = settle(*condition).or(match expressions[*condition] {
                    Expression::Load { pointer } => match expressions[pointer] {
                        Expression::LocalVariable(local) => stored.get(&local).copied(),
                        _ => None,
                    },
                    _ => None,
                });
                if let Some(taken) = taken {
                    let mut side = std::mem::take(if taken { accept } else { reject });
                    walk(&mut side, expressions, settle, stored);
                    for (s, at) in side.span_into_iter() {
                        let last = ends(&s);
                        out.push(s, at);
                        // Nothing may follow what leaves the block.
                        if last {
                            break 'all;
                        }
                    }
                    continue;
                }
                walk(accept, expressions, settle, &mut Stored::new());
                walk(reject, expressions, settle, &mut Stored::new());
                stored.clear();
            }
            // A block runs where it stands: what was stored before it holds inside, and what it stores after.
            Statement::Block(inner) => walk(inner, expressions, settle, stored),
            Statement::Switch { cases, .. } => {
                cases.iter_mut().for_each(|c| walk(&mut c.body, expressions, settle, &mut Stored::new()));
                stored.clear();
            }
            Statement::Loop { body, continuing, .. } => {
                walk(body, expressions, settle, &mut Stored::new());
                walk(continuing, expressions, settle, &mut Stored::new());
                stored.clear();
            }
            Statement::Call { .. } => stored.clear(),
            _ => {}
        }
        out.push(statement, span);
    }
    *block = out;
}

fn function(f: &mut Function, constants: &Arena<Constant>, globals: &Arena<Expression>) {
    let expressions = &f.expressions;
    walk(&mut f.body, expressions, &|e| known(e, expressions, constants, globals), &mut Stored::new());
}

pub fn apply(module: &mut Module) {
    let before = count(module);
    let (constants, globals) = (&module.constants, &module.global_expressions);
    module.functions.iter_mut().for_each(|(_, f)| function(f, constants, globals));
    module.entry_points.iter_mut().for_each(|e| function(&mut e.function, constants, globals));
    // What only the dropped side named would be an expression no statement makes, which naga refuses.
    if count(module) != before {
        compact(module, KeepUnused::No);
    }
}

/// The statements of the whole module.
fn count(module: &Module) -> usize {
    fn inner(block: &Block) -> usize {
        block.iter().map(|s| 1 + match s {
            Statement::Block(b) => inner(b),
            Statement::If { accept, reject, .. } => inner(accept) + inner(reject),
            Statement::Switch { cases, .. } => cases.iter().map(|c| inner(&c.body)).sum(),
            Statement::Loop { body, continuing, .. } => inner(body) + inner(continuing),
            _ => 0,
        }).sum()
    }
    module.functions.iter().map(|(_, f)| inner(&f.body)).chain(module.entry_points.iter().map(|e| inner(&e.function.body))).sum()
}
