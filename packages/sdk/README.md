# @orivon/sdk

The `orivon-sdk` command line: check, doctor, and, as planned, test, dev, hash, pack, listing and init.

**In this repository today: `check` and `doctor`, and the spine the other commands hang on.** The package is
not published. Run it from a clone, after `npm ci`:

```bash
node packages/sdk/src/cli.ts check --config path/to/orivon-sdk.json
node packages/sdk/src/cli.ts doctor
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
| `test`, `dev`, `hash`, `pack`, `listing`, `init` | Land with steps S5, S6 and S7 of this repository's plan; none exists yet. |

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
| `out` | Where later commands write. Default `out`. |
| `orivon` | The Orivon `check` targets by default: a commit prefix, or the version of a release, that the compatibility table holds. Default the newest. |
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
  site that no entry of `assets[]` lists (run the hash command, which lands in a later step), the member counts.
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

## Layout

| File | Holds |
|---|---|
| `src/cli.ts` | the executable: re-runs itself with the flag, then calls `main` |
| `src/main.ts`, `src/args.ts` | the command registry, dispatch and the argument parser |
| `src/words.ts` | every sentence the command prints, so none is written twice |
| `src/config.ts`, `src/manifest-read.ts`, `src/json-position.ts` | the project file, the manifest as text, the position of a syntax error |
| `src/integration-shape.ts`, `src/compat.ts` | the table-driven shape checks and the compatibility table as the checks read it |
| `src/rules/` | each rule its own small function, grouped as root, entry, types, codes, compat and score hints |
| `src/commands/` | `check.ts` and `doctor.ts` |

Licence: [BSL 1.1](../../LICENSE), as the repository. It is a tool, not code a developer ships.
