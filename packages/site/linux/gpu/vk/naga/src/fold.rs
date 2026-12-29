//! naga does not read OpSpecConstantOp. With the specialization constants set, its integer and boolean
//! operations are worked out here and each becomes a plain constant.

use std::collections::HashMap;

use crate::ir::*;

const TYPE_BOOL: u16 = 20;
const SPEC_CONSTANT_OP: u16 = 52;
const CONSTANT_TRUE: u16 = 41;
const CONSTANT_FALSE: u16 = 42;

#[derive(Default)]
pub struct Known {
    bools: Vec<u32>,
    values: HashMap<u32, u32>,
    parts: HashMap<u32, Vec<u32>>,
}

impl Known {
    /// Notes what `i` defines, and rewrites it where it is an operation that can be worked out. One that
    /// cannot (of vectors, floats or other widths) stays, and naga says so.
    pub fn see(&mut self, i: &mut Inst) {
        match i.op {
            TYPE_BOOL if !i.args.is_empty() => self.bools.push(i.args[0]),
            CONSTANT_TRUE | CONSTANT_FALSE if i.args.len() == 2 => {
                self.values.insert(i.args[1], u32::from(i.op == CONSTANT_TRUE));
            }
            CONSTANT if i.args.len() == 3 => {
                self.values.insert(i.args[1], i.args[2]);
            }
            CONSTANT_COMPOSITE if i.args.len() >= 2 => {
                self.parts.insert(i.args[1], i.args[2..].to_vec());
            }
            SPEC_CONSTANT_OP if i.args.len() >= 4 => {
                let (kind, id) = (i.args[0], i.args[1]);
                let Some(v) = self.work(i.args[2] as u16, &i.args[3..]) else { return };
                *i = if self.bools.contains(&kind) {
                    inst(if v != 0 { CONSTANT_TRUE } else { CONSTANT_FALSE }, &[kind, id])
                } else {
                    inst(CONSTANT, &[kind, id, v])
                };
                self.values.insert(id, v);
            }
            _ => {}
        }
    }

    fn work(&self, op: u16, args: &[u32]) -> Option<u32> {
        if op == 81 {
            // CompositeExtract, one level: the indices after it are literals.
            let part = *self.parts.get(args.first()?)?.get(*args.get(1)? as usize)?;
            return if args.len() == 2 { self.values.get(&part).copied() } else { None };
        }
        let v: Vec<u32> = args.iter().map(|a| self.values.get(a).copied()).collect::<Option<_>>()?;
        let a = *v.first()?;
        match op {
            113 | 114 => return Some(a),
            126 => return Some(a.wrapping_neg()),
            168 => return Some(u32::from(a == 0)),
            200 => return Some(!a),
            169 => return v.get(if a != 0 { 1 } else { 2 }).copied(),
            _ => {}
        }
        let b = *v.get(1)?;
        let (s, t) = (a as i32, b as i32);
        Some(match op {
            128 => a.wrapping_add(b),
            130 => a.wrapping_sub(b),
            132 => a.wrapping_mul(b),
            134 => a.checked_div(b)?,
            135 => s.checked_div(t)? as u32,
            137 => a.checked_rem(b)?,
            138 => s.checked_rem(t)? as u32,
            139 => {
                let r = s.checked_rem(t)?;
                (if r != 0 && (r < 0) != (t < 0) { r.wrapping_add(t) } else { r }) as u32
            }
            164 => u32::from((a != 0) == (b != 0)),
            165 => u32::from((a != 0) != (b != 0)),
            166 => u32::from(a != 0 || b != 0),
            167 => u32::from(a != 0 && b != 0),
            170 => u32::from(a == b),
            171 => u32::from(a != b),
            172 => u32::from(a > b),
            173 => u32::from(s > t),
            174 => u32::from(a >= b),
            175 => u32::from(s >= t),
            176 => u32::from(a < b),
            177 => u32::from(s < t),
            178 => u32::from(a <= b),
            179 => u32::from(s <= t),
            194 => a.checked_shr(b)?,
            195 => s.checked_shr(b)? as u32,
            196 => a.checked_shl(b)?,
            197 => a | b,
            198 => a ^ b,
            199 => a & b,
            _ => return None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_array_size_of_two_specialization_constants() {
        let mut known = Known::default();
        known.see(&mut inst(CONSTANT, &[1, 10, 6]));
        known.see(&mut inst(CONSTANT, &[1, 11, 4]));
        let mut product = inst(SPEC_CONSTANT_OP, &[1, 12, 132, 10, 11]);
        known.see(&mut product);
        assert!(product.op == CONSTANT && product.args == [1, 12, 24]);
        let mut less = inst(SPEC_CONSTANT_OP, &[2, 13, 177, 11, 12]);
        known.see(&mut inst(TYPE_BOOL, &[2]));
        known.see(&mut less);
        assert!(less.op == CONSTANT_TRUE);
        let mut by_nothing = inst(SPEC_CONSTANT_OP, &[1, 14, 134, 10, 99]);
        known.see(&mut by_nothing);
        assert!(by_nothing.op == SPEC_CONSTANT_OP);
    }
}
