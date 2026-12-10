# {{name}}

A name resolver for Orivon that runs as a WebAssembly component written in Rust: it answers `NAMES_0_3` for the names under `{{namespace}}`
from a table you edit. The package is `{{package}}`. The browser runs the module sealed in a host of its own: it has no page and no
sockets, and it asks for nothing but the codes the manifest lists.

A component is hand work: a page needs no build and a component needs a Rust toolchain and jco. Take this template when the logic must run
as compiled code (a heavy parser, a proof check, a library you already have in Rust); take `name-resolution` for a table.

## What to edit

| File | What it holds |
|---|---|
| `src/lib.rs` | the table, and the call: `provider.call(code, function, args, context)` answers `resolve` |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `namespaces`, `module`, `hash`, `export`, and `onTheFly` only if you add it ([what it would do](#what-it-answers)) |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `wit/orivon-integration.wit` | the world the component implements, a copy of the one in `@orivon/contracts`: do not edit it |
| `build.sh`, `transpile.mjs` | the build; every path comes from the environment |

Leave `assets[]`, `site/.well-known/orivon-ddoc.json` and the entry's `hash` alone: `orivon-sdk hash` writes them. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does.

## Build it

The versions this template was built and checked with: Rust 1.98.1 with the `wasm32-wasip2` target, `wit-bindgen` 0.57.1 (pinned in
`Cargo.toml`) and `@bytecodealliance/jco-transpile` 0.15.0. Newer ones may work; if the browser refuses the glue, go back to these.

```
rustup target add wasm32-wasip2
mkdir ~/orivon-jco && (cd ~/orivon-jco && npm init -y && npm install @bytecodealliance/jco-transpile@0.15.0)
ORIVON_JCO_DIR=~/orivon-jco OUT_DIR=site/logic sh build.sh
```

`build.sh` reads `ORIVON_JCO_DIR` and `OUT_DIR` from the environment, and `RUSTUP_HOME`, `CARGO_HOME` and `CARGO_TARGET_DIR` when your
toolchain or its output live elsewhere. It writes `site/logic/names.wasm` and the jco output beside it in `site/logic/names.p2/`, and
prints the module's SHA-256. Then:

1. `orivon-sdk hash`, which writes the module's SHA-256 into `hash` of the entry in `site/.well-known/orivon.json`, lists the new files in `assets[]` and writes the bundle hash.
2. `orivon-sdk check`, which reads `module`, `hash` and `export` as the browser does and holds the module to its hash.

Commit `Cargo.lock` after the first build, so the next build is the same one: with that lock file and the versions above, the module does
not depend on the folder it is built in. Until the module is built, `orivon-sdk check` ends with one
problem that names `logic/names.wasm`: that is expected, and it is the only one.

## The shape of a component

The component exports `orivon:integration/provider`, whose one function `call(code, function, args, context)` returns a value or a failure,
and it imports `orivon:integration/uses` (to ask for a code on its own grants) and `orivon:integration/progress`. A failure of any kind
reaches the asker as `unavailable`. WIT has no recursive types, so a value is a table of nodes (`nothing`, `boolean`, `integer`,
`number`, `text`, `bytes`, `array-of` and `object-of`) and a root index: a container lists its members by index, and every node but the
root is listed exactly once, by a container at a lower index. A table that breaks that is refused `invalid` before it is read. `src/lib.rs`
builds the answer of `resolve` that way, and `Table::reserve` is what keeps the order.

Where the files sit matters: the module is a `.wasm` file of the bundle, and jco's output is beside it, in a folder of the module's name
and `.p2` (`logic/names.wasm` and `logic/names.p2/names.js`, with the core modules). The install refuses a component whose module is not the
file its declaration names, whose glue is not jco's output, that lowers an import the host answers asynchronously as a synchronous one,
that names a core module the site does not publish, or that names sockets or `http`.

`transpile.mjs` names the imports and the export that suspend, which the browser answers later (the JSPI lists in it). They must match the
browser's own lists in its `jco-output.ts`: a component built with a shorter list receives a promise where it expects a value. A component
that also exports `orivon:integration/background#run` adds that selector to the export list.

A name resolver is a logic type: it has no network and no way out but the codes in `uses`. A component of a type that reaches the network
(a network node) is given sockets by the browser, never its own.

## What it answers

The table answers `ipv4` records, which only a `NAMES_0_3` resolver may give. The record types and value forms the browser keeps are in the
README of the `name-resolution` template (`orivon-sdk init <dir> --template name-resolution`) and in `docs/name-resolvers.md` of the SDK. Names
under `{{namespace}}` open over https only: `http://shop{{namespace}}/` is refused with "This name opens only over https".

The manifest ships without `onTheFly`. With `"onTheFly": true` the browser runs the resolver for its own site alone, for a page of that site
that calls `orivon.use` for `NAMES_0_3`. It does not serve the browser's own lookups, so an `onTheFly` resolver never opens a
`{{namespace}}` address in a tab; the names open once the resolver is installed.

## Testing

`orivon-sdk test` cannot run a component in Node, and says that only the browser runs it. Loaded there (as below), the install runs the
official vectors of `NAMES_0_3` in a host of its own, before the person is asked. `test/component.test.ts` holds what can
be held here: that the manifest, `src/lib.rs` and the build output agree. It runs with vitest alone: `npm install --save-dev vitest`, then
`npx vitest run`; the check of the built module is skipped until there is one. The project's `package.json` holds `"type": "module"`: keep it.

## Load it in Orivon

Build first, so `site/logic/` holds the module and its output. If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets
cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints. After an edit to the Rust, rebuild,
run `orivon-sdk hash` and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Commit the built module and its output with the release, or say how to rebuild them: the draft's `reproduce` line checks the tag
out, and a component nobody can rebuild is hard to trust. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and
`orivon-sdk listing`, and in the Store's publish page pick the `site/` folder and paste the draft's fields.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template component-rust` asks `package`, `name` and `namespace`. Each is also a flag (`--namespace .shop`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). `wit-bindgen`, which `Cargo.toml` pulls in, is licensed Apache-2.0 WITH
LLVM-exception or MIT, and jco has its own: read them before you ship a build. Your own additions are yours: change the licence, and
`listing.license`, to the one you choose.
