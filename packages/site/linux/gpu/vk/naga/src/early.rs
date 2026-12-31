//! layout(early_fragment_tests): the depth and stencil tests come before the shader. WebGPU has no word for it. What the
//! shader writes as its depth counts for nothing then. What fails the depth test may not store anything: where the
//! caller asks, the shader looks at a copy of the depth and stencil as they stood before the draw and gives up what
//! fails. That a
//! fragment the shader discards has changed them is seen to by the caller, with a draw of the tests alone.

use naga::{AddressSpace, BinaryOperator, Binding, Block, BuiltIn, Expression, Function, FunctionArgument, GlobalVariable, Handle, ImageClass, ImageDimension, Literal, MathFunction, Module, ResourceBinding, Scalar, ScalarKind, ShaderStage, Span, Statement, Type, TypeInner, VectorSize};

use crate::ir;

/// Among the flags of a translation: ask for the look at the copy.
pub const LOOK: u32 = 4;
/// The depth is of 16 bits, and so is what it is compared with.
pub const SHORT: u32 = 8;
/// Where in the flags the comparison stands, as VkCompareOp numbers it.
pub const COMPARE_AT: u32 = 4;
/// The copies' bindings in group 0, beside the push constants.
pub const DEPTH: u32 = 998;
pub const STENCIL: u32 = 997;

const HERE: Span = Span::UNDEFINED;
const EXECUTION_MODE: u16 = 16;
const EARLY_FRAGMENT_TESTS: u32 = 9;
const DEPTH_REPLACING: u32 = 12;
const FRAG_DEPTH: u32 = 22;
const CLASS_PRIVATE: u32 = 6;

/// The depth written by a shader whose tests came first: kept to itself.
pub fn depth_unwritten(m: &mut ir::Module) {
    let entries: Vec<u32> = m.all(EXECUTION_MODE, 2).filter(|i| i.args[1] == EARLY_FRAGMENT_TESTS).map(|i| i.args[0]).collect();
    let Some(var) = m.all(ir::DECORATE, 3).find(|d| d.args[1] == ir::DEC_BUILTIN && d.args[2] == FRAG_DEPTH).map(|d| d.args[0]) else { return };
    if !m.all(ir::ENTRY_POINT, 3).any(|e| entries.contains(&e.args[1]) && e.args[2..].contains(&var)) {
        return;
    }
    m.code.retain(|i| !(i.op == ir::DECORATE && i.args[0] == var) && !(i.op == EXECUTION_MODE && i.args.get(1) == Some(&DEPTH_REPLACING)));
    m.interface(var, &[], false);
    let pointer = m.all(ir::VARIABLE, 3).find(|v| v.args[1] == var).map(|v| v.args[0]);
    let Some(ty) = m.all(ir::TYPE_POINTER, 3).find(|p| Some(p.args[0]) == pointer).map(|p| p.args[2]) else { return };
    let private = m.declare(ir::TYPE_POINTER, &[CLASS_PRIVATE, ty], 0);
    m.code.retain(|v| !(v.op == ir::VARIABLE && v.args[1] == var));
    let end = m.functions_at();
    m.code.insert(end, ir::inst(ir::VARIABLE, &[private, var, CLASS_PRIVATE]));
}

fn discards(block: &Block) -> bool {
    block.iter().any(|s| match s {
        Statement::Kill => true,
        Statement::Block(b) => discards(b),
        Statement::If { accept, reject, .. } => discards(accept) || discards(reject),
        Statement::Loop { body, continuing, .. } => discards(body) || discards(continuing),
        Statement::Switch { cases, .. } => cases.iter().any(|c| discards(&c.body)),
        _ => false,
    })
}

/// Whether the tests come before a fragment shader of the module, and if so, whether it discards.
pub fn found(module: &Module) -> Option<bool> {
    let early = module.entry_points.iter().any(|e| e.stage == ShaderStage::Fragment && e.early_depth_test == Some(naga::EarlyDepthTest::Force));
    early.then(|| module.functions.iter().any(|(_, f)| discards(&f.body)) || module.entry_points.iter().any(|e| discards(&e.function.body)))
}

/// VkCompareOp; none for `never` and `always`, which nothing is looked up for.
fn comparison(number: u32) -> Option<BinaryOperator> {
    Some(match number {
        1 => BinaryOperator::Less,
        2 => BinaryOperator::Equal,
        3 => BinaryOperator::LessEqual,
        4 => BinaryOperator::Greater,
        5 => BinaryOperator::NotEqual,
        6 => BinaryOperator::GreaterEqual,
        _ => return None,
    })
}

/// The stencil test: how it compares, the mask of what it compares, and the reference.
pub type Stencil = (u32, u32, u32);

/// What is compared with a copy: the copy, how, and what of the test the shader has to know.
enum Test {
    Depth { copy: Handle<GlobalVariable>, compare: BinaryOperator, short: bool },
    Stencil { copy: Handle<GlobalVariable>, compare: BinaryOperator, mask: u32, reference: u32 },
}

fn copy(module: &mut Module, class: ImageClass, binding: u32) -> Handle<GlobalVariable> {
    let ty = module.types.insert(Type { name: None, inner: TypeInner::Image { dim: ImageDimension::D2, arrayed: false, class } }, HERE);
    let var = GlobalVariable {
        name: Some("orivon_before".into()),
        space: AddressSpace::Handle,
        binding: Some(ResourceBinding { group: 0, binding }),
        ty,
        init: None,
        memory_decorations: Default::default(),
    };
    module.global_variables.append(var, HERE)
}

/// The look at the copies, before anything else a fragment shader does.
pub fn look(module: &mut Module, flags: u32, stencil: Option<Stencil>) {
    let mut tests = Vec::new();
    if let Some(compare) = comparison(flags >> COMPARE_AT & 7) {
        tests.push(Test::Depth { copy: copy(module, ImageClass::Depth { multi: false }, DEPTH), compare, short: flags & SHORT != 0 });
    }
    if let Some((compare, mask, reference)) = stencil.and_then(|(c, m, r)| Some((comparison(c)?, m & 0xff, r & 0xff))) {
        tests.push(Test::Stencil { copy: copy(module, ImageClass::Sampled { kind: ScalarKind::Uint, multi: false }, STENCIL), compare, mask, reference });
    }
    let vector = module.types.insert(Type { name: None, inner: TypeInner::Vector { size: VectorSize::Quad, scalar: Scalar::F32 } }, HERE);
    for entry in module.entry_points.iter_mut().filter(|e| e.stage == ShaderStage::Fragment && e.early_depth_test == Some(naga::EarlyDepthTest::Force)) {
        let f = &mut entry.function;
        let place = f.arguments.iter().position(|a| matches!(a.binding, Some(Binding::BuiltIn(BuiltIn::Position { .. })))).unwrap_or_else(|| {
            f.arguments.push(FunctionArgument { name: Some("orivon_at".into()), ty: vector, binding: Some(Binding::BuiltIn(BuiltIn::Position { invariant: false })) });
            f.arguments.len() - 1
        });
        let mut head = Block::new();
        tests.iter().for_each(|t| first(f, &mut head, place as u32, t));
        let body = std::mem::take(&mut f.body);
        head.extend_block(body);
        f.body = head;
    }
}

/// One test: what fails it is given up.
fn first(f: &mut Function, block: &mut Block, place: u32, test: &Test) {
    let at = f.expressions.append(Expression::FunctionArgument(place), HERE);
    let (Test::Depth { copy, .. } | Test::Stencil { copy, .. }) = test;
    let image = f.expressions.append(Expression::GlobalVariable(*copy), HERE);
    let level = f.expressions.append(Expression::Literal(Literal::I32(0)), HERE);
    let constants = match *test {
        Test::Depth { .. } => [Literal::F32(65535.0); 2],
        Test::Stencil { mask, reference, .. } => [Literal::U32(mask), Literal::U32(reference & mask)],
    }
    .map(|l| f.expressions.append(Expression::Literal(l), HERE));
    let mut emit = |e: Expression| {
        let from = f.expressions.len();
        let made = f.expressions.append(e, HERE);
        block.push(Statement::Emit(f.expressions.range_from(from)), HERE);
        made
    };
    let xy = emit(Expression::Swizzle { size: VectorSize::Bi, vector: at, pattern: naga::SwizzleComponent::XYZW });
    let coordinate = emit(Expression::As { expr: xy, target: Scalar { kind: ScalarKind::Sint, width: 4 } });
    let mut stood = emit(Expression::ImageLoad { image, coordinate, array_index: None, sample: None, level: Some(level) });
    let condition = match *test {
        Test::Depth { compare, short, .. } => {
            let mut own = emit(Expression::AccessIndex { base: at, index: 2 });
            if short {
                for value in [&mut stood, &mut own] {
                    let many = emit(Expression::Binary { op: BinaryOperator::Multiply, left: *value, right: constants[0] });
                    *value = emit(Expression::Math { fun: MathFunction::Round, arg: many, arg1: None, arg2: None, arg3: None });
                }
            }
            emit(Expression::Binary { op: compare, left: own, right: stood })
        }
        Test::Stencil { compare, .. } => {
            let red = emit(Expression::AccessIndex { base: stood, index: 0 });
            let masked = emit(Expression::Binary { op: BinaryOperator::And, left: red, right: constants[0] });
            emit(Expression::Binary { op: compare, left: constants[1], right: masked })
        }
    };
    let mut gone = Block::new();
    gone.push(Statement::Kill, HERE);
    block.push(Statement::If { condition, accept: Block::new(), reject: gone }, HERE);
}
