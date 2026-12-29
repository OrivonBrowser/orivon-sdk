//! A `break` of a loop from inside a switch (what an optimiser makes of a `return` there, and DXC always) is lost:
//! in naga's words and in WGSL's it leaves the switch alone, and the loop goes on. It becomes a flag: the branch
//! goes to the switch's end, and there the loop is left if the flag is up.

use std::collections::{HashMap, HashSet};

use crate::ir::*;

const PHI: u16 = 245;
const LOOP_MERGE: u16 = 246;
const SELECTION_MERGE: u16 = 247;
const LABEL: u16 = 248;
const BRANCH: u16 = 249;
const BRANCH_CONDITIONAL: u16 = 250;
const SWITCH: u16 = 251;
const FUNCTION_END: u16 = 56;
const TYPE_BOOL: u16 = 20;
const CONSTANT_TRUE: u16 = 41;
const CONSTANT_FALSE: u16 = 42;
const LOGICAL_NOT: u16 = 168;
const CLASS_FUNCTION: u32 = 7;

type Blocks = Vec<Vec<Inst>>;

fn label(block: &[Inst]) -> u32 {
    block[0].args[0]
}

fn successors(block: &[Inst]) -> Vec<u32> {
    match block.last() {
        Some(i) if i.op == BRANCH => vec![i.args[0]],
        Some(i) if i.op == BRANCH_CONDITIONAL => vec![i.args[1], i.args[2]],
        // Selector, default, then (literal, label) pairs.
        Some(i) if i.op == SWITCH => std::iter::once(i.args[1]).chain(i.args[2..].chunks_exact(2).map(|c| c[1])).collect(),
        _ => Vec::new(),
    }
}

fn reach(blocks: &Blocks, at: &HashMap<u32, usize>, from: Vec<u32>, stop: &[u32]) -> HashSet<u32> {
    let mut seen = HashSet::new();
    let mut next = from;
    while let Some(l) = next.pop() {
        if stop.contains(&l) || !seen.insert(l) {
            continue;
        }
        if let Some(&k) = at.get(&l) {
            next.extend(successors(&blocks[k]));
        }
    }
    seen
}

/// The innermost switch with a branch out of the loop around it: (its block, its merge, the loop's merge, the
/// blocks inside it).
fn found(blocks: &Blocks) -> Option<(usize, u32, u32, HashSet<u32>)> {
    let at: HashMap<u32, usize> = blocks.iter().enumerate().map(|(k, b)| (label(b), k)).collect();
    let loops: Vec<(u32, u32, HashSet<u32>)> = blocks
        .iter()
        .filter_map(|b| b.iter().find(|i| i.op == LOOP_MERGE).map(|i| (i.args[0], i.args[1], reach(blocks, &at, vec![label(b)], &[i.args[0]]))))
        .collect();
    let mut best: Option<(usize, u32, u32, HashSet<u32>)> = None;
    for (k, b) in blocks.iter().enumerate() {
        if b.last().is_none_or(|i| i.op != SWITCH) {
            continue;
        }
        let Some(merge) = b.iter().find(|i| i.op == SELECTION_MERGE).map(|i| i.args[0]) else { continue };
        let Some((left, again, _)) = loops.iter().filter(|l| l.2.contains(&label(b))).min_by_key(|l| l.2.len()) else { continue };
        let inside = reach(blocks, &at, successors(b), &[merge, *left, *again]);
        let out = blocks.iter().any(|x| inside.contains(&label(x)) && successors(x).contains(left));
        if out && best.as_ref().is_none_or(|b| inside.len() < b.3.len()) {
            best = Some((k, merge, *left, inside));
        }
    }
    best
}

/// Each OpPhi as a variable, stored at the end of each block it came from: the edges are about to move.
fn unphi(m: &mut Module, blocks: &mut Blocks) {
    let mut variables = Vec::new();
    let mut stores: HashMap<u32, Vec<Inst>> = HashMap::new();
    for block in blocks.iter_mut() {
        for i in block.iter_mut().filter(|i| i.op == PHI) {
            let (kind, id) = (i.args[0], i.args[1]);
            let pointer = m.declare(TYPE_POINTER, &[CLASS_FUNCTION, kind], 0);
            let held = m.fresh();
            variables.push(inst(VARIABLE, &[pointer, held, CLASS_FUNCTION]));
            for pair in i.args[2..].chunks_exact(2) {
                stores.entry(pair[1]).or_default().push(inst(STORE, &[held, pair[0]]));
            }
            *i = inst(LOAD, &[kind, id, held]);
        }
    }
    for block in blocks.iter_mut() {
        if let Some(mine) = stores.remove(&label(block)) {
            let end = before_end(block);
            block.splice(end..end, mine);
        }
    }
    blocks[0].splice(1..1, variables);
}

/// Where a block's merge instruction and terminator begin.
fn before_end(block: &[Inst]) -> usize {
    let last = block.len() - 1;
    if last > 0 && matches!(block[last - 1].op, LOOP_MERGE | SELECTION_MERGE) {
        last - 1
    } else {
        last
    }
}

fn turn(m: &mut Module, blocks: &mut Blocks) {
    let mut phis = true;
    // One switch at a time, the innermost first: the branch it gets may leave the switch around it too.
    for _ in 0..64 {
        let Some((header, merge, left, inside)) = found(blocks) else { return };
        if phis {
            unphi(m, blocks);
            phis = false;
        }
        let boolean = m.declare(TYPE_BOOL, &[], 0);
        let pointer = m.declare(TYPE_POINTER, &[CLASS_FUNCTION, boolean], 0);
        let (up, down) = (m.declare(CONSTANT_TRUE, &[boolean], 1), m.declare(CONSTANT_FALSE, &[boolean], 1));
        let flag = m.fresh();
        for block in blocks.iter_mut() {
            if !inside.contains(&label(block)) || !successors(block).contains(&left) {
                continue;
            }
            let end = before_end(block);
            let mut add = Vec::new();
            if let Some(last) = block.last_mut() {
                if last.op == BRANCH {
                    last.args[0] = merge;
                    add.push(inst(STORE, &[flag, up]));
                } else if last.op == BRANCH_CONDITIONAL {
                    let condition = last.args[0];
                    if last.args[1] == left {
                        last.args[1] = merge;
                        add.push(inst(STORE, &[flag, condition]));
                    } else {
                        last.args[2] = merge;
                        let not = m.fresh();
                        add.push(inst(LOGICAL_NOT, &[boolean, not, condition]));
                        add.push(inst(STORE, &[flag, not]));
                    }
                }
            }
            block.splice(end..end, add);
        }
        let end = before_end(&blocks[header]);
        blocks[header].insert(end, inst(STORE, &[flag, down]));
        blocks[0].insert(1, inst(VARIABLE, &[pointer, flag, CLASS_FUNCTION]));
        // The merge block: leave the loop if the flag is up, else what it held.
        let Some(k) = blocks.iter().position(|b| label(b) == merge) else { return };
        let (rest, leave, value) = (m.fresh(), m.fresh(), m.fresh());
        let held = blocks[k].split_off(1);
        blocks[k].extend([inst(LOAD, &[boolean, value, flag]), inst(SELECTION_MERGE, &[rest, 0]), inst(BRANCH_CONDITIONAL, &[value, leave, rest])]);
        let mut after = vec![inst(LABEL, &[rest])];
        after.extend(held);
        blocks.insert(k + 1, vec![inst(LABEL, &[leave]), inst(BRANCH, &[left])]);
        blocks.insert(k + 2, after);
    }
}

pub fn apply(m: &mut Module) {
    if !m.code.iter().any(|i| i.op == SWITCH) || !m.code.iter().any(|i| i.op == LOOP_MERGE) {
        return;
    }
    let body = m.code.split_off(m.functions_at());
    let mut out = Vec::with_capacity(body.len());
    let (mut head, mut blocks): (Vec<Inst>, Blocks) = (Vec::new(), Vec::new());
    for i in body {
        match i.op {
            LABEL => blocks.push(vec![i]),
            FUNCTION_END => {
                out.append(&mut head);
                turn(m, &mut blocks);
                out.extend(blocks.drain(..).flatten());
                out.push(i);
            }
            _ => match blocks.last_mut() {
                Some(block) => block.push(i),
                None => head.push(i),
            },
        }
    }
    out.append(&mut head);
    m.code.extend(out);
}
