# The commands of `@orivon/sdk`

What each `orivon-sdk` command checks, writes and prints. The command table, the exit codes and the project file are in
the [package README](README.md). Every sentence a command prints is in `src/words.ts`; the ones quoted here are the
words of this version.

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
  `icon`, `picture`, `runner`, `crx`) exists, stays inside the site and carries no `..`, `\` or leading `/` (a path is
  decoded as the browser decodes it, so the percent-escaped `a%20b.js` that `hash` writes names the file `a b.js`);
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
  and more than the browser's `MAX_BUNDLE_ENTRIES`, `MAX_ASSET_BYTES` or `MAX_BUNDLE_BYTES`, in its words. So is a
  manifest that, with the `assets[]` written, is larger than its `MAX_MANIFEST_BYTES` (the compatibility table records it).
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

## `test`

`test [--live] [--code <CODE>] [--entry <id>]` runs the official vectors of every code each page-hosted integration of
the manifest declares, through `@orivon/integration`'s test host: the browser's own rules for `provide`, its argument
checks and its runner, so a vector that passes here passes when the browser installs the integration. The host's `use`
is granted nothing, as at install.

```
acme-names · NAMES_0_3: 1 vectors passed, 1 skipped
1 integrations · 1 codes tested · 1 vectors passed, 1 skipped · 0 failures
```

- **Which entries and codes:** an entry is page-hosted when it declares `hosting: "page"` or the targeted Orivon's
  compatibility entry says its type is by default. Its codes are the kind its type serves plus its `codes`, as the
  browser's install derives them. A `component` entry prints `<id>: component, load it in Developer mode to test it`;
  a `data` entry prints `<id>: data, nothing to run`; a type the target does not know says so.
- **A failure** prints exactly the line the browser prints, `[integrations] <name> failed its tests for <code>: <fn>
  <reason>`, and the exit code is 1. So does an entry whose scripts throw at load: the line names the script, and the
  line and column in it when the error carries them.
- **Skipped** counts the vectors the browser does not run at install: the ones that need the real network, which
  `--live` runs, and the ones the browser answers itself. A line the integration logs while it runs is printed under
  its code.
- **`--code`** keeps one code and **`--entry`** one integration; naming one the manifest does not hold is a problem
  that lists what it does.

## `dev`

`dev [--no-watch] [--recipe]` does the work of `hash` and, while the site folder changes, keeps it fresh: it writes
`assets[]` and the ddoc where they are stale, says which file it wrote, and prints the bundle hash and the steps that load
the folder into Orivon:

```
Bundle sha256:<64 hex>
In Orivon: Settings > Developer, turn on "Unpacked integrations" (once).
Then Settings > Integrations > Unpacked > Add folder... and choose <absolute site path>.
The card's line "Bundle sha256:..." must show the hash above; after an edit here, press Reload there.
A code you define yourself must end in @ the host the card shows while the folder is loaded; set it to your site's host before you publish.
```

It then watches the site folder (recursive, 300 ms after the last change), hashes again and prints a new `Bundle` line
whenever the hash differs, until Ctrl-C. A problem in the folder is printed and the watch goes on. `--no-watch`
prints the hash and the steps and exits.

- **`--recipe`** writes nothing and exits after printing, in place of the steps, a `recipe.json` for the from-source
  path and its three steps: the package name's last label as `id`, a free port between 8900 and 8999, `<id>.eth`, the
  absolute site folder and `orivon.json`. The JSON goes to the standard output and the steps to the standard error, so
  `dev --recipe > recipe.json` holds the recipe alone.
- **No Developer mode:** when the compatibility table says the targeted Orivon has no Developer mode (`developerMode`
  is `false`, read from the synced commit), `dev` says so and prints the recipe and the from-source steps in place of
  the Developer-mode ones, on the standard output, and still watches.
