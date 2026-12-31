//! A switch as naga can read it: its default case stands last there, whatever runs into it or on from it.

use std::collections::HashMap;

use crate::emit::*;
use crate::ir::*;

const LABEL: u16 = 248;
const BRANCH: u16 = 249;
const BRANCH_CONDITIONAL: u16 = 250;
const SWITCH: u16 = 251;
const SELECTION_MERGE: u16 = 247;
const LOGICAL_OR: u16 = 166;
const I_EQUAL: u16 = 170;

/// naga puts a switch's default case last. A label that shares the default's body is left out, or naga gives the
/// body to the default alone and another to the label. A default that runs on into a case, or a case that runs on
/// into the default with another case after it, would silently run another's body: such a default becomes a case in
/// its place among the others, entered by a number that stands for all that have no case.
pub fn apply(m: &mut Module, types: &HashMap<u32, u32>) -> Result<(), String> {
    for i in &mut m.code {
        if i.op == SWITCH && i.args.len() >= 4 {
            let default = i.args[1];
            let kept: Vec<u32> = i.args[2..].chunks_exact(2).filter(|c| c[1] != default).flatten().copied().collect();
            i.args.truncate(2);
            i.args.extend(kept);
        }
    }
    let mut at = 0;
    while at < m.code.len() {
        if let Some((place, merge)) = default_among(&m.code, at) {
            at = default_placed(m, types, at, place, merge)?;
        }
        at += 1;
    }
    Ok(())
}

/// Where among the targets of the switch at `at` its default has to stand, where not last, and the switch's end.
fn default_among(code: &[Inst], at: usize) -> Option<(usize, u32)> {
    let i = &code[at];
    if i.op != SWITCH || i.args.len() < 4 {
        return None;
    }
    let default = i.args[1];
    let targets: Vec<u32> = i.args[2..].chunks_exact(2).map(|c| c[1]).collect();
    let merge = code[..at].iter().rev().find(|x| x.op == SELECTION_MERGE).map(|x| x.args[0])?;
    if merge == default {
        return None;
    }
    let start = code.iter().position(|x| x.op == LABEL && x.args[0] == default)?;
    let goes = |x: &Inst| match x.op {
        BRANCH => vec![x.args[0]],
        BRANCH_CONDITIONAL => x.args[1..3].to_vec(),
        _ => Vec::new(),
    };
    // The default's blocks stand together, up to the next case or the switch's end.
    let next = code[start + 1..]
        .iter()
        .take_while(|x| !(x.op == LABEL && (targets.contains(&x.args[0]) || merge == x.args[0])))
        .flat_map(goes)
        .find_map(|l| targets.iter().position(|t| *t == l));
    if let Some(place) = next {
        return Some((place, merge));
    }
    // A case that runs on into the default runs on into what naga puts before it: the last of the targets.
    let mut owner = None;
    for x in code[at + 1..].iter().take_while(|x| !(x.op == LABEL && merge == x.args[0])) {
        if x.op == LABEL && (targets.contains(&x.args[0]) || x.args[0] == default) {
            owner = targets.iter().rposition(|t| *t == x.args[0]);
        } else if owner.is_some_and(|o| o + 1 < targets.len()) && goes(x).contains(&default) {
            return owner.map(|o| (o + 1, merge));
        }
    }
    None
}

/// The switch at `at` with its default as the case at `place`. Answers where the switch then is.
fn default_placed(m: &mut Module, types: &HashMap<u32, u32>, at: usize, place: usize, merge: u32) -> Result<usize, String> {
    let (selector, default) = (m.code[at].args[0], m.code[at].args[1]);
    let ty = *types.get(&selector).ok_or("a switch on a value of no known type")?;
    let values: Vec<u32> = m.code[at].args[2..].chunks_exact(2).map(|c| c[0]).collect();
    let other = (0..).find(|n| !values.contains(n)).unwrap_or(0);
    let before = m.code.len();
    let boolean = m.declare(TYPE_BOOL, &[], 0);
    let numbers: Vec<u32> = values.iter().map(|v| m.declare(CONSTANT, &[ty, *v], 1)).collect();
    let stands = m.declare(CONSTANT, &[ty, other], 1);
    let at = at + m.code.len() - before;
    let mut found = 0;
    let mut out = Vec::new();
    for n in numbers {
        let same = m.fresh();
        out.push(inst(I_EQUAL, &[boolean, same, selector, n]));
        found = if found == 0 {
            same
        } else {
            let either = m.fresh();
            out.push(inst(LOGICAL_OR, &[boolean, either, found, same]));
            either
        };
    }
    let entered = m.fresh();
    out.push(inst(SELECT, &[ty, entered, found, selector, stands]));
    let nowhere = m.fresh();
    let switch = &mut m.code[at];
    switch.args[0] = entered;
    switch.args[1] = nowhere;
    switch.args.splice(2 + place * 2..2 + place * 2, [other, default]);
    m.code.splice(at + 1..at + 1, [inst(LABEL, &[nowhere]), inst(BRANCH, &[merge])]);
    let head = m.code[..at].iter().rposition(|x| x.op == SELECTION_MERGE).unwrap_or(at);
    let added = out.len();
    m.code.splice(head..head, out);
    Ok(at + added)
}
