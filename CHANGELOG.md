# Changelog

All notable changes to this repository are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The repository skeleton: an npm workspace of four packages (`@orivon/contracts`,
  `@orivon/standards`, `@orivon/integration`, `@orivon/sdk`) with one shared version, strict
  TypeScript run directly by Node 22.18 or newer, and a test runner.
- Licences: the Business Source License 1.1 for the repository, and the MIT licence for the three
  libraries and the templates a developer takes into a project.
- Five guards, each with a test that shows it failing: `check:size`, `check:comments`,
  `check:no-secrets`, `check:public-words` and `check:version`; `npm run check` runs them in turn.
- CI that runs the typecheck, the tests and each guard as a step of its own.
- The sync tool, `npm run sync -- <orivon checkout> --commit <sha>`: it copies the files listed in
  `scripts/sync/manifest.ts` from one Orivon commit with `git archive`, rewrites their module
  specifiers to the `.ts` spelling, refuses a copy that imports anything outside its package, and
  records the commit and the hash of every file in `SOURCE.json`.
- `@orivon/contracts`: the capability API and integration types, the snapshot of their surface and
  the WIT file, synced from Orivon, with hand-written `globals.d.ts` for `window.orivon` and
  `window.orivonIntegration` and a consumer test that the package root brings them.
- Three guards, each with a test that shows it failing: `check:synced` (every copy hashes to
  `SOURCE.json`, nothing unrecorded sits among them, and with `--against <orivon checkout>` the
  copies are rebuilt from the recorded commit and compared byte for byte), `check:pure` (a copy
  imports only siblings in its package, or `@orivon/contracts`) and `check:ambient` (the globals
  match what the contracts say). `check:version` also compares the compatibility line of the READMEs
  with `SOURCE.json`.
- `@orivon/standards`: the official Standard modules (33 JSON files and their registry), the pure
  conformance runner, the module validator and the grammar of codes, synced from Orivon with two new
  specifier transforms (`contractsPackage`, `standardCodeSibling`), and a hand-written `index.ts`.
- Two generated files in `packages/standards/generated/`, written by the sync after copying: `codes.ts`
  (one TypeScript type per official code, and `CODE_META`) and `compat.json` (for each synced Orivon
  commit, which integration types, hostings and codes it runs, its limits and the shape of each
  integration type), with the two Orivon sources the table is read from recorded under
  `scripts/sync/compat-inputs/`. `check:synced` rebuilds both and fails on a hand edit.
- `@orivon/integration`: the page runtime `src/index.js` (`defineIntegration`, `refuse`, `log`, `progress`,
  `useCode`, `withDeadline`, `provideTunnel`, `agent`; one plain file, no imports) with hand-written
  `index.d.ts` typed per official code from `@orivon/standards`, and the Node test host `./test-host`
  (`createTestHost`, `loadEntry`, `runCodeVectors`, `createFakeUse`), which enforces the browser's rules for
  `provide`, holds every handle call to the standard's argument shapes and runs the official vectors as the
  browser does at install. A fixture site written with the helper is the package's own test.
- `@orivon/sdk`, the command line's core: `orivon-sdk check` reads a site's manifest the way the browser's
  loader does (root, every integration, the rules of each type, and compatibility with the Orivon it
  targets, `--target`) and says what is wrong in the loader's words, with `--score-hints` for what caps a
  Web3 Score level; `orivon-sdk doctor` reports Node, git, Kubo, Orivon, the synced commit and the project
  folder. Exit codes 0, 1 (problems) and 2 (usage); every sentence is in `words.ts`; from source the
  command re-runs itself with `--experimental-transform-types`. The project file is `orivon-sdk.json`.
- `orivon-sdk hash` and `orivon-sdk pack`. `hash` writes the manifest's `assets[]` (in place, leaving every other
  byte of the manifest) and `.well-known/orivon-ddoc.json` from the files of the site folder and prints the bundle hash
  with the browser's own code, synced into `packages/sdk/src/synced/`; `hash --check` writes nothing and fails when
  either file is stale. `pack` writes the folder as a CAR file with a CID equal to the one Kubo computes (`--kubo`
  cross-checks it), prints the CID and `pkg-hash`, and writes `out/pack.json`. Five dependencies for `pack`, each
  pure JavaScript under a permissive licence and listed with its reason in `packages/sdk/README.md`.
- `gen-compat` writes three more fields to each entry of `compat.json`: `manifestShape` (the manifest root's
  properties and which are required), `reservedTopLevelDomains` and the reserved link schemes
  (`reservedSchemes`, `reservedSchemePrefixes`), read with the TypeScript parser from the manifest contract
  and `src/protocols/reserved-names.ts` (now a recorded input of the sync).
- `orivon-sdk test` and `orivon-sdk dev`. `test` runs the official vectors of every code each page-hosted
  integration declares through the test host, prints the browser's own failure line, skips the vectors the browser
  skips at install (`--live` runs the network ones), and takes `--code` and `--entry`; a `component` entry says to load
  it in Developer mode and a `data` entry has nothing to run. `dev` keeps the bundle hash fresh while the site folder
  changes and prints the Developer-mode steps and the hash the Unpacked card must show; with no Developer mode in the
  targeted Orivon, or with `--recipe`, it prints the from-source recipe instead. The commands' detail moved to
  `packages/sdk/commands.md`.
- `gen-compat` writes two more fields to each entry of `compat.json`: `limits.manifestBytes`, read from Orivon's
  manifest parser (now its fourth recorded input), and `developerMode`, whether `src/main/unpacked/` exists at the
  synced commit. `hash` reports a manifest larger than the limit as a problem. `TestHost` also reports the codes its
  entry provides (`provides`).

### Changed

- `check` and the site reader decode a manifest path the way the browser does, so the percent-escaped paths `hash` writes
  (`a%20b.js`) name the files they decode to.
- `@orivon/sdk` depends on `@orivon/integration`, for the test host.
- `check` leaves dot-files out of its warning about files `assets[]` does not list, as `hash` leaves them out of the bundle.
- `check:public-words` reads its list of words from `.private-words.json` at the root (ignored by
  git) or from the file `ORIVON_SDK_PRIVATE_WORDS` names, never from the tree, and fails when there
  is none; CI writes the file from the repository secret `PRIVATE_WORDS`.
- `check:size` and `check:comments` leave the files `SOURCE.json` lists, copies and generated files
  alike, to the side that writes them.
- The compatibility line of the READMEs is also written to `packages/standards/README.md`.
- `packages/standards` is typechecked by its own `tsconfig.json`, without `erasableSyntaxOnly`, and
  left out of the root one: two files copied from Orivon declare constructor parameter properties.
  `packages/integration` is checked the same way, since its test host imports `@orivon/standards`.

### Synced from Orivon

- Synced from Orivon 389060ba5 (0.0.0)
