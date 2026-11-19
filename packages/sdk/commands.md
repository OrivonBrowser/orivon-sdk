# The commands of `@orivon/sdk`

What each `orivon-sdk` command checks, writes and prints. The command table, the exit codes and the project file are in
the [package README](README.md). Every sentence a command prints is in `src/words.ts`; the ones quoted here are the
words of this version.

## `check`

Each finding is one line, `problem`, `warning` or `hint`, then the file relative to the site folder and what is
wrong, in the words the browser's loader uses where it has them. After the findings comes a summary,

```
1 integration · name-resolution · IPFS_0_1, NAMES_0_1 · 0 problems, 0 warnings
The browser's install plan runs more checks, and the Orivon this SDK is synced to has no Unpacked integrations: orivon-sdk dev --recipe prints the from-source steps.
```

and the exit code is 1 when there is a problem, and 2 when the command line is wrong: an unknown option or target. A count of one reads
`1 problem`, `1 integration`. The last line follows the Orivon the check targets. One that loads a folder
(`developerMode` in the compatibility table) gets `The browser's install plan runs more checks: turn on "Unpacked
integrations" (Settings > Developer), then Integrations > Unpacked > Add folder..., to see its verdict.` The checks:

- **The manifest file:** missing, not UTF-8, not valid JSON (with the line and column), not an object.
- **The root:** `orivonApiVersion` is 0, `id` is a package name, `name`, `version`, `entry` exists in the site,
  `capabilities` is present, `assets[]` lists files that exist and are safe paths, and a warning for each file of the
  site that no entry of `assets[]` lists (`hash` writes the list, and never lists a dot-file), the member counts.
- **Every integration:** `id` grammar, length and uniqueness; `name`; every path (`entry`, `module`, `panel`,
  `icon`, `picture`, `runner`, `crx`) exists, stays inside the site and carries no `..`, `\` or leading `/` (a path is
  decoded as the browser decodes it, so the percent-escaped `a%20b.js` that `hash` writes names the file `a b.js`);
  `hash` equals the SHA-256 of `module`; `icon` is within its size bound and an SVG, PNG, WebP or ICO by its first
  bytes; each `uses[]` code parses, is official or defined by a `standard` entry of the manifest, and says why.
- **By type:** `namespaces` grammar, the reserved top-level domains and the two-letter labels ISO 3166-1 holds (a country's own,
  assigned or not: `.uk` is refused, `.acme` is not); `codes` of the kind the type serves;
  `schemes` grammar and the reserved schemes; `tunnel.kinds` includes `tcp`; `onTheFly` and `background` are `true`.
- **Compatibility,** against `--target` (default the newest entry): a type the target does not know, a hosting it does
  not run for the type, a code it lacks with no `standard` entry defining it, a key it does not know (a warning).

Every bound, type name, code list and reserved name comes from `@orivon/contracts` or the compatibility table
`@orivon/standards/compat`; this package types none.

`--score-hints` adds hints, never a rating: what the Web3 Score provider documents as capping a level (a declared
`net` server caps at Level 3, no `listing.git` means Level 1 at most, an entry with no `net` server, whether it only
provides codes or also uses them, is eligible for Level 4), and a warning when `listing.git` is a placeholder address,
since a provider cannot read the source from it. The line saying the hints are not a rating always follows them, even
when there is nothing to hint at.

## `doctor`

One row per check: `ok`, `warn` or `fail`, then what was checked and what was found. Exit 1 only for a `fail`.

| Row | Fails or warns when |
|---|---|
| Node | older than the minimum this package asks for (fail); otherwise shows the version |
| Node runs a `.ts` file | type stripping does not run a file (fail) |
| Node accepts `--experimental-transform-types` | the flag the SDK re-runs itself with is refused (fail) |
| git | not on the PATH (warn) |
| Kubo | not on the PATH (warn) |
| Orivon | not found through `ORIVON_APP`, the PATH or `ORIVON_MVP_ROOT` (warn: loading a folder needs it); found, its version is read and compared with the newest synced Orivon, and a warn says it is older or not readable. A source checkout gives its `package.json` version and whether `src/main/unpacked/` exists; an app gives `resources/app/package.json` beside the program (a link is followed), and says the version is not readable there when it is absent. Against a synced commit that is no release only a checkout without `src/main/unpacked/` is older |
| Unpacked integrations | the newest synced Orivon has none, or does not say (warn: the synced Orivon has no Unpacked integrations, `dev` prints the from-source steps); otherwise the steps that turn the setting on |
| Synced Orivon | the SDK holds no compatibility entry (fail); otherwise the commit and its release version, if any |
| Project | in a folder with an `orivon-sdk.json`, the file has problems (fail); without one the project checks are skipped |
| Vendored runtime | in a project folder, `site/vendor/orivon-integration.js` differs from the SDK's own copy (warn) |
| `out/` writable | in a project folder, the output folder cannot be written (fail) |

## `hash`

Prints one line, the string the browser's Unpacked card shows for the folder and the Store lists as `pkg-hash`:

```
Bundle sha256:<64 hex> · <n> files · <manifest bytes> bytes
```

The label and the hash are the card's own, so the line can be held against the card. A count of one reads `1 file`, `1 byte`.

The hash is the browser's own, `orivon-bundle-v1`, computed by the files `src/synced/` copies from Orivon over every file
of the site folder but the ddoc.

- **What it lists:** every regular file, nested folders included, each at the path a request carries (`%`, `?` and `#`
  escaped, the URL parser escaping the rest: `a b.js` is `a%20b.js`). A file or folder whose name starts with a dot is
  left out, except `.well-known/` at the top. Problems: a symbolic link, a folder named `node_modules` or, at the top,
  `out`, an `out` setting inside the site folder, a name the browser refuses on every platform (`:`, `|`, `\`, a
  trailing dot or space, a device name such as `CON.txt`, two names that are one file once case and Unicode fold), more
  than the browser's `MAX_BUNDLE_ENTRIES`, `MAX_ASSET_BYTES` or `MAX_BUNDLE_BYTES`, in its words, and a manifest that,
  with `assets[]` written, is larger than its `MAX_MANIFEST_BYTES`.
- **`assets[]`** is every file but the manifest, the entry and the ddoc, as a canonical path without its `/`, in byte
  order. It is written into the manifest's text where it stands, in the style it has (one line, or one entry a line),
  or right after `entry` when there is none; no other byte changes, so a second run writes nothing. With nothing to
  list the member is removed: the browser refuses an empty array.
- **The ddoc** is `{ "bundleHash", "leaves" }` as the browser reads it, two-space indented: a leaf for every file but
  the ddoc, the manifest included.
- **`--check`** writes nothing, prints a problem for each of the two files that would change and exits 1, for CI.
  `check` only warns about files `assets[]` does not list.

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
never inside the site folder**, and is safe to delete.

`--kubo` asks Kubo for `ipfs add --only-hash -r -H --cid-version=1 -Q` over the files `pack` packs, in a repository it
creates and removes so the answer ignores the person's configuration. A different CID or a failing Kubo is a problem and
nothing is written; no `ipfs` on the PATH is a warning. The tests assert three CIDs computed with Kubo 0.43.1: a small
site, a nested folder with a two-chunk file and an empty file, and 3000 files that make a HAMT.

## `init`

`init <dir> --template <name>` writes a project from `templates/<name>/`, copies the page runtime in, runs `hash` and
prints `wrote <dir> from the <template> template · <n> files` (every file of the project: 12 for `name-resolution`, the
ddoc `hash` writes among them), the hash line and the three commands to run next. Each question of a template is a flag by its `key` in `template.json` (`--package`,
`--name`, `--namespace`, `--codes`, `--scheme`, `--address`, `--url`, `--suggest`). An answer comes from its flag, from the
person at a terminal (a refused answer is asked again, three times at most) or, with nobody there or `--yes`, from the
default. Refused, with nothing written: a folder that is not empty, a package name the Store refuses, a reserved
namespace, an answer that misses its pattern. No template, an unknown one or an unknown flag is exit 2.

## `listing`

`listing [--interactions-id <n>]` writes `out/listing.draft.json`, the fields of the Store's publish page, from the
manifest, `out/pack.json` and `listing` in `orivon-sdk.json` (`title`, `description`, `git`, `reproduce`, `license`,
`changelog`, `picture`, `screenshots`, `bzz`), then asks the Store's own reader (`src/synced-store/`) whether it would
show it. A picture is an address or a file of the site folder and defaults to the first integration's `icon`; `reproduce`
defaults to one line that runs: `git clone --branch v<version> <git> <package> && cd <package> && npx @orivon/sdk@<sdk>
hash && npx @orivon/sdk@<sdk> pack`, the checkout inside the clone, with the CID and pkg-hash after it; `interactionsId`
is 1 with a warning, since the Store fills it in. A `listing.git` that is the templates' placeholder
(`replace-with-your-repository`) or on a host that names no real one (`example.com`, `example.org`, `.example`,
`.invalid`, `.test`) is a warning too, and the draft is still written.

```
wrote out/listing.draft.json · 890 of 24,575 bytes
the Store's reader accepts it
In the Store's publish page, pick the folder site/ (the page must show CID bafy...) and paste the draft's fields.
Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.
```

A refusal is `problem out/listing.draft.json: the Store's reader refuses it: <reason> (<field>): <what to do>`, exit 1,
and the draft stays. A `pack.json` of another state of the folder, or a picture that is no file, stops before any draft;
a file name the Store's page refuses is a warning.

## `test`

`test [--live] [--code <CODE>] [--entry <id>]` runs the official vectors of every code each page-hosted integration of
the manifest declares, through `@orivon/integration`'s test host: the browser's own rules for `provide`, its argument
checks and its runner, so a vector that passes here passes when the browser installs the integration. The host's `use`
is granted nothing, as at install.

```
acme-names · NAMES_0_3: 1 vector passed, 1 skipped
1 integration · 1 code tested · 1 vector passed, 1 skipped · 0 failures
```

- **Which entries and codes:** an entry is page-hosted when it declares `hosting: "page"` or its type is by default in
  the targeted Orivon's compatibility entry. Its codes are the kind its type serves plus its `codes`, as the browser's
  install derives them. A `component` entry prints what loads it (`<id>: component, turn on "Unpacked integrations" (Settings > Developer), then
  Integrations > Unpacked > Add folder..., to test it`, or, for an Orivon with no Unpacked integrations, that it has none), a `data`
  entry `<id>: data, nothing to run`; a type the target does not know says so.
- **A failure** prints exactly the line the browser prints, `[integrations] <name> failed its tests for <code>: <fn>
  <reason>`, and the exit code is 1. So does an entry whose scripts throw at load: the line names the script, and the
  line and column when the error carries them.
- **Skipped** counts the vectors the browser does not run at install: the ones that need the real network (`--live`
  runs them) and the ones the browser answers itself. A line the integration logs is printed under its code.
- **`--code`** keeps one code and **`--entry`** one integration; naming one the manifest lacks is a problem.

## `dev`

`dev [--no-watch] [--recipe]` does the work of `hash` and, while the site folder changes, keeps it fresh: it writes
`assets[]` and the ddoc where they are stale, says which file it wrote, and prints the bundle hash and the steps that load
the folder into Orivon:

```
Bundle sha256:<64 hex>
In Orivon: Settings > Developer, turn on "Unpacked integrations" (once).
Then Integrations > Unpacked > Add folder... and choose <absolute site path>.
The card's line "Bundle sha256:..." must show the hash above; after an edit here, press Reload there.
A code you define yourself must end in @ the host the card shows while the folder is loaded; set it to your site's host before you publish.
```

It then watches the site folder (300 ms after the last change), hashes again and prints a new `Bundle` line whenever
the hash differs, until Ctrl-C; a problem in the folder is printed and the watch goes on. `--no-watch` exits after the steps.

- **`--recipe`** writes nothing and exits after printing, in place of the steps, a `recipe.json` for the from-source
  path and its three steps: the package name's last label as `id`, a free port between 8900 and 8999, `<id>.eth`, the
  absolute site folder and `orivon.json`. The JSON goes to the standard output and the steps to the standard error, so
  `dev --recipe > recipe.json` holds the recipe alone.
- **No Unpacked integrations:** when the compatibility table says the targeted Orivon has none (`developerMode` is
  `false`, read from the synced commit), `dev` says so and prints the recipe and the from-source steps in place of the
  steps above, on the standard output, and still watches. When the targeted commit is no release it adds that no
  released Orivon runs integrations yet.
