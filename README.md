# Orivon SDK

**Tools, types and templates for writing an Orivon integration.**

An Orivon integration is one entry of `integrations[]` in a site's `/.well-known/orivon.json`: a
hidden page, a WebAssembly component or plain data that the browser runs on behalf of every other
page, to resolve names, serve a protocol, carry a tunnel, score a site or list others. The SDK aims
to take a developer from an empty folder to a draft Store listing in about fifteen minutes,
with the types, the official codes, a test host and the bundle tools all derived from Orivon's own
sources and never written twice.

## In this repository today

**The skeleton, the sync tool, `@orivon/contracts`, `@orivon/standards`, `@orivon/integration`, the eight commands and the first template.**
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
`templates/name-resolution` is the one template so far: a working resolver for one top-level domain, which
`npm run smoke` takes through the whole path.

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
(`npm i -g` is the plan, not a command you can run) and the other templates.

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

## Documentation

The developer pages hold for the Orivon this SDK version is synced to: [getting started](docs/getting-started.md) (an empty folder to a draft listing in fifteen minutes), the [manifest](docs/manifest.md), [types and codes](docs/types-and-codes.md), [hosting](docs/hosting.md), [testing](docs/testing.md), [debugging](docs/debugging.md), [publishing](docs/publishing.md), [getting judged](docs/getting-judged.md), [versioning](docs/versioning.md) and [the command line](docs/cli.md).

For Claude Code, [`skills/orivon-integration/`](skills/orivon-integration/README.md) is a skill that writes, tests and prepares an integration: copy the folder into your project's `.claude/skills/`.

## Layout

`today` marks what this repository holds now; the rest is the SDK as planned.

```
orivon-sdk/
  packages/contracts/     @orivon/contracts    MIT  today: the capability API and integration types, synced from Orivon
  packages/standards/     @orivon/standards    MIT  today: official codes, conformance runner, validator, generated types and compatibility table
  packages/integration/   @orivon/integration  MIT  today: the page runtime (one JavaScript file) and the Node test host
  packages/sdk/           @orivon/sdk          BSL  today: the orivon-sdk command line, with init, check, doctor, hash, pack, listing, test and dev
  templates/              one starter per integration type (MIT); today: name-resolution
  docs/                   today: the ten developer pages
  skills/                 today: orivon-integration, a Claude Code skill for writing an integration
  scripts/                today: the sync tool, the guards and the release scripts, each with its tests
  .github/workflows/      today: ci.yml, release.yml and sync.yml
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
`check:synced`, `check:pure`, `check:ambient` and `check:docs-links`. Node 22.18 or newer is the requirement; there is no build step for
this repository's own tooling, as [`CLAUDE.md`](CLAUDE.md) explains. `check:synced` compares the files
`SOURCE.json` lists with what the manifest yields for its commit, so a key with no place in the manifest
and a copy with no key both fail, and it rebuilds the two generated files from the copies and fails when
the committed bytes differ. `check:size` and `check:comments` skip only the paths the manifest yields.

`check:docs-links` reads the pages a developer is sent to (`README.md`, `docs/`, `skills/`, the package pages and the template pages): every relative link must name a file, and every link into Orivon's repository must name a path
a synced file comes from or one that [`scripts/doc-link-allowlist.json`](scripts/doc-link-allowlist.json) lists with its reason; `--against <orivon checkout>` also asks that checkout whether each linked path exists at the synced commit.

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

## Releasing

[`release.yml`](.github/workflows/release.yml) is started by hand with a tag (`v<version>`) and a `publish` switch, off by default. It runs the checks of CI and the release's own (`check:published`, `check:public-words --strict`, the synced commit in the public Orivon main), builds the four packages to `dist/`, and tries the packed tarballs as a consumer meets them (`npm run verify:packed`); with `publish` it then runs `npm publish --provenance --access public`, which needs the repository secret `NPM_TOKEN`. The source `exports` keep naming `.ts` files: only the staged copy of each `package.json` (`npm run stage:packages`) names `dist/`. [`sync.yml`](.github/workflows/sync.yml), also by hand, syncs from the commits it is given and opens a pull request labelled `sync`; its header names the optional secrets `SYNC_TOKEN` (so that CI runs on that pull request) and `STORE_TOKEN`.

Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md). Reporting a vulnerability:
[`SECURITY.md`](SECURITY.md).
