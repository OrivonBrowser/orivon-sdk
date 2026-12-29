//! A block's members stand where SPIR-V says. naga writes WGSL structs without offsets, so where WGSL's own
//! layout would put a member earlier, unused words are written before it.

use std::fmt::Write;

use naga::proc::Layouter;
use naga::{Module, TypeInner};

pub fn pad(module: &Module, wgsl: &str) -> Result<String, String> {
    let mut layouter = Layouter::default();
    layouter.update(module.to_ctx()).map_err(|e| format!("layout: {e}"))?;
    // For each struct in the order written: the words to put before each of its members.
    let mut structs = Vec::new();
    for (_, ty) in module.types.iter() {
        let TypeInner::Struct { ref members, .. } = ty.inner else { continue };
        let mut end = 0;
        let mut before = Vec::new();
        for member in members {
            let layout = layouter[member.ty];
            let natural = layout.alignment.round_up(end);
            let gap = if member.binding.is_none() && member.offset > natural { (member.offset - end) / 4 } else { 0 };
            before.push(gap);
            end = if member.binding.is_none() { member.offset.max(natural) } else { natural } + layout.size;
        }
        structs.push(before);
    }
    if structs.iter().all(|s| s.iter().all(|gap| *gap == 0)) {
        return Ok(wgsl.to_owned());
    }
    let mut out = String::with_capacity(wgsl.len() + 256);
    let mut next = structs.iter();
    let mut inside: Option<(std::slice::Iter<u32>, u32)> = None;
    for line in wgsl.lines() {
        match &mut inside {
            None if line.starts_with("struct ") => inside = next.next().map(|s| (s.iter(), 0)),
            Some(_) if line.starts_with('}') => inside = None,
            Some((gaps, made)) => {
                for _ in 0..gaps.next().copied().unwrap_or(0).min(4096) {
                    let _ = writeln!(out, "    orivon_pad_{made}: u32,");
                    *made += 1;
                }
            }
            None => {}
        }
        out.push_str(line);
        out.push('\n');
    }
    Ok(out)
}
