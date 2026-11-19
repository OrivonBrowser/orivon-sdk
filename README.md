# Orivon SDK

**Tools, types and templates for writing an Orivon integration.**

An Orivon integration is one entry of `integrations[]` in a site's `/.well-known/orivon.json`: a
hidden page, a WebAssembly component or plain data that the browser runs on behalf of every other
page, to resolve names, serve a protocol, carry a tunnel, score a site or list others. The SDK aims
to take a developer from an empty folder to a draft Store listing in about fifteen minutes,
with the types, the official codes, a test host and the bundle tools all derived from Orivon's own
sources and never written twice.

## In this repository today

**The skeleton, the sync tool, `@orivon/contracts`, `@orivon/standards`, `@orivon/integration`, the eight commands and eight templates.**
Workspaces, tooling, licences, guards and CI, plus `npm run sync`, which copies the files Orivon owns from one of its commits
and records each with a hash in [`SOURCE.json`](SOURCE.json); [`scripts/sync/manifest.ts`](scripts/sync/manifest.ts)
lists what is copied and from where. It copies the capability API and the integration types, shipped as
`@orivon/contracts`, and the official Standard modules with their conformance runner and validator,
shipped as `@orivon/standards`. After copying, the sync writes two files from them in
`packages/standards/generated/`: a TypeScript type for every official code, and a compatibility table
that says which integration types, hostings and codes each synced Orivon runs. `@orivon/integration` is
what an integration page imports, a one-file runtime that is sugar over `window.orivonIntegration`, and what
its tests import, a Node test host that loads a site folder and runs the official vectors of a code. The
`@orivon/sdk` package holds the command line: `orivon-sdk init`, `check`, `doctor`, `hash`, `pack`, `listing`, `test` and
`dev`. `hash` and `pack` compute with the browser's own bundle hash, copied from Orivon, and with the importer Kubo's CIDs
are checked against; `listing` asks the Store's own reader, copied from the Store site, whether it would show the draft.
`npm run smoke` takes each of the eight templates through the whole path (see Templates below).

Synced from Orivon at 389060ba5 (no release)

## The path this repository supports today

```bash
npm i -g @orivon/sdk                 # until a release: clone, npm ci, npm link --workspace @orivon/sdk
orivon-sdk doctor                    # Node, Orivon found, its version against the SDK's
orivon-sdk init my-names --template name-resolution --package com.acme.names --namespace .acme
cd my-names && $EDITOR site/resolver.js
orivon-sdk check                     # manifest, entries, icon, limits, compatibility warnings
orivon-sdk test                      # the official vectors of each declared code, in Node
orivon-sdk dev                       # watch and re-hash; says how to load the folder into Orivon
orivon-sdk hash                      # writes assets[] and the ddoc; prints the bundle hash
orivon-sdk pack                      # a CAR, its CID and the package hash, in out/pack.json
orivon-sdk listing                   # out/listing.draft.json, read back by the Store's own reader
```

Then, in Orivon's Store, the publish page takes the `site/` folder and the draft's fields. Not here yet: a published package
(`npm i -g` is the plan, not a command you can run) and the developer docs.

## Templates

`orivon-sdk init <folder> --template <name>` writes one of these. Each is a working project with its own test, README and licence.

| Template | What you get |
|---|---|
| `name-resolution` | a resolver for one top-level domain, answering `NAMES_0_3` from a table |
| `protocol` | a `[scheme]://` served from a table of pages (`PROTOCOL_0_1`), with the ways to fetch from further away |
| `tunnel` | a tunnel for `tcp` that relays through the sockets the browser grants it |
| `network-node` | an Ethereum node answering the read group of `ETH_NET_0_1` from a fixed table, ready to point at a real server |
| `web3-score` | a Web3 Score provider as data: `provider.json` and two sample verdicts, no code |
| `catalogue` | a feed of integrations as data: `catalogue.json` with two entries, no code |
| `search` | a search engine for the address bar as data: an address with `%s`, and an optional suggest address |
| `component-rust` | a `NAMES_0_3` resolver written in Rust as a WebAssembly component, with the build script and the jco step |

The first seven are plain JavaScript or JSON with no build. `component-rust` needs a Rust toolchain and jco, which its README
names with their versions; `npm run smoke` skips its build and checks that `check` reports only the module the build would write.

| Command | What it does |
|---|---|
| `init` | writes a project from a template and declares its bundle |
| `check` | reads the manifest the way the browser does and says what it refuses |
| `doctor` | checks this computer and the project folder |
| `hash` | writes `assets[]` and the ddoc, prints the bundle hash |
| `pack` | the site folder as a CAR, its CID and its package hash; `--kubo` cross-checks the CID |
| `listing` | the Store listing draft, judged by the Store's own reader |
| `test` | the official vectors of each declared code, through the browser's own host |
| `dev` | keeps the bundle hash fresh and says how to load the folder in Orivon |

What each one checks, writes and prints is in [`packages/sdk/commands.md`](packages/sdk/commands.md); the options are in
[`packages/sdk/README.md`](packages/sdk/README.md).

## Layout

`today` marks what this repository holds now; the rest is the SDK as planned.

```
orivon-sdk/
  packages/contracts/     @orivon/contracts    MIT  today: the capability API and integration types, synced from Orivon
  packages/standards/     @orivon/standards    MIT  today: official codes, conformance runner, validator, generated types and compatibility table
  packages/integration/   @orivon/integration  MIT  today: the page runtime (one JavaScript file) and the Node test host
  packages/sdk/           @orivon/sdk          BSL  today: the orivon-sdk command line, with init, check, doctor, hash, pack, listing, test and dev
  templates/              one starter per integration type (MIT); today: name-resolution, protocol, tunnel, network-node, web3-score, catalogue, search, component-rust
  docs/                   developer documentation
  skills/                 a Claude Code skill for writing an integration
  scripts/                today: the sync tool and the guards, each with its tests
  .github/workflows/      today: ci.yml
```

## Licence

This repository is under the [Business Source License 1.1](LICENSE): every use is allowed except a
commercial product or service that competes, and each version becomes AGPL-3.0-only on the first
anniversary of its first public release.

The code a developer takes into their own project is MIT, so a published integration carries no
condition from this repository: `@orivon/contracts`, `@orivon/standards`, `@orivon/integration` and
the templates are under the [MIT licence](LICENSE-MIT), and each `package.json` says which applies.
The command line `@orivon/sdk`, the sync tooling, the docs and the rest of the repository are
BSL 1.1.

## Verify

```bash
npm install
npm run typecheck && npm test && npm run check && npm run smoke
```

`npm run check` runs every guard in turn and stops at the first failure: `check:size`,
`check:comments`, `check:no-secrets`, `check:public-words`, `check:version`, `check:licence-files`,
`check:synced`, `check:pure` and `check:ambient`. Node 22.18 or newer is the requirement; there is no build step for
this repository's own tooling, as [`CLAUDE.md`](CLAUDE.md) explains. `check:synced` compares the files
`SOURCE.json` lists with what the manifest yields for its commit, so a key with no place in the manifest
and a copy with no key both fail, and it rebuilds the two generated files from the copies and fails when
the committed bytes differ. `check:size` and `check:comments` skip only the paths the manifest yields.

`check:licence-files` asks npm what each package would publish and fails when a `LICENSE` that equals
the root file its `license` field names is not among it.

`check:public-words` reads every file git tracks, in a clone of the repository, for each word of its list.
The list is `.private-words.json` at the repository root (ignored by git) or the file
`ORIVON_SDK_PRIVATE_WORDS` names, and the guard fails when there is none: the list would name what it
keeps out, so it is never in the tree, and CI writes it from the repository secret `PRIVATE_WORDS`. A hit in
a copy taken from Orivon is printed as a warning, since the fix is on the Orivon side or in a re-sync from the
public repository, and fails only with `--strict`, which the release runs.

Refreshing the copies taken from Orivon is `npm run sync -- <orivon checkout> --commit <sha>`.
Before a release, `node scripts/check-synced.ts --against <orivon checkout>` rebuilds them from the
commit `SOURCE.json` records and compares every byte.

The Store's listing reader is a second source: `--store <store checkout> --store-commit <sha>` copies
`listing-schema.js`, `rules.js` and `address.js` of the Store site into `packages/sdk/src/synced-store/`, and
`SOURCE.json` records them under `store` with their commit. A sync without `--store` leaves that record and
its copies as they are, and `check:synced --against` takes `--against-store <store checkout>` to rebuild them.
The Store site has no public repository yet, so its record says `repository: null` and `published: false`;
`check:published` refuses both at release time.

The sync records whether the commit is reachable from the public Orivon repository's main, as the
checkout last fetched it into the remote it calls `origin` (`--public-remote <name>` names another).
A commit that is not is refused unless `--allow-unpublished` is passed, which exists for development
against a checkout that is ahead of the public repository; `SOURCE.json` then says `published: false`,
and so does the entry of the compatibility table. `npm run check:published` fails on that and on any
unpublished entry in the table; it is the first check of a release and is not part of `npm run check`.
A sync of a published commit drops the table's unpublished entries, since no release ran them.

The Orivon version recorded is that of the `v<semver>` tag on exactly the synced commit. A commit no
such tag names is recorded with no version and shown as `Orivon at <short sha> (no release)`. The answer
depends on the tags the Orivon checkout has fetched.

Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md). Reporting a vulnerability:
[`SECURITY.md`](SECURITY.md).
