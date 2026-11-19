// A name resolver for Orivon as a WebAssembly component: it answers NAMES_0_3 `resolve` for the names under one top-level domain
// from a fixed table. The world is `integration` of wit/orivon-integration.wit; the browser calls `provider.call` for each question.
wit_bindgen::generate!({ path: "wit", world: "integration" });

use exports::orivon::integration::provider::Guest;
use orivon::integration::types::{CallContext, Failure, Node, Value};

const CODE: &str = "NAMES_0_3";
const NAMESPACE: &str = "{{namespace}}";
const OPERATOR: &str = "{{name}}";

/// The names this resolver knows: the label before the namespace, then the records it points to as (type, value).
const TABLE: &[(&str, &[(&str, &str)])] = &[
    ("shop", &[("ipv4", "93.184.216.34")]),
    ("docs", &[("ipv4", "93.184.216.34"), ("ipv6", "2606:2800:220:1::248")]),
];

struct Names;

fn text_at(args: &[Value], index: usize) -> Result<String, Failure> {
    let value = args.get(index).ok_or(Failure::Invalid)?;
    match value.nodes.get(value.root as usize) {
        Some(Node::Text(text)) => Ok(text.clone()),
        _ => Err(Failure::Invalid),
    }
}

/// A value is a table of nodes, and every node but the root is listed once, by a container at a lower index.
/// `reserve` takes a place for a container before its members, which is what keeps that order.
struct Table {
    nodes: Vec<Node>,
}

impl Table {
    fn reserve(&mut self) -> u32 {
        self.push(Node::Nothing)
    }

    fn push(&mut self, node: Node) -> u32 {
        self.nodes.push(node);
        (self.nodes.len() - 1) as u32
    }

    fn text(&mut self, text: &str) -> u32 {
        self.push(Node::Text(text.to_string()))
    }
}

/// `{ ownerDefault: null, records: [{ type, value }, ...], provenance: { by, proven: false } }`, the answer of NAMES_0_3.
fn answer(records: &[(&str, &str)]) -> Value {
    let mut table = Table { nodes: Vec::new() };
    let root = table.reserve();
    let owner_default = table.push(Node::Nothing);
    let list = table.reserve();
    let mut members = Vec::new();
    for (kind, value) in records {
        let record = table.reserve();
        let kind = table.text(kind);
        let value = table.text(value);
        table.nodes[record as usize] = Node::ObjectOf(vec![("type".to_string(), kind), ("value".to_string(), value)]);
        members.push(record);
    }
    table.nodes[list as usize] = Node::ArrayOf(members);
    let provenance = table.reserve();
    let by = table.text(OPERATOR);
    let proven = table.push(Node::Boolean(false));
    table.nodes[provenance as usize] = Node::ObjectOf(vec![("by".to_string(), by), ("proven".to_string(), proven)]);
    table.nodes[root as usize] = Node::ObjectOf(vec![
        ("ownerDefault".to_string(), owner_default),
        ("records".to_string(), list),
        ("provenance".to_string(), provenance),
    ]);
    Value { nodes: table.nodes, root }
}

fn resolve(name: &str) -> Result<Value, Failure> {
    let label = name.strip_suffix(NAMESPACE).ok_or(Failure::Invalid)?;
    if label.is_empty() || label.len() > 63 || !label.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') {
        return Err(Failure::Invalid);
    }
    let records: &[(&str, &str)] = match TABLE.iter().find(|entry| entry.0 == label) {
        Some(entry) => entry.1,
        None => &[],
    };
    Ok(answer(records))
}

impl Guest for Names {
    fn call(code: String, function: String, args: Vec<Value>, _context: CallContext) -> Result<Value, Failure> {
        if code != CODE || function != "resolve" {
            return Err(Failure::Invalid);
        }
        resolve(&text_at(&args, 0)?)
    }
}

export!(Names);
