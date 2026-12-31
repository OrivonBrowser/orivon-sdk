//! WGSL has one variable a location, of the attachment's own signedness. Vulkan lets several share one, each with
//! components of its own (layout(component)), and lets a shader write signed numbers to an unsigned attachment and the
//! reverse: such variables become private, and one of the location's own is copied from and to as the entry point
//! begins and returns. WebGPU also wants a fragment shader to write all the components of an attachment, which Vulkan
//! leaves undefined where the shader has fewer: the others are 0, and 1 for alpha.

use std::collections::{BTreeMap, HashMap};

use crate::emit::{BITCAST, COMPOSITE_EXTRACT};
use crate::ends::{around, CLASS_OUTPUT};
use crate::ir::*;

const DEC_LOCATION: u32 = 30;
const DEC_COMPONENT: u32 = 31;
const DEC_INDEX: u32 = 32;
const CLASS_PRIVATE: u32 = 6;
const CONSTANT_NULL: u16 = 46;

/// Location -> whether the attachment there holds signed integers. Absent where it holds floats or is not there.
pub type Signs = HashMap<u32, bool>;

/// A variable of the shader: its type, its first component and how many it has, its component type.
#[derive(Clone)]
struct Piece {
    id: u32,
    ty: u32,
    first: u32,
    n: u32,
    scalar: u32,
}

/// The variable of a location, and the type of its value.
struct Whole {
    id: u32,
    ty: u32,
    scalar: u32,
    n: u32,
    output: bool,
    pieces: Vec<Piece>,
}

fn pieces(m: &Module) -> BTreeMap<(u32, u32, u32, bool), Vec<Piece>> {
    let mut found: BTreeMap<(u32, u32, u32, bool), Vec<Piece>> = BTreeMap::new();
    // One module may hold several entry points, and variables of two of them do not share a location.
    let owner = |id: u32| m.all(ENTRY_POINT, 3).find(|e| e.args[2..].contains(&id)).map_or(0, |e| e.args[1]);
    for v in m.all(VARIABLE, 3).filter(|v| matches!(v.args[2], CLASS_INPUT | CLASS_OUTPUT)) {
        let id = v.args[1];
        let Some(location) = m.decoration(id, DEC_LOCATION) else { continue };
        let Some(ty) = m.all(TYPE_POINTER, 3).find(|p| p.args[0] == v.args[0]).map(|p| p.args[2]) else { continue };
        let (scalar, n) = m.all(TYPE_VECTOR, 3).find(|t| t.args[0] == ty).map_or((ty, 1), |t| (t.args[1], t.args[2]));
        if !m.code.iter().any(|t| matches!(t.op, TYPE_INT | TYPE_FLOAT) && t.args[0] == scalar) {
            continue;
        }
        let key = (owner(id), location, m.decoration(id, DEC_INDEX).unwrap_or(0), v.args[2] == CLASS_OUTPUT);
        found.entry(key).or_default().push(Piece { id, ty, first: m.decoration(id, DEC_COMPONENT).unwrap_or(0), n, scalar });
    }
    found
}

pub fn apply(m: &mut Module, signs: &Signs) {
    let fragment = |m: &Module, entry: u32| m.all(ENTRY_POINT, 3).any(|e| e.args[1] == entry && e.args[0] == 4);
    let mut wholes = Vec::new();
    for ((entry, location, index, output), pieces) in pieces(m) {
        let integer = m.all(TYPE_INT, 3).find(|t| t.args[0] == pieces[0].scalar).map(|t| t.args[2] == 1);
        let want = signs.get(&location).copied().filter(|&s| output && integer.is_some_and(|is| is != s) && fragment(m, entry));
        let written = output && fragment(m, entry);
        let shares = pieces.len() > 1 || pieces[0].first > 0 || (written && pieces[0].n < 4);
        if !shares && want.is_none() || pieces.iter().any(|p| p.scalar != pieces[0].scalar || p.first + p.n > 4) {
            continue;
        }
        let scalar = want.map_or(pieces[0].scalar, |signed| m.declare(TYPE_INT, &[32, u32::from(signed)], 0));
        let n = if written { 4 } else { pieces.iter().map(|p| p.first + p.n).max().unwrap_or(1) };
        let ty = if n == 1 { scalar } else { m.declare(TYPE_VECTOR, &[scalar, n], 0) };
        let pointer = m.declare(TYPE_POINTER, &[if output { CLASS_OUTPUT } else { CLASS_INPUT }, ty], 0);
        let id = m.fresh();
        let mut marks: Vec<Inst> = Vec::new();
        for d in m.all(DECORATE, 2).filter(|d| pieces.iter().any(|p| p.id == d.args[0]) && !matches!(d.args[1], DEC_LOCATION | DEC_COMPONENT | DEC_INDEX)) {
            let mut args = d.args.clone();
            args[0] = id;
            if !marks.iter().any(|k| k.args == args) {
                marks.push(Inst { op: DECORATE, args });
            }
        }
        marks.push(inst(DECORATE, &[id, DEC_LOCATION, location]));
        if index > 0 {
            marks.push(inst(DECORATE, &[id, DEC_INDEX, index]));
        }
        for (k, p) in pieces.iter().enumerate() {
            m.code.retain(|d| !(d.op == DECORATE && d.args.first() == Some(&p.id)));
            let private = m.declare(TYPE_POINTER, &[CLASS_PRIVATE, p.ty], 0);
            let own = m.code.iter().position(|v| v.op == VARIABLE && v.args.get(1) == Some(&p.id));
            // The pointer type may have been declared after the variable: it goes to the end of the globals.
            if let Some(at) = own {
                m.code.remove(at);
                let end = m.functions_at();
                m.code.insert(end, inst(VARIABLE, &[private, p.id, CLASS_PRIVATE]));
            }
            // Listed once, however many it stands for.
            m.interface(p.id, if k == 0 { std::slice::from_ref(&id) } else { &[] }, false);
        }
        let end = m.functions_at();
        m.code.insert(end, inst(VARIABLE, &[pointer, id, if output { CLASS_OUTPUT } else { CLASS_INPUT }]));
        let at = m.code.iter().position(|i| i.op == DECORATE).or_else(|| m.code.iter().position(|i| matches!(i.op, 19..=39))).unwrap_or(0);
        m.code.splice(at..at, marks);
        wholes.push((entry, Whole { id, ty, scalar, n, output, pieces }));
    }
    if wholes.is_empty() {
        return;
    }
    let mut unwritten: HashMap<u32, [u32; 2]> = HashMap::new();
    for (_, w) in &wholes {
        let float = m.all(TYPE_FLOAT, 1).any(|t| t.args[0] == w.scalar);
        let one = m.declare(CONSTANT, &[w.scalar, if float { 1.0f32.to_bits() } else { 1 }], 1);
        unwritten.insert(w.scalar, [m.declare(CONSTANT_NULL, &[w.scalar], 1), one]);
    }
    let of = |entry: u32, output: bool| wholes.iter().filter(move |(e, w)| *e == entry && w.output == output).map(|(_, w)| w);
    around(
        m,
        |m, entry, out| of(entry, false).for_each(|w| read(m, w, out)),
        |m, entry, out| of(entry, true).for_each(|w| write(m, w, unwritten[&w.scalar], out)),
    );
}

/// The location's value, taken apart into the variables that share it.
fn read(m: &mut Module, w: &Whole, out: &mut Vec<Inst>) {
    let value = m.fresh();
    out.push(inst(LOAD, &[w.ty, value, w.id]));
    for p in &w.pieces {
        let part = m.fresh();
        if p.n == 1 {
            out.push(inst(COMPOSITE_EXTRACT, &[p.ty, part, value, p.first]));
        } else {
            let mut args = vec![p.ty, part, value, value];
            args.extend(p.first..p.first + p.n);
            out.push(Inst { op: VECTOR_SHUFFLE, args });
        }
        out.push(inst(STORE, &[p.id, part]));
    }
}

/// The variables that share a location, put together and stored to it.
fn write(m: &mut Module, w: &Whole, [nothing, one]: [u32; 2], out: &mut Vec<Inst>) {
    let mut parts = vec![nothing; w.n as usize];
    if let Some(alpha) = parts.get_mut(3) {
        *alpha = one;
    }
    for p in &w.pieces {
        let value = m.fresh();
        out.push(inst(LOAD, &[p.ty, value, p.id]));
        for k in 0..p.n {
            let mut one = value;
            if p.n > 1 {
                one = m.fresh();
                out.push(inst(COMPOSITE_EXTRACT, &[p.scalar, one, value, k]));
            }
            if p.scalar != w.scalar {
                let cast = m.fresh();
                out.push(inst(BITCAST, &[w.scalar, cast, one]));
                one = cast;
            }
            parts[(p.first + k) as usize] = one;
        }
    }
    let whole = if w.n == 1 {
        parts[0]
    } else {
        let id = m.fresh();
        let mut args = vec![w.ty, id];
        args.extend(&parts);
        out.push(Inst { op: COMPOSITE_CONSTRUCT, args });
        id
    };
    out.push(inst(STORE, &[w.id, whole]));
}
