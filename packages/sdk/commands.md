# The commands of `orivon-cli`

What each `orivon-sdk` command checks, writes and prints, except `init`, which [templates.md](../../docs/templates.md#what-init-writes) says.
The command table, the exit codes and the project file are in the [package README](README.md).

A manifest with no `integrations` is a Web3site's. Its `id` may be any text of 1 to 255 characters unless it has a `package` block;
`check` says what it read, not a count; `test` and `listing` say there is nothing to test or list (`listing` adds how to publish a
site, with `pack`); `dev` says how to serve the folder and open it in Orivon. Each exits 0. With a `build`, `dev` runs your dev server behind a proxy
([site-dev.md](../../docs/site-dev.md)).

## `check`

Each finding is one line, `problem`, `warning` or `hint`, then the file (relative to the site folder) and what is
wrong, in the browser loader's words where it has them. A summary follows,

```
1 integration · name-resolution · IPFS_0_1, NAMES_0_1 · 0 problems, 0 warnings
The browser's install plan runs more checks: turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder..., to see its verdict.
```

and the exit code is 1 for a problem (an unknown `orivon` is one), 2 for a wrong command line: an unknown option or
`--target`. The last line follows the targeted Orivon: one with no Unpacked integrations says so and names `orivon-sdk dev --recipe`. The checks:

- **The manifest file:** missing, not UTF-8, not valid JSON (with the line and column), not an object.
- **The root:** `orivonApiVersion` is 0, `id` is a package name (a site's: above), `name`, `version`, `entry` exists in the site,
  `capabilities` is present, `support` (if written) holds an https `issues`, `assets[]` lists files that exist and are safe
  paths, and a warning for each file of the site that no entry of `assets[]` lists (`hash` writes the list), the member counts.
- **Every integration:** `id` grammar, length and uniqueness; `name`; every path (`entry`, `module`, `panel`,
  `icon`, `picture`, `runner`, `crx`) exists, stays inside the site and carries no `..`, `\` or leading `/` (decoded
  as the browser decodes it: `a%20b.js` names `a b.js`); `hash` equals the SHA-256 of `module`, and a standard's module its `code`; `icon` is within its
  size bound and an SVG, PNG, WebP or ICO by its first bytes; each `uses[]` code parses, is official or defined by a
  `standard` entry of the manifest, and says why.
- **By type:** `namespaces` as the install plan reads them (`.-bad` and `.uk` are refused, `*` and
  `.box` a warning: [types-and-codes.md](../../docs/types-and-codes.md#namespaces)); `codes` of the kind
  the type serves; `schemes` grammar and the reserved schemes; `tunnel.kinds` includes `tcp`; a search `url` holds `%s` once, outside the host, over https
  or a scheme the browser opens and does not keep, a search `keyword` is 1 to 20 letters, digits, `.`, `_` or `-`, and a `suggest` or `endpoint` is https ([hosting.md](../../docs/hosting.md)); a `feed` is `ipfs://` and a CID, a score `address` an ipfs, ENS or https
  address; `onTheFly` and `background` are `true`. A verdict in the wrong bucket's file is a problem; a `feed` that is no feed file's CID, and an
  address on `example.com`, `.net` or `.org`, are warnings.
- **Compatibility,** against `--target` (default the newest entry): a type the target does not know, a hosting it does
  not run for the type, a code it lacks with no `standard` entry defining it, a key it ignores (a warning).

`--score-hints` adds hints, never a rating ([getting-judged.md](../../docs/getting-judged.md)); a line saying so always follows.

## `doctor`

One row per check: `ok`, `warn` or `fail`, then what was checked and what was found. Exit 1 only for a `fail`.

| Row | Fails or warns when |
|---|---|
| Node | older than the minimum this package asks for (fail); otherwise shows the version |
| Node runs a `.ts` file | type stripping does not run a file (fail) |
| git, Kubo | not on the PATH (warn) |
| Orivon | not found through `ORIVON_APP`, the PATH or `ORIVON_MVP_ROOT`, older than the newest synced Orivon or with no readable version (warn): the version is read from a checkout's or an app's `package.json`; a commit that is no release is compared by `src/main/unpacked/` only |
| Unpacked integrations | the newest synced Orivon has none, or does not say (warn: `dev` prints the from-source steps); otherwise the steps that turn the setting on |
| Synced Orivon | the SDK holds no compatibility entry (fail); otherwise the commit and its release version, if any |
| Project | the folder's `orivon.json` has problems, or names no site (fail); with none the project checks are skipped |
| Vendored runtime | in the site folder, `vendor/orivon-integration.js` or `vendor/orivon-site.js` differs from the SDK's own copy (warn); none vendored, no row |
| Visitor page | the site folder (`<out>` with a `build`) holds an `orivon-gate/` whose seven files are not all the SDK's own: each that differs or is missing is named (warn: `build` again for a built folder, else copy the seven again from `orivon-site`); with no such folder, no row |
| `out folder` | in a project folder, the output folder cannot be written (fail) |

## `hash`

Prints one line, the string the browser's Unpacked card shows for the folder and the Store lists as `pkg-hash`:

```
Bundle sha256:<64 hex> · <n> files · <bytes> bytes
```

The hash is the browser's `orivon-bundle-v1`, computed by `src/synced/`'s copies of Orivon's files
over every file of the site folder but the ddoc; `<bytes>` totals them.

- **What it lists:** every regular file, nested folders included, each at its request path (`a b.js` is
  `a%20b.js`). A name that starts with a dot is left out, except `.well-known/` at the top. Problems: a
  symbolic link, a folder named `node_modules` or, at the top, `out`, a name the
  browser refuses on every platform (`:`, `|`, `\`, a trailing dot or space, a device name such as `CON.txt`, a case or
  Unicode clash), more than `MAX_BUNDLE_ENTRIES` files, a file over `MAX_ASSET_BYTES`,
  and a manifest that, with `assets[]` written, is larger than `MAX_MANIFEST_BYTES`.
- **`assets[]`** is every file but the manifest, the entry and the ddoc, as a canonical path without its `/`, in byte
  order, written into the manifest's text in the style it has, or right after `entry`. With nothing to list the member is
  removed: the browser refuses an empty array.
- **`hash` of an entry** is the SHA-256 of its `module` or `crx`, set in place or added after that member; no other byte changes, so a
  second run writes nothing.
- **The ddoc** is `{ "bundleHash", "leaves" }` as the browser reads it: a leaf for every file but the ddoc, the manifest included.
- **`--check`** writes nothing, names each stale member and exits 1, for CI.

## `pack`

`pack` refuses, saying to run `hash` when `hash --check` would fail, and to run `check` when it finds a problem. It
writes the site folder, ddoc included, as one
UnixFS directory the way Kubo does (262,144-byte raw chunks, a balanced tree, links in name order, a HAMT past 256 KiB of
links, CIDv1 with SHA-256) into `.orivon/<package>-<version>.car`: a CAR v1 with that directory as its only root, in
`ipfs dag export` order, the same on every run.

```
car out/com.example.names-1.0.0.car · <n> files · <n> blocks · <n> bytes
CID bafy...
pkg-hash sha256:<64 hex>
Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.
```

`.orivon/pack.json` is `{ "cid", "car", "bundleHash", "files", "bytes", "sdk" }`: `car` relative to the project folder,
`files` and `bytes` counting every file the CID covers (the ddoc too), `sdk` its version.

`--kubo` asks Kubo for `ipfs add --only-hash -r -H --cid-version=1 -Q` over the same files. A different CID or a failing
Kubo is a problem and nothing is written; no `ipfs` on the PATH is a warning.

## `release`

`github-ipns` and `ipns` pack as above and write `orivon-release/<name>-<date>.orivon-console.zip`; the first also
puts the key on GitHub ([the page](../../docs/site-release.md)). Exit 1 when this computer lacks the key of `ipns`.

## `listing`

`listing [--interactions-id <n>]` writes `.orivon/listing.draft.json`, the fields of the Store's publish page, from the
manifest, `.orivon/pack.json` and `listing` in `orivon.json` (its keys are in the README), then asks the Store's own
reader (`src/synced-store/`) whether it would show it. A picture is an address or a file of the site folder and defaults to the first integration's `icon`; `reproduce`
defaults to one line that clones tag `v<version>` of `git`, then runs this SDK's `hash` and `pack`, with the CID and pkg-hash after it; `interactionsId` is 1 with a warning, since the
Store fills it in. A `listing.git` that is a placeholder or an ssh address is a warning too, one that is no address a problem
([the table](../../docs/cli.md#the-project-file)).

```
wrote .orivon/listing.draft.json · 890 of 24,575 bytes
the Store's reader accepts it
In the Store's publish page, pick the folder site/ (the page must show CID bafy...) and paste the draft's fields.
```

Then the pinning reminder `pack` prints.

A refusal is `problem .orivon/listing.draft.json: the Store's reader refuses it: <reason> (<field>): <what to do>`, exit 1;
the draft stays. A problem `check` finds, a `pack.json` of another state of the folder or a picture that is no file stops before any draft.

## `test`

`test [--live] [--code <CODE>] [--entry <id>]` runs the official vectors of every code each page-hosted integration
declares, through `orivon-integration`'s test host: the browser's own rules for `provide`, argument
checks and runner, with `use` granted nothing, as at install.

```
names · NAMES_0_3: 1 vector passed, 1 skipped
1 integration · 1 code tested · 1 vector passed, 1 skipped · 0 failures
```

- **Which entries and codes:** an entry is page-hosted when it declares `hosting: "page"` or its type is by default in
  the target's compatibility entry. Its codes are the kind its type serves plus its `codes`. A `component` entry prints `<id>: component, turn on "Unpacked integrations"...`, or that the Orivon has none, a `data`
  entry `<id>: data, nothing to run`; a type the target does not know says so.
- **A failure** prints the line the browser prints, `[integrations] <name> failed its tests for <code>: <fn> <reason>`,
  and the exit code is 1. So does an entry whose scripts throw at load: the line names the script and, when it can, the line and column.
- **Skipped** counts the vectors the browser does not run at install: the ones that need the real network (`--live`
  runs them) and the ones it answers itself. Page `warn` and `error` lines print only after a failure (first 20).
- **`--code`** keeps one code, **`--entry`** one integration; naming one the manifest lacks is a usage error (exit 2).

## `dev`

`dev [--no-watch] [--recipe]`, also named `start`, does the work of `hash` and keeps it fresh while the site folder changes: it writes
`assets[]`, the module hashes and the ddoc where stale, names each file it wrote, and prints the bundle hash and the steps that load
the folder into Orivon, a `Bundle sha256:<64 hex>` line and four more ([getting-started.md](../../docs/getting-started.md#5-load-it-in-orivon)).

It then watches the site folder (300 ms after a change) and prints a new `Bundle` line whenever the hash
differs, until Ctrl-C; a problem in the folder is printed and the watch goes on; `--no-watch` stops after the steps.

- **`--recipe`** writes nothing and prints, in place of the steps, the `recipe.json` Orivon's ports tool takes as it is
  ([which fields](../../docs/cli.md#dev)) and four steps. The JSON goes to the standard output, the steps to the standard error.
- **No Unpacked integrations:** when the targeted Orivon has none (`developerMode` is `false` in the compatibility
  table), `dev` says so and prints the recipe and the from-source steps in place of the steps above, and still
  watches. A commit that is no release adds that no release has them.

## `linux`

Builds and serves programs written for Linux with a window: [Linux programs](../../docs/site-linux.md).
