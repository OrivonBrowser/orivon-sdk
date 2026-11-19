# Orivon SDK

**Tools, types and templates for writing an Orivon integration.**

An Orivon integration is one entry of `integrations[]` in a site's `/.well-known/orivon.json`: a
hidden page, a WebAssembly component or plain data that the browser runs on behalf of every other
page, to resolve names, serve a protocol, carry a tunnel, score a site or list others. As planned,
the SDK takes a developer from an empty folder to a draft Store listing in about fifteen minutes,
with the types, the official codes, a test host and the bundle tools all derived from Orivon's own
sources and never written twice.

## In this repository today

**The skeleton, the sync tool, `@orivon/contracts`, `@orivon/standards`, `@orivon/integration` and the first six commands.**
Workspaces, tooling, licences, guards and CI, plus `npm run sync`, which copies the files Orivon owns from one of its commits
and records each with a hash in [`SOURCE.json`](SOURCE.json); [`scripts/sync/manifest.ts`](scripts/sync/manifest.ts)
lists what is copied and from where. It copies the capability API and the integration types, shipped as
`@orivon/contracts`, and the official Standard modules with their conformance runner and validator,
shipped as `@orivon/standards`. After copying, the sync writes two files from them in
`packages/standards/generated/`: a TypeScript type for every official code, and a compatibility table
that says which integration types, hostings and codes each synced Orivon runs. `@orivon/integration` is
what an integration page imports, a one-file runtime that is sugar over `window.orivonIntegration`, and what
its tests import, a Node test host that loads a site folder and runs the official vectors of a code. The
`@orivon/sdk` package holds the command line: `orivon-sdk check`, `doctor`, `hash`, `pack`, `test` and `dev` exist today,
marked below, and the other commands land step by step, each as its own change. `hash` and `pack` compute with the
browser's own bundle hash, copied from Orivon, and with the importer Kubo's CIDs are checked against.

Synced from Orivon 0.0.0 (389060ba5)

## The path this repository is building towards

```bash
npm i -g @orivon/sdk                 # until a release: clone, npm ci, npm link --workspace @orivon/sdk
orivon-sdk doctor                    # Node, Orivon found, its version against the SDK's (today)
orivon-sdk init my-names --template name-resolution --package com.example.names --namespace .example
cd my-names && $EDITOR site/resolver.js
orivon-sdk check                     # manifest, entries, icon, limits, compatibility warnings (today)
orivon-sdk test                      # the official vectors of each declared code, in Node (today)
orivon-sdk dev                       # watch and re-hash; says how to load the folder into Orivon (today)
orivon-sdk hash                      # writes assets[] and the ddoc; prints the bundle hash (today)
orivon-sdk pack                      # a CAR, its CID and the package hash, in out/pack.json (today)
orivon-sdk listing                   # out/listing.draft.json, read back by the Store's own reader
```

## Layout

`today` marks what this repository holds now; the rest is the SDK as planned.

```
orivon-sdk/
  packages/contracts/     @orivon/contracts    MIT  today: the capability API and integration types, synced from Orivon
  packages/standards/     @orivon/standards    MIT  today: official codes, conformance runner, validator, generated types and compatibility table
  packages/integration/   @orivon/integration  MIT  today: the page runtime (one JavaScript file) and the Node test host
  packages/sdk/           @orivon/sdk          BSL  today: the orivon-sdk command line, with check, doctor, hash, pack, test and dev
  templates/              one starter per integration type (MIT)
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
npm run typecheck && npm test && npm run check
```

`npm run check` runs every guard in turn and stops at the first failure: `check:size`,
`check:comments`, `check:no-secrets`, `check:public-words`, `check:version`, `check:synced`,
`check:pure` and `check:ambient`. Node 22.18 or newer is the requirement; there is no build step for
this repository's own tooling, as [`CLAUDE.md`](CLAUDE.md) explains. `check:synced` also rebuilds the
two generated files from the copies and fails when the committed bytes differ.

`check:public-words` reads its list of words from `.private-words.json` at the repository root (ignored by
git) or from the file `ORIVON_SDK_PRIVATE_WORDS` names, and fails when there is none: the list would
name what it keeps out, so it is never in the tree, and CI writes it from the repository secret
`PRIVATE_WORDS`.

Refreshing the copies taken from Orivon is `npm run sync -- <orivon checkout> --commit <sha>`.
Before a release, `node scripts/check-synced.ts --against <orivon checkout>` rebuilds them from the
commit `SOURCE.json` records and compares every byte.

Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md). Reporting a vulnerability:
[`SECURITY.md`](SECURITY.md).
