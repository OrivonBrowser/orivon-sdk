//! Writing SPIR-V into a function: types and constants are declared among the globals, which `m` then holds
//! alone, and instructions go to `out`.

use std::collections::HashMap;

use crate::ir::*;

pub const TYPE_BOOL: u16 = 20;
pub const TYPE_MATRIX: u16 = 24;
pub const TYPE_STRUCT: u16 = 30;
pub const COMPOSITE_EXTRACT: u16 = 81;
pub const BITCAST: u16 = 124;
pub const SELECT: u16 = 169;

/// A scalar or vector type: its component type and how many there are (1 for a scalar).
#[derive(Clone, Copy)]
pub struct Shape {
    pub scalar: u32,
    pub n: u32,
}

pub struct Emit<'a> {
    pub m: &'a mut Module,
    pub out: Vec<Inst>,
    /// id -> its type.
    pub types: HashMap<u32, u32>,
}

impl Emit<'_> {
    pub fn declared(&self, id: u32) -> Option<&Inst> {
        self.m.code.iter().find(|i| matches!(i.op, 19..=32) && i.args.first() == Some(&id))
    }

    pub fn shape(&self, ty: u32) -> Result<Shape, String> {
        let found = self.declared(ty).ok_or("an operation on a value of no known type")?;
        Ok(if found.op == TYPE_VECTOR { Shape { scalar: found.args[1], n: found.args[2] } } else { Shape { scalar: ty, n: 1 } })
    }

    pub fn of(&self, id: u32) -> Result<u32, String> {
        self.types.get(&id).copied().ok_or_else(|| "an operation on a value of no known type".to_string())
    }

    /// 32-bit floats only: what else there is has no home in WebGPU.
    pub fn float32(&self, s: Shape) -> Result<(), String> {
        match self.declared(s.scalar) {
            Some(i) if i.op == TYPE_FLOAT && i.args.get(1) == Some(&32) => Ok(()),
            _ => Err("a float operation of another width than 32 bits".into()),
        }
    }

    pub fn vector(&mut self, scalar: u32, n: u32) -> u32 {
        if n == 1 {
            scalar
        } else {
            self.m.declare(TYPE_VECTOR, &[scalar, n], 0)
        }
    }

    pub fn uint(&mut self, n: u32) -> u32 {
        let u = self.m.declare(TYPE_INT, &[32, 0], 0);
        self.vector(u, n)
    }

    pub fn boolean(&mut self, n: u32) -> u32 {
        let b = self.m.declare(TYPE_BOOL, &[], 0);
        self.vector(b, n)
    }

    /// A constant of `scalar` with these bits, in each of `n` components.
    pub fn splat(&mut self, scalar: u32, bits: u32, n: u32) -> u32 {
        let one = self.m.declare(CONSTANT, &[scalar, bits], 1);
        if n == 1 {
            return one;
        }
        let ty = self.vector(scalar, n);
        let mut args = vec![ty];
        args.extend(std::iter::repeat(one).take(n as usize));
        self.m.declare(CONSTANT_COMPOSITE, &args, 1)
    }

    pub fn ubits(&mut self, value: u32, n: u32) -> u32 {
        let u = self.m.declare(TYPE_INT, &[32, 0], 0);
        self.splat(u, value, n)
    }

    /// The import of GLSL.std.450, made if the shader has none.
    pub fn glsl(&mut self) -> u32 {
        let name: Vec<u32> = b"GLSL.std.450\0\0\0\0".chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
        if let Some(found) = self.m.all(11, 2).find(|i| i.args[1..] == name[..]) {
            return found.args[0];
        }
        let id = self.m.fresh();
        let mut args = vec![id];
        args.extend(&name);
        // Imports stand before the memory model (op 14).
        let at = self.m.code.iter().position(|i| i.op == 14).unwrap_or(0);
        self.m.code.insert(at, Inst { op: 11, args });
        id
    }

    /// `op` with the result type `ty`, into a new id.
    pub fn op(&mut self, op: u16, ty: u32, operands: &[u32]) -> u32 {
        let id = self.m.fresh();
        self.op_as(op, ty, id, operands);
        id
    }

    pub fn op_as(&mut self, op: u16, ty: u32, id: u32, operands: &[u32]) {
        let mut args = vec![ty, id];
        args.extend(operands);
        self.types.insert(id, ty);
        self.out.push(Inst { op, args });
    }
}

/// The type of every value that names one.
pub fn types_of(m: &Module) -> HashMap<u32, u32> {
    let types: std::collections::HashSet<u32> = m.code.iter().filter(|i| matches!(i.op, 19..=39)).filter_map(|i| i.args.first().copied()).collect();
    m.code
        .iter()
        .filter(|i| !matches!(i.op, 3..=8 | 10 | 11 | 14..=39 | 71 | 72) && i.args.len() >= 2 && types.contains(&i.args[0]))
        .map(|i| (i.args[1], i.args[0]))
        .collect()
}
