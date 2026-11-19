# @orivon/sdk

The `orivon-sdk` command line: check, doctor, hash, pack, and, as planned, test, dev, listing and init.

**In this repository today: `check`, `doctor`, `hash` and `pack`, and the spine the other commands hang on.** The
package is not published. Run it from a clone, after `npm ci`:

```bash
node packages/sdk/src/cli.ts check --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts doctor
node packages/sdk/src/cli.ts hash --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts pack --kubo --config path/to/orivon-sdk.json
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
| `test`, `dev`, `listing`, `init` | Land with steps S6 and S7 of this repository's plan; none exists yet. |

`orivon-sdk help`, `--help` and `-h` print the list.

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

## `check`

Each finding is one line, `problem`, `warning` or `hint`, then the file relative to the site folder and what is
wrong, in the words the browser's loader uses where it has them. After the findings comes a summary,

```
1 integrations · name-resolution · IPFS_0_1, NAMES_0_1 · 0 problems, 0 warnings
The browser's install plan runs more checks: load the folder in Developer mode to see its verdict.
```

and the exit code is 1 when there is a problem. The checks are:

- **The manifest file:** missing, not UTF-8, not valid JSON (with the line and column), not an object.
- **The root:** `orivonApiVersion` is 0, `id` is a package name, `name`, `version`, `entry` exists in the site,
  `capabilities` is present, `assets[]` lists files that exist and are safe paths, and a warning for each file of the
  site that no entry of `assets[]` lists (`hash` writes the list, and never lists a dot-file), the member counts.
- **Every integration:** `id` grammar, length and uniqueness; `name`; every path (`entry`, `module`, `panel`,
  `icon`, `picture`, `runner`, `crx`) exists, stays inside the site and carries no `..`, `\` or leading `/`;
  `hash` equals the SHA-256 of `module`; `icon` is within its size bound and an SVG, PNG, WebP or ICO by its first
  bytes; each `uses[]` code parses, is official or defined by a `standard` entry of the same manifest, and says why.
- **By type:** `namespaces` grammar and the reserved top-level domains; `codes` of the kind the type serves;
  `schemes` grammar and the reserved schemes; `tunnel.kinds` includes `tcp`; `onTheFly` and `background` are `true`.
- **Compatibility,** against `--target` (default the newest entry): a type the target does not know, a hosting it
  does not run for the type, a code it lacks with no `standard` entry defining it, a key it does not know (a warning).

Every bound, type name, code list and reserved name comes from `@orivon/contracts` or from the compatibility table
`@orivon/standards/compat`; nothing in this package types one.

`--score-hints` adds hints, never a rating: what the Web3 Score provider documents as capping a level (a declared
`net` server caps at Level 3, no `listing.git` means Level 1 at most, an integration that only uses codes is eligible
for Level 4). The level itself comes from a provider's own file.

## `doctor`

One row per check: `ok`, `warn` or `fail`, then what was checked and what was found. The exit code is 1 only for a
`fail`.

| Row | Fails or warns when |
|---|---|
| Node | older than the minimum this package asks for (fail); otherwise shows the version |
| Node runs a `.ts` file | type stripping does not run a file (fail) |
| Node accepts `--experimental-transform-types` | the flag the SDK re-runs itself with is refused (fail) |
| git | not on the PATH (warn) |
| Kubo | not on the PATH (warn, it is optional) |
| Orivon | not found through `ORIVON_APP`, the PATH or `ORIVON_MVP_ROOT` (warn: Developer mode needs it) |
| Synced Orivon | the SDK holds no compatibility entry (fail); otherwise the commit and the release version, or that the commit is no release |
| Project | in a folder with an `orivon-sdk.json`, the file has problems (fail); without one the row says the project checks are skipped |
| Vendored runtime | in a project folder, once this repository holds the page runtime: `site/vendor/orivon-integration.js` differs from it (warn); the row is left out until then |
| `out/` writable | in a project folder, the output folder cannot be written (fail) |

## `hash`

Prints one line, the string the browser's Unpacked card shows for the folder and the Store lists as `pkg-hash`:

```
bundle sha256:<64 hex> · <n> files · <manifest bytes> bytes
```

The hash is the browser's own, `orivon-bundle-v1`, computed by the files `src/synced/` copies from Orivon over every file
of the site folder but the ddoc, and printed exactly as that code returns it.

- **What it lists:** every regular file, nested folders included, each at the path a request carries (`%`, `?` and `#`
  escaped, the URL parser escaping the rest: `a b.js` is `a%20b.js`). A file or folder whose name starts with a dot is
  left out, except `.well-known/` at the top. These are problems: a symbolic link, a folder named `node_modules` or, at
  the top, `out`, an `out` setting inside the site folder, a name the browser refuses on every platform (`:`, `|`, `\`,
  a trailing dot or space, a device name such as `CON.txt`, two names that are one file once case and Unicode fold),
  and more than the browser's `MAX_BUNDLE_ENTRIES`, `MAX_ASSET_BYTES` or `MAX_BUNDLE_BYTES`, in its words.
- **`assets[]`** is every file but the manifest, the entry and the ddoc, as a canonical path without its `/`, in byte
  order. It is written into the manifest's text where it stands, in the style it has (one line, or one entry a line),
  or right after `entry` when there is none; no other byte changes, so a second run writes nothing. With nothing to list
  the member is removed, because the browser refuses an empty array.
- **The ddoc** is `{ "bundleHash", "leaves" }` as the browser reads it, two-space indented: a leaf for every file but
  the ddoc, the manifest included.
- **`--check`** writes nothing, prints a problem for each of the two files that would change and exits 1: the strict form
  for CI. `check` only warns about files `assets[]` does not list.

## `pack`

`pack` refuses, saying to run `hash`, when `hash --check` would fail: it packs what `hash` declared. It writes the site
folder, ddoc included, as one UnixFS directory the way Kubo does (262,144-byte chunks that are raw blocks, a balanced
tree over a file of more than one, directory links in name order, a HAMT past 256 KiB of links, CIDv1 with SHA-256) into
`<out>/<package>-<version>.car`: a CAR v1 with that directory as its only root, in `ipfs dag export` order, the same
bytes on every run.

```
car out/com.example.names-1.0.0.car · <n> files · <n> blocks · <n> bytes
CID bafy...
pkg-hash sha256:<64 hex>
Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.
```

`out/pack.json` is `{ "cid", "car", "bundleHash", "files", "bytes", "sdk" }`: `car` relative to the project folder,
`files` and `bytes` counting every file the CID covers (the ddoc too), `sdk` this package's version. **The out folder is
never inside the site folder**; it holds what `pack` writes and is safe to delete.

`--kubo` asks Kubo for `ipfs add --only-hash -r -H --cid-version=1 -Q` over the files `pack` packs, copied to a folder of
their own, in a repository it creates and removes so the answer ignores the person's configuration. A different CID or
a failing Kubo is a problem and nothing is written; no `ipfs` on the PATH is a warning. The tests assert three CIDs computed with Kubo 0.43.1: a three-file
site, a nested folder with a two-chunk file and an empty file, and 3000 files that make a HAMT.

## Dependencies

The command line has five dependencies besides the two workspace packages, all for `pack`. Each is pure JavaScript
(WebAssembly counts) under a permissive licence. Before a dependency is added here, it and everything it installs are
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
| `src/commands/` | `check.ts`, `doctor.ts`, `hash.ts` and `pack.ts` |
| `src/bundle/` | the walk of the site folder (`walk.ts`), the manifest text with `assets[]` replaced (`assets-text.ts`), the declaration (`declare.ts`) and what `hash` and `pack` start from (`prepare.ts`) |
| `src/synced/` | the browser's bundle hash and the four files it imports, copied from Orivon by the sync; never edited here |
| `src/car.ts`, `src/kubo.ts` | the folder as a CAR and its CID; the cross-check with Kubo |

Licence: [BSL 1.1](../../LICENSE), as the repository. It is a tool, not code a developer ships.
