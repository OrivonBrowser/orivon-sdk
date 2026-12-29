//! SPIR-V as a list of instructions, and what the rewrites share.

use std::collections::HashMap;

pub const ENTRY_POINT: u16 = 15;
pub const CAPABILITY: u16 = 17;
pub const TYPE_INT: u16 = 21;
pub const TYPE_FLOAT: u16 = 22;
pub const TYPE_VECTOR: u16 = 23;
pub const TYPE_IMAGE: u16 = 25;
pub const TYPE_SAMPLED_IMAGE: u16 = 27;
pub const TYPE_ARRAY: u16 = 28;
pub const TYPE_POINTER: u16 = 32;
pub const CONSTANT: u16 = 43;
pub const CONSTANT_COMPOSITE: u16 = 44;
pub const SPEC_CONSTANT: u16 = 50;
pub const FUNCTION: u16 = 54;
pub const FUNCTION_CALL: u16 = 57;
pub const VARIABLE: u16 = 59;
pub const IMAGE_TEXEL_POINTER: u16 = 60;
pub const LOAD: u16 = 61;
pub const STORE: u16 = 62;
pub const COPY_MEMORY: u16 = 63;
pub const ACCESS_CHAIN: u16 = 65;
pub const IN_BOUNDS_ACCESS_CHAIN: u16 = 66;
pub const ARRAY_LENGTH: u16 = 68;
pub const DECORATE: u16 = 71;
pub const NAME: u16 = 5;
pub const VECTOR_SHUFFLE: u16 = 79;
pub const COMPOSITE_CONSTRUCT: u16 = 80;
pub const COPY_OBJECT: u16 = 83;
pub const SAMPLED_IMAGE: u16 = 86;
pub const SAMPLE_IMPLICIT: u16 = 87;
pub const SAMPLE_EXPLICIT: u16 = 88;
pub const IMAGE_FETCH: u16 = 95;
pub const IMAGE_GATHER: u16 = 96;
pub const IMAGE_READ: u16 = 98;
pub const IMAGE: u16 = 100;
pub const QUERY_SIZE: u16 = 104;
pub const CONVERT_F_TO_S: u16 = 110;
pub const SHIFT_RIGHT: u16 = 195;
pub const BITWISE_AND: u16 = 199;
pub const SHIFT_RIGHT_LOGICAL: u16 = 194;

pub const DEC_SPEC_ID: u32 = 1;
pub const DEC_BUILTIN: u32 = 11;
pub const DEC_BINDING: u32 = 33;
pub const DEC_DESCRIPTOR_SET: u32 = 34;
pub const DEC_INPUT_ATTACHMENT: u32 = 43;
pub const CLASS_UNIFORM_CONSTANT: u32 = 0;
pub const CLASS_INPUT: u32 = 1;

#[derive(Clone)]
pub struct Inst {
    pub op: u16,
    pub args: Vec<u32>,
}

pub fn inst(op: u16, args: &[u32]) -> Inst {
    Inst { op, args: args.to_vec() }
}

pub struct Module {
    pub head: [u32; 3],
    pub bound: u32,
    pub schema: u32,
    pub code: Vec<Inst>,
}

impl Module {
    pub fn parse(words: &[u32]) -> Result<Module, String> {
        if words.len() < 5 || words[0] != 0x0723_0203 {
            return Err("not SPIR-V".into());
        }
        let bound = words[3];
        if bound > 0x40_0000 {
            return Err("SPIR-V id bound too large".into());
        }
        let mut code = Vec::new();
        let mut at = 5;
        while at < words.len() {
            let len = (words[at] >> 16) as usize;
            if len == 0 || at + len > words.len() {
                return Err("truncated SPIR-V".into());
            }
            code.push(Inst { op: words[at] as u16, args: words[at + 1..at + len].to_vec() });
            at += len;
        }
        Ok(Module { head: [words[0], words[1], words[2]], bound, schema: words[4], code })
    }

    pub fn words(&self) -> Vec<u32> {
        let mut out = vec![self.head[0], self.head[1], self.head[2], self.bound, self.schema];
        for i in &self.code {
            out.push((((i.args.len() + 1) as u32) << 16) | u32::from(i.op));
            out.extend(&i.args);
        }
        out
    }

    pub fn fresh(&mut self) -> u32 {
        self.bound += 1;
        self.bound - 1
    }

    /// Instructions of this op with at least this many arguments.
    pub fn all(&self, op: u16, least: usize) -> impl Iterator<Item = &Inst> {
        self.code.iter().filter(move |i| i.op == op && i.args.len() >= least)
    }

    /// Where types and globals end.
    pub fn functions_at(&self) -> usize {
        self.code.iter().position(|i| i.op == FUNCTION).unwrap_or(self.code.len())
    }

    /// The id of a declaration equal to `op, args` (the result id at `at` left out), made if there is none.
    pub fn declare(&mut self, op: u16, args: &[u32], at: usize) -> u32 {
        let same = |i: &&Inst| {
            i.op == op && i.args.len() == args.len() + 1 && i.args[..at] == args[..at] && i.args[at + 1..] == args[at..]
        };
        if let Some(found) = self.code.iter().find(same) {
            return found.args[at];
        }
        let id = self.fresh();
        let mut all = args.to_vec();
        all.insert(at, id);
        let end = self.functions_at();
        self.code.insert(end, Inst { op, args: all });
        id
    }

    /// Values of the integer constants.
    pub fn constants(&self) -> HashMap<u32, u32> {
        self.code
            .iter()
            .filter(|i| (i.op == CONSTANT || i.op == SPEC_CONSTANT) && i.args.len() >= 3)
            .map(|i| (i.args[1], i.args[2]))
            .collect()
    }

    pub fn decoration(&self, target: u32, which: u32) -> Option<u32> {
        self.all(DECORATE, 3).find(|i| i.args[0] == target && i.args[1] == which).map(|i| i.args[2])
    }

    /// Ids added to every entry point's list of globals where `has` is listed or `always`.
    pub fn interface(&mut self, has: u32, add: &[u32], always: bool) {
        for i in &mut self.code {
            if i.op != ENTRY_POINT {
                continue;
            }
            let mut start = 2;
            while start < i.args.len() && i.args[start].to_le_bytes().iter().all(|b| *b != 0) {
                start += 1;
            }
            let at = i.args.iter().skip(start + 1).position(|a| *a == has).map(|p| p + start + 1);
            if let Some(at) = at {
                i.args.remove(at);
                i.args.extend(add);
            } else if always {
                i.args.extend(add);
            }
        }
    }
}
