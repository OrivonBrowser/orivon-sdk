//! Subgroup operations. WGSL has votes, ballots, reductions, shuffles and quads; what else SPIR-V has is written with
//! those: elections, votes on equality, the bits of a ballot, the masks gl_SubgroupEqMask and its like, truth values.

use crate::emit::*;
use crate::ends::around;
use crate::ir::*;

/// gl_NumSubgroups, gl_SubgroupID.
const COUNT: u32 = 38;
const WHICH: u32 = 40;
const INVOCATION: u32 = 41;
const SIZE: u32 = 36;
/// gl_SubgroupEqMask, Ge, Gt, Le, Lt.
const MASKS: std::ops::RangeInclusive<u32> = 4416..=4420;
const SUBGROUP: u32 = 3;
const CLUSTERED: u32 = 3;
const CLASS_PRIVATE: u32 = 6;
const EXT_INST: u16 = 12;
const CONSTANT_TRUE: u16 = 41;
const VECTOR_EXTRACT_DYNAMIC: u16 = 77;
const IADD: u16 = 128;
const ISUB: u16 = 130;
const ALL: u16 = 155;
const I_EQUAL: u16 = 170;
const I_NOT_EQUAL: u16 = 171;
const U_GREATER: u16 = 172;
const U_GREATER_EQUAL: u16 = 174;
const F_ORD_EQUAL: u16 = 180;
const SHIFT_LEFT: u16 = 196;
const NOT: u16 = 200;
const BIT_COUNT: u16 = 205;
const CONTROL_BARRIER: u16 = 224;
const MEMORY_BARRIER: u16 = 225;
const UMIN: u32 = 38;
const ELECT: u16 = 333;
const VOTE_ALL: u16 = 334;
const ALL_EQUAL: u16 = 336;
const BROADCAST_FIRST: u16 = 338;
const BALLOT: u16 = 339;
const INVERSE_BALLOT: u16 = 340;
const BALLOT_EXTRACT: u16 = 341;
const BALLOT_COUNT: u16 = 342;
const FIND_LSB: u16 = 343;
const FIND_MSB: u16 = 344;
const LOGICAL: std::ops::RangeInclusive<u16> = 362..=364;
const BITWISE: u16 = 359;

/// A built-in input and the type it is declared with.
#[derive(Clone, Copy)]
struct Input {
    var: u32,
    ty: u32,
}

/// What the operations here read, where a shader has any.
pub struct Subgroup {
    invocation: Input,
    size: Input,
}

fn input(m: &mut Module, builtin: u32) -> Input {
    let declared = m.all(DECORATE, 3).find(|d| d.args[1] == DEC_BUILTIN && d.args[2] == builtin).map(|d| d.args[0]);
    if let Some(var) = declared {
        let pointer = m.all(VARIABLE, 3).find(|v| v.args[1] == var).map(|v| v.args[0]);
        if let Some(ty) = m.all(TYPE_POINTER, 3).find(|p| Some(p.args[0]) == pointer).map(|p| p.args[2]) {
            return Input { var, ty };
        }
    }
    let ty = m.declare(TYPE_INT, &[32, 0], 0);
    let pointer = m.declare(TYPE_POINTER, &[CLASS_INPUT, ty], 0);
    let var = m.fresh();
    let end = m.functions_at();
    m.code.insert(end, inst(VARIABLE, &[pointer, var, CLASS_INPUT]));
    let at = m.code.iter().position(|i| i.op == DECORATE).or_else(|| m.code.iter().position(|i| matches!(i.op, 19..=39))).unwrap_or(0);
    m.code.insert(at, inst(DECORATE, &[var, DEC_BUILTIN, builtin]));
    m.interface(var, &[var], true);
    Input { var, ty }
}

/// The inputs the operations read, declared where the shader has not, and the masks worked out as it begins.
pub fn prepare(m: &mut Module) -> Result<Option<Subgroup>, String> {
    let masks: Vec<(u32, u32)> = m.all(DECORATE, 3).filter(|d| d.args[1] == DEC_BUILTIN && MASKS.contains(&d.args[2])).map(|d| (d.args[0], d.args[2])).collect();
    let reads = m.all(DECORATE, 3).any(|d| d.args[1] == DEC_BUILTIN && matches!(d.args[2], SIZE | COUNT | WHICH | INVOCATION));
    if masks.is_empty() && !reads && !m.code.iter().any(|i| matches!(i.op, 333..=366)) {
        return Ok(None);
    }
    if m.code.iter().any(|i| matches!(i.op, 342 | 349..=364) && i.args.get(3) == Some(&CLUSTERED)) {
        return Err("an operation over clusters of a subgroup (subgroupClustered*): WGSL has none, and the device does not offer them".into());
    }
    let s = Subgroup { invocation: input(m, INVOCATION), size: input(m, SIZE) };
    if masks.is_empty() {
        return Ok(Some(s));
    }
    for &(var, _) in &masks {
        m.code.retain(|d| !(d.op == DECORATE && d.args[0] == var));
        m.interface(var, &[], false);
        let pointer = m.all(VARIABLE, 3).find(|v| v.args[1] == var).map(|v| v.args[0]);
        let ty = m.all(TYPE_POINTER, 3).find(|p| Some(p.args[0]) == pointer).map(|p| p.args[2]).ok_or("a subgroup mask with no type")?;
        let private = m.declare(TYPE_POINTER, &[CLASS_PRIVATE, ty], 0);
        m.code.retain(|v| !(v.op == VARIABLE && v.args.get(1) == Some(&var)));
        let end = m.functions_at();
        m.code.insert(end, inst(VARIABLE, &[private, var, CLASS_PRIVATE]));
    }
    let body = m.code.split_off(m.functions_at());
    let entries = m.all(ENTRY_POINT, 3).count();
    let types = types_of(m);
    let mut begins = Vec::new();
    for _ in 0..entries {
        let mut e = Emit { m, out: Vec::new(), types: types.clone() };
        let vector = e.uint(4);
        let (id, size) = (s.load(&mut e, s.invocation), s.load(&mut e, s.size));
        let one = e.ubits(1, 1);
        let next = e.op(IADD, e.of(id)?, &[id, one]);
        let (below, upto, whole) = (first_bits(&mut e, id), first_bits(&mut e, next), first_bits(&mut e, size));
        for &(var, which) in &masks {
            let without = if which == 4416 || which == 4417 { below } else { upto };
            let value = match which {
                4419 => upto,
                4420 => below,
                _ => {
                    let rest = e.op(NOT, vector, &[without]);
                    e.op(BITWISE_AND, vector, &[if which == 4416 { upto } else { whole }, rest])
                }
            };
            e.out.push(inst(STORE, &[var, value]));
        }
        begins.push(e.out);
    }
    m.code.extend(body);
    let mut begins = begins.into_iter();
    around(m, |_, _, out| out.extend(begins.next().unwrap_or_default()), |_, _, _| {});
    Ok(Some(s))
}

/// The ballot of the first `n` invocations.
fn first_bits(e: &mut Emit, n: u32) -> u32 {
    let (vector, boolean) = (e.uint(4), e.boolean(4));
    let starts: Vec<u32> = std::iter::once(vector).chain([0, 32, 64, 96].map(|k| e.ubits(k, 1))).collect();
    let starts = e.m.declare(CONSTANT_COMPOSITE, &starts, 1);
    let n = e.op(COMPOSITE_CONSTRUCT, vector, &[n, n, n, n]);
    let (none, one, all, width, most) = (e.ubits(0, 4), e.ubits(1, 4), e.ubits(u32::MAX, 4), e.ubits(32, 4), e.ubits(31, 4));
    let past = e.op(U_GREATER, boolean, &[n, starts]);
    let left = e.op(ISUB, vector, &[n, starts]);
    let left = e.op(SELECT, vector, &[past, left, none]);
    let set = e.glsl();
    let short = e.op(EXT_INST, vector, &[set, UMIN, left, most]);
    let bits = e.op(SHIFT_LEFT, vector, &[one, short]);
    let bits = e.op(ISUB, vector, &[bits, one]);
    let full = e.op(U_GREATER_EQUAL, boolean, &[left, width]);
    e.op(SELECT, vector, &[full, all, bits])
}

impl Subgroup {
    fn load(&self, e: &mut Emit, from: Input) -> u32 {
        let value = e.op(LOAD, from.ty, &[from.var]);
        let uint = e.uint(1);
        if from.ty == uint { value } else { e.op(BITCAST, uint, &[value]) }
    }

    /// Whether the invocation `at` is in a ballot.
    fn bit(&self, e: &mut Emit, ballot: u32, at: u32) -> (u32, u32) {
        let uint = e.uint(1);
        let (five, low, one, none) = (e.ubits(5, 1), e.ubits(31, 1), e.ubits(1, 1), e.ubits(0, 1));
        let word = e.op(SHIFT_RIGHT_LOGICAL, uint, &[at, five]);
        let word = e.op(VECTOR_EXTRACT_DYNAMIC, uint, &[ballot, word]);
        let by = e.op(BITWISE_AND, uint, &[at, low]);
        let bit = e.op(SHIFT_RIGHT_LOGICAL, uint, &[word, by]);
        (e.op(BITWISE_AND, uint, &[bit, one]), none)
    }

    /// Writes `i` with what WGSL has. False where it stands as it is.
    pub fn one(&self, e: &mut Emit, i: &Inst) -> Result<bool, String> {
        let a = &i.args;
        let (kind, id) = match a[..] {
            [kind, id, ..] if a.len() > 2 && i.op >= ELECT => (kind, id),
            _ => return self.barrier(e, i),
        };
        let (scope, uint) = (a[2], e.uint(1));
        match i.op {
            ELECT => {
                let own = self.load(e, self.invocation);
                let first = e.op(BROADCAST_FIRST, uint, &[scope, own]);
                e.op_as(I_EQUAL, kind, id, &[own, first]);
            }
            ALL_EQUAL => {
                let value = numbers(e, a[3])?;
                let ty = e.of(value)?;
                let s = e.shape(ty)?;
                let float = e.declared(s.scalar).is_some_and(|t| t.op == TYPE_FLOAT);
                let first = e.op(BROADCAST_FIRST, ty, &[scope, value]);
                let (one, many) = (e.boolean(1), e.boolean(s.n));
                let mut same = e.op(if float { F_ORD_EQUAL } else { I_EQUAL }, many, &[value, first]);
                if s.n > 1 {
                    same = e.op(ALL, one, &[same]);
                }
                e.op_as(VOTE_ALL, kind, id, &[scope, same]);
            }
            INVERSE_BALLOT | BALLOT_EXTRACT => {
                let at = if i.op == INVERSE_BALLOT { self.load(e, self.invocation) } else { a[4] };
                let (bit, none) = self.bit(e, a[3], at);
                e.op_as(I_NOT_EQUAL, kind, id, &[bit, none]);
            }
            BALLOT_COUNT => {
                let vector = e.uint(4);
                // Reduce counts all of the subgroup, InclusiveScan (1) up to this invocation, ExclusiveScan (2) below it.
                let mut upto = self.load(e, if a[3] == 0 { self.size } else { self.invocation });
                if a[3] == 1 {
                    let one = e.ubits(1, 1);
                    upto = e.op(IADD, uint, &[upto, one]);
                }
                let mask = first_bits(e, upto);
                let bits = e.op(BITWISE_AND, vector, &[a[4], mask]);
                let counts = e.op(BIT_COUNT, vector, &[bits]);
                let parts = [0, 1, 2, 3].map(|k| e.op(COMPOSITE_EXTRACT, uint, &[counts, k]));
                let low = e.op(IADD, uint, &[parts[0], parts[1]]);
                let high = e.op(IADD, uint, &[parts[2], parts[3]]);
                e.op_as(IADD, kind, id, &[low, high]);
            }
            // Bits past the subgroup count for nothing.
            FIND_LSB | FIND_MSB => {
                let vector = e.uint(4);
                let size = self.load(e, self.size);
                let whole = first_bits(e, size);
                let there = e.op(BITWISE_AND, vector, &[a[3], whole]);
                e.op_as(i.op, kind, id, &[scope, there]);
            }
            // WGSL's take numbers alone: a truth goes as 0 or 1.
            337 | 338 | 345..=348 | 362..=366 => {
                let at = if LOGICAL.contains(&i.op) { 4 } else { 3 };
                let value = numbers(e, a[at])?;
                if value == a[at] {
                    return Ok(false);
                }
                let mut operands = a[2..].to_vec();
                operands[at - 2] = value;
                let op = if LOGICAL.contains(&i.op) { i.op - 362 + BITWISE } else { i.op };
                let ty = e.of(value)?;
                let n = e.shape(ty)?.n;
                let got = e.op(op, ty, &operands);
                let none = e.ubits(0, n);
                e.op_as(I_NOT_EQUAL, kind, id, &[got, none]);
            }
            _ => return Ok(false),
        }
        Ok(true)
    }

    /// WGSL's barriers are the workgroup's. A subgroup runs together, so its own barrier is an operation of the whole
    /// subgroup, over which no compiler moves a read or a write.
    fn barrier(&self, e: &mut Emit, i: &Inst) -> Result<bool, String> {
        let constants = e.m.constants();
        let scoped = |at: usize| i.args.get(at).and_then(|s| constants.get(s)) == Some(&SUBGROUP);
        match i.op {
            CONTROL_BARRIER if scoped(0) => {
                let vector = e.uint(4);
                let boolean = e.boolean(1);
                let yes = e.m.declare(CONSTANT_TRUE, &[boolean], 1);
                e.op(BALLOT, vector, &[i.args[0], yes]);
                Ok(true)
            }
            MEMORY_BARRIER if scoped(0) => Ok(true),
            _ => Ok(false),
        }
    }
}

/// `value`, or 0 and 1 where it is a truth.
fn numbers(e: &mut Emit, value: u32) -> Result<u32, String> {
    let s = e.shape(e.of(value)?)?;
    if !e.declared(s.scalar).is_some_and(|t| t.op == TYPE_BOOL) {
        return Ok(value);
    }
    let ty = e.uint(s.n);
    let (one, none) = (e.ubits(1, s.n), e.ubits(0, s.n));
    Ok(e.op(SELECT, ty, &[value, one, none]))
}
