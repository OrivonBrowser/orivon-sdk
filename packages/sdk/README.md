# @orivon/sdk

The `orivon-sdk` command line: check, doctor, hash, pack, test, dev, and, as planned, listing and init.

**In this repository today: `check`, `doctor`, `hash`, `pack`, `test` and `dev`, and the spine the other commands hang on.** The
package is not published. Run it from a clone, after `npm ci`:

```bash
node packages/sdk/src/cli.ts check --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts doctor
node packages/sdk/src/cli.ts hash --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts pack --kubo --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts test --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts dev --config path/to/orivon-sdk.json
```

`npm link --workspace @orivon/sdk` puts `orivon-sdk` on the PATH. From source the file re-runs itself with
Node's `--experimental-transform-types`, because the standards package this repository copies from Orivon
declares constructor parameter properties, which plain type stripping cannot run; a release is built to
JavaScript and does not need that. Node 22.18 or newer is required.

## Commands

| Command | What it does |
|---|---|
| `check [--target <commit\|version>] [--score-hints] [--config <path>]` | Reads the site's manifest the way the browser reads it and says what the browser refuses, and what the Orivon it targets will not run. |
| `doctor [--config <path>]` | Checks this computer and, in a project folder, the project. |
| `hash [--check] [--config <path>]` | Writes the manifest's `assets[]` and `.well-known/orivon-ddoc.json` from the files of the site folder and prints the bundle hash. With `--check` it writes nothing and fails when either file is stale. |
| `pack [--kubo] [--config <path>]` | Writes the site folder as a CAR file in the out folder and prints its CID and the package hash. With `--kubo` it asks Kubo for the CID too. |
| `test [--live] [--code <CODE>] [--entry <id>] [--config <path>]` | Runs the official vectors of each code a page-hosted integration declares, through the browser's own host and runner, in Node. |
| `dev [--no-watch] [--recipe] [--config <path>]` | Keeps the bundle hash fresh while the site folder changes and says where to load the folder in Orivon; with `--recipe`, prints how to run it from source. |
| `listing`, `init` | Not here yet. |

`orivon-sdk help`, `--help` and `-h` print the list. What each command checks, writes and prints is in [commands.md](commands.md).

### Exit codes

| Code | Meaning |
|---|---|
| 0 | Nothing found. A warning or a hint does not change the code. |
| 1 | At least one problem was found. |
| 2 | The command line was wrong: an unknown command or option, a missing value. |

## The project file

`orivon-sdk.json`, read from the current folder or from the path `--config` names. Folders it names are
relative to the file.

```json
{
  "sdk": 1,
  "site": "site",
  "out": "out",
  "orivon": "v0.1.0",
  "listing": { "git": "https://example.com/acme/names.git" }
}
```

| Key | Meaning |
|---|---|
| `sdk` | Required. Exactly `1`. |
| `site` | The folder holding `.well-known/orivon.json`. Default `site`. |
| `out` | Where `pack` writes. Default `out`; it must not be inside the site folder. |
| `orivon` | What `check` targets by default: a commit prefix or a release version the compatibility table holds. Default the newest. |
| `listing` | The fields only the publisher can write: `title`, `description`, `git`, `reproduce`, `license`, `picture`, `screenshots`. |

A key not in the table is a problem; a missing file is a problem that says how to write one.

## Dependencies

Besides the three workspace packages (`@orivon/contracts`, `@orivon/standards` and `@orivon/integration`, whose test host
`test` runs), the command line has five dependencies, all for `pack`. Each is pure JavaScript (WebAssembly counts) under a
permissive licence. Before a dependency is added here, it and everything it installs are
checked for `install` scripts and native binaries: none of these has either (`npm run check:natives` is not a guard of
this repository). `ipfs-unixfs-importer` brings `rabin-wasm`, a WebAssembly chunker this package does not use.

| Dependency | Why | Licence |
|---|---|---|
| `ipfs-unixfs-importer` | Cuts the folder into UnixFS blocks the way Kubo does, so the CID is the one every node computes for the same files. | Apache-2.0 OR MIT |
| `@ipld/dag-pb` | Reads the links of a directory or file block, to write the CAR's blocks in `ipfs dag export` order. | Apache-2.0 OR MIT |
| `@ipld/car` | Writes the CAR v1 file. | Apache-2.0 OR MIT |
| `blockstore-core` | The in-memory block store the importer writes to. | Apache-2.0 OR MIT |
| `multiformats` | The CID type: reads Kubo's answer and prints the root. | Apache-2.0 OR MIT |

## Layout

| File | Holds |
|---|---|
| `src/cli.ts` | the executable: re-runs itself with the flag, then calls `main` |
| `src/main.ts`, `src/args.ts` | the command registry, dispatch and the argument parser |
| `src/words.ts` | every sentence the command prints, so none is written twice |
| `src/config.ts`, `src/manifest-read.ts`, `src/json-position.ts` | the project file, the manifest as text, the position of a syntax error |
| `src/integration-shape.ts`, `src/compat.ts` | the table-driven shape checks and the compatibility table as the checks read it |
| `src/rules/` | each rule its own small function, grouped as root, entry, types, codes, compat and score hints |
| `src/commands/` | `check.ts`, `doctor.ts`, `hash.ts`, `pack.ts`, `test.ts` and `dev.ts` |
| `src/bundle/` | the walk of the site folder (`walk.ts`), the manifest text with `assets[]` replaced (`assets-text.ts`), the declaration (`declare.ts`) and what `hash` and `pack` start from (`prepare.ts`) |
| `src/synced/` | the browser's bundle hash and the four files it imports, copied from Orivon by the sync; never edited here |
| `src/car.ts`, `src/kubo.ts` | the folder as a CAR and its CID; the cross-check with Kubo |

Licence: [BSL 1.1](../../LICENSE), as the repository. It is a tool, not code a developer ships.
