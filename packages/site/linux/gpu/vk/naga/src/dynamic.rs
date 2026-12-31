//! An array of descriptors indexed by a value the shader works out: every element is read, and the result of
//! the one the index names is selected. For what is read from an image; there is no selecting a buffer.

use std::collections::HashMap;

use crate::ir::*;

const TYPE_BOOL: u16 = 20;
const SELECT: u16 = 169;
const I_EQUAL: u16 = 170;

/// What stands for one id: a value an element, and which of them is meant.
#[derive(Clone)]
struct Many {
    ids: Vec<u32>,
    index: u32,
}

#[derive(Default)]
pub struct Dynamic {
    boolean: u32,
    /// (index id) -> the constants 0, 1, .. of its type.
    numbers: HashMap<u32, Vec<u32>>,
    pointers: HashMap<u32, Many>,
    values: HashMap<u32, Many>,
}

/// The result type of the instruction that made `id`, for the kinds an index comes from.
fn kind_of(m: &Module, id: u32) -> Option<u32> {
    m.code.iter().find(|i| matches!(i.op, 43 | 50 | 55 | LOAD | 81 | COPY_OBJECT | 109..=124 | 126..=205 | 245) && i.args.get(1) == Some(&id)).map(|i| i.args[0])
}

impl Dynamic {
    /// Declares what the selections need: before the code is taken apart.
    pub fn declare(m: &mut Module, elements: &HashMap<u32, Vec<u32>>, constants: &HashMap<u32, u32>) -> Result<Dynamic, String> {
        let wanted: Vec<(u32, usize)> = m
            .code
            .iter()
            .filter(|i| matches!(i.op, ACCESS_CHAIN | IN_BOUNDS_ACCESS_CHAIN) && i.args.len() == 4 && !constants.contains_key(&i.args[3]))
            .filter_map(|i| elements.get(&i.args[2]).map(|ids| (i.args[3], ids.len())))
            .collect();
        let mut out = Dynamic::default();
        if wanted.is_empty() {
            return Ok(out);
        }
        out.boolean = m.declare(TYPE_BOOL, &[], 0);
        for (index, count) in wanted {
            let kind = kind_of(m, index).ok_or("an array of descriptors indexed by a value of no known type")?;
            let numbers = (0..count as u32).map(|k| m.declare(CONSTANT, &[kind, k], 1)).collect();
            out.numbers.insert(index, numbers);
        }
        Ok(out)
    }

    /// An access chain of one dynamic index: remembered, and left out.
    pub fn chain(&mut self, result: u32, ids: &[u32], index: u32) -> bool {
        let known = self.numbers.contains_key(&index);
        if known {
            self.pointers.insert(result, Many { ids: ids.to_vec(), index });
        }
        known
    }

    /// Puts `i` into `out` as it must now be: false where it has nothing to do with a dynamic element.
    pub fn take(&mut self, m: &mut Module, i: &Inst, out: &mut Vec<Inst>) -> Result<bool, String> {
        if self.numbers.is_empty() || i.args.len() < 3 {
            return Ok(false);
        }
        if i.op == LOAD {
            let Some(many) = self.pointers.get(&i.args[2]).cloned() else { return Ok(false) };
            let loaded = many.ids.iter().map(|&element| {
                let id = m.fresh();
                out.push(inst(LOAD, &[i.args[0], id, element]));
                id
            });
            let ids = loaded.collect();
            self.values.insert(i.args[1], Many { ids, index: many.index });
            return Ok(true);
        }
        // Image instructions name the image as their third word; a sampled image names its sampler as the fourth.
        let image = matches!(i.op, SAMPLED_IMAGE | IMAGE | 87..=98 | 103..=107);
        let at = if i.op == SAMPLED_IMAGE && i.args.get(3).is_some_and(|a| self.values.contains_key(a)) { 3 } else { 2 };
        let Some(many) = image.then(|| self.values.get(&i.args[at]).cloned()).flatten() else {
            // A write, an atomic or a function's argument names one place: there is no result to select.
            let named: &[u32] = match i.op {
                99 => &i.args[..1],
                IMAGE_TEXEL_POINTER => &i.args[2..3],
                FUNCTION_CALL => &i.args[3..],
                _ => &[],
            };
            if named.iter().any(|a| self.values.contains_key(a) || self.pointers.contains_key(a)) {
                return Err("an array of images written, or handed on, by a value the shader works out: only reads are".into());
            }
            return Ok(false);
        };
        if at == 3 && self.values.contains_key(&i.args[2]) {
            return Err("an image and a sampler both picked from arrays by values the shader works out".into());
        }
        let results: Vec<u32> = many
            .ids
            .iter()
            .map(|&element| {
                let mut one = i.clone();
                one.args[1] = m.fresh();
                one.args[at] = element;
                out.push(one.clone());
                one.args[1]
            })
            .collect();
        if matches!(i.op, SAMPLED_IMAGE | IMAGE) {
            self.values.insert(i.args[1], Many { ids: results, index: many.index });
            return Ok(true);
        }
        let numbers = &self.numbers[&many.index];
        let mut chosen = *results.last().ok_or("an array of no descriptors")?;
        for k in (0..results.len() - 1).rev() {
            let (same, next) = (m.fresh(), if k == 0 { i.args[1] } else { m.fresh() });
            out.push(inst(I_EQUAL, &[self.boolean, same, many.index, numbers[k]]));
            out.push(inst(SELECT, &[i.args[0], next, same, results[k], chosen]));
            chosen = next;
        }
        if results.len() == 1 {
            out.push(inst(COPY_OBJECT, &[i.args[0], i.args[1], chosen]));
        }
        Ok(true)
    }
}
