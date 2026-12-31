//! Running minima, maxima and bitwise operations over a subgroup (subgroupInclusiveMin and its like). WGSL has the sums
//! and products alone, so the others go through the invocations in a loop, the same turns for all of the subgroup.

use naga::{BinaryOperator, Block, CollectiveOperation, Expression, Function, GatherMode, Handle, Literal, LocalVariable, MathFunction, Module, Scalar, ScalarKind, Span, Statement, SubgroupOperation, Type, TypeInner, UniqueArena, VectorSize};

const HERE: Span = Span::UNDEFINED;

pub fn apply(module: &mut Module) {
    let types = &mut module.types;
    let mut one = |f: &mut Function| {
        let mut body = std::mem::take(&mut f.body);
        walk(f, &mut body, types);
        f.body = body;
    };
    module.functions.iter_mut().for_each(|(_, f)| one(f));
    module.entry_points.iter_mut().for_each(|e| one(&mut e.function));
}

fn walk(f: &mut Function, block: &mut Block, types: &mut UniqueArena<Type>) {
    for (mut statement, span) in std::mem::take(block).span_into_iter() {
        match &mut statement {
            Statement::Block(inner) => walk(f, inner, types),
            Statement::If { accept, reject, .. } => {
                walk(f, accept, types);
                walk(f, reject, types);
            }
            Statement::Switch { cases, .. } => cases.iter_mut().for_each(|c| walk(f, &mut c.body, types)),
            Statement::Loop { body, continuing, .. } => {
                walk(f, body, types);
                walk(f, continuing, types);
            }
            Statement::SubgroupCollectiveOperation { op, collective_op, argument, result }
                if *collective_op != CollectiveOperation::Reduce && !matches!(op, SubgroupOperation::Add | SubgroupOperation::Mul) =>
            {
                Scan { f, types }.write(block, *op, *collective_op == CollectiveOperation::InclusiveScan, *argument, *result);
                continue;
            }
            _ => {}
        }
        block.push(statement, span);
    }
}

struct Scan<'a> {
    f: &'a mut Function,
    types: &'a mut UniqueArena<Type>,
}

impl Scan<'_> {
    fn bare(&mut self, e: Expression) -> Handle<Expression> {
        self.f.expressions.append(e, HERE)
    }

    /// An expression worked out where it stands.
    fn at(&mut self, block: &mut Block, e: Expression) -> Handle<Expression> {
        let before = self.f.expressions.len();
        let made = self.f.expressions.append(e, HERE);
        block.push(Statement::Emit(self.f.expressions.range_from(before)), HERE);
        made
    }

    fn binary(&mut self, block: &mut Block, op: BinaryOperator, left: Handle<Expression>, right: Handle<Expression>) -> Handle<Expression> {
        self.at(block, Expression::Binary { op, left, right })
    }

    fn number(&mut self, n: u32) -> Handle<Expression> {
        self.bare(Expression::Literal(Literal::U32(n)))
    }

    fn local(&mut self, name: &str, ty: Handle<Type>) -> Handle<Expression> {
        let v = self.f.local_variables.append(LocalVariable { name: Some(name.into()), ty, init: None }, HERE);
        self.bare(Expression::LocalVariable(v))
    }

    /// Of ones, the sum up to this invocation or over all.
    fn count(&mut self, block: &mut Block, one: Handle<Expression>, collective_op: CollectiveOperation, uint: Handle<Type>) -> Handle<Expression> {
        let result = self.bare(Expression::SubgroupOperationResult { ty: uint });
        block.push(Statement::SubgroupCollectiveOperation { op: SubgroupOperation::Add, collective_op, argument: one, result }, HERE);
        result
    }

    /// What the operation leaves every value as it is with. Infinity is no constant of WGSL: it is made of its bits.
    fn start(&mut self, block: &mut Block, op: SubgroupOperation, scalar: Scalar, size: Option<VectorSize>, bits: Handle<Expression>) -> Handle<Expression> {
        let least = matches!(op, SubgroupOperation::Min);
        let mut value = match (scalar.kind, op) {
            (ScalarKind::Float, _) => {
                let infinity = self.number(if least { 0x7f80_0000 } else { 0xff80_0000 });
                block.push(Statement::Store { pointer: bits, value: infinity }, HERE);
                let loaded = self.at(block, Expression::Load { pointer: bits });
                let ty = self.types.insert(Type { name: None, inner: TypeInner::Scalar(Scalar::F32) }, HERE);
                self.at(block, Expression::Bitcast { expr: loaded, ty })
            }
            (ScalarKind::Sint, _) => self.bare(Expression::Literal(Literal::I32(match op {
                SubgroupOperation::Min => i32::MAX,
                SubgroupOperation::Max => i32::MIN,
                SubgroupOperation::And => -1,
                _ => 0,
            }))),
            _ => self.number(if matches!(op, SubgroupOperation::Min | SubgroupOperation::And) { u32::MAX } else { 0 }),
        };
        if let Some(size) = size {
            value = self.at(block, Expression::Splat { size, value });
        }
        value
    }

    fn write(mut self, block: &mut Block, op: SubgroupOperation, inclusive: bool, argument: Handle<Expression>, result: Handle<Expression>) {
        let Expression::SubgroupOperationResult { ty } = self.f.expressions[result] else { return };
        let (scalar, size) = match self.types[ty].inner {
            TypeInner::Scalar(s) => (s, None),
            TypeInner::Vector { size, scalar } => (scalar, Some(size)),
            _ => return,
        };
        let uint = self.types.insert(Type { name: None, inner: TypeInner::Scalar(Scalar::U32) }, HERE);
        let (turn, seen, bits) = (self.local("turn", uint), self.local("seen", uint), self.local("bits", uint));
        let sofar = self.local("sofar", ty);
        let (none, one) = (self.number(0), self.number(1));
        let (five, low) = (self.number(5), self.number(31));
        let ballot = self.bare(Expression::SubgroupBallotResult);
        block.push(Statement::SubgroupBallot { result: ballot, predicate: None }, HERE);
        let own = self.count(block, one, CollectiveOperation::InclusiveScan, uint);
        let all = self.count(block, one, CollectiveOperation::Reduce, uint);
        let start = self.start(block, op, scalar, size, bits);
        for (pointer, value) in [(turn, none), (seen, none), (sofar, start)] {
            block.push(Statement::Store { pointer, value }, HERE);
        }

        let (mut body, mut continuing) = (Block::new(), Block::new());
        let count = self.at(&mut body, Expression::Load { pointer: seen });
        let done = self.binary(&mut body, BinaryOperator::GreaterEqual, count, all);
        let mut leave = Block::new();
        leave.push(Statement::Break, HERE);
        body.push(Statement::If { condition: done, accept: leave, reject: Block::new() }, HERE);
        let whose = self.at(&mut body, Expression::Load { pointer: turn });
        let theirs = self.bare(Expression::SubgroupOperationResult { ty });
        body.push(Statement::SubgroupGather { mode: GatherMode::Shuffle(whose), argument, result: theirs }, HERE);
        let word = self.binary(&mut body, BinaryOperator::ShiftRight, whose, five);
        let word = self.at(&mut body, Expression::Access { base: ballot, index: word });
        let by = self.binary(&mut body, BinaryOperator::And, whose, low);
        let bit = self.binary(&mut body, BinaryOperator::ShiftRight, word, by);
        let bit = self.binary(&mut body, BinaryOperator::And, bit, one);
        let there = self.binary(&mut body, BinaryOperator::Equal, bit, one);
        let mut counted = Block::new();
        let next = self.binary(&mut counted, BinaryOperator::Add, count, one);
        counted.push(Statement::Store { pointer: seen, value: next }, HERE);
        let mine = self.binary(&mut counted, if inclusive { BinaryOperator::LessEqual } else { BinaryOperator::Less }, next, own);
        let mut taken = Block::new();
        let before = self.at(&mut taken, Expression::Load { pointer: sofar });
        let math = |fun| Expression::Math { fun, arg: before, arg1: Some(theirs), arg2: None, arg3: None };
        let bitwise = |op| Expression::Binary { op, left: before, right: theirs };
        let after = self.at(&mut taken, match op {
            SubgroupOperation::Min => math(MathFunction::Min),
            SubgroupOperation::Max => math(MathFunction::Max),
            SubgroupOperation::And => bitwise(BinaryOperator::And),
            SubgroupOperation::Or => bitwise(BinaryOperator::InclusiveOr),
            _ => bitwise(BinaryOperator::ExclusiveOr),
        });
        taken.push(Statement::Store { pointer: sofar, value: after }, HERE);
        counted.push(Statement::If { condition: mine, accept: taken, reject: Block::new() }, HERE);
        body.push(Statement::If { condition: there, accept: counted, reject: Block::new() }, HERE);
        let now = self.at(&mut continuing, Expression::Load { pointer: turn });
        let next = self.binary(&mut continuing, BinaryOperator::Add, now, one);
        continuing.push(Statement::Store { pointer: turn, value: next }, HERE);
        block.push(Statement::Loop { body, continuing, break_if: None }, HERE);

        // The result has to come of an operation of the subgroup: a shuffle that leaves each value where it is.
        let value = self.at(block, Expression::Load { pointer: sofar });
        block.push(Statement::SubgroupGather { mode: GatherMode::ShuffleXor(none), argument: value, result }, HERE);
    }
}
