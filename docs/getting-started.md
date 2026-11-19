# Getting started

For a developer who has never written an Orivon integration, this page takes you from an empty folder to a draft Store listing, in about fifteen minutes, and says what each command wrote.

An integration is one entry of `integrations[]` in a site's `/.well-known/orivon.json`: a hidden page, a WebAssembly component or plain data that the browser runs for every other page. The types are in [types-and-codes.md](types-and-codes.md).

## What you need

- Node 22.18 or newer, and an editor. `orivon-sdk doctor` checks Node.
- Orivon, only to try the integration in the real browser (the section on loading the folder below). Steps 1 to 6 need no browser.
- No wallet, domain, account or node until you publish ([publishing.md](publishing.md)).

This SDK version is not published, so the `orivon-sdk` binary comes from a clone of this repository: run `npm ci`, then `npm link --workspace @orivon/sdk`. Node 22.18 runs the TypeScript sources directly; nothing is built.

## The path

```bash
orivon-sdk doctor
orivon-sdk init my-names --template name-resolution --package com.acme.names --name "Acme names" --namespace .acme
cd my-names
orivon-sdk check
orivon-sdk test
orivon-sdk dev
orivon-sdk hash
orivon-sdk pack
orivon-sdk listing
```

1. **`doctor`** prints one row per check: Node, git, Kubo (optional), Orivon, the Orivon this SDK version is synced to, and, inside a project, the project. It writes nothing.
2. **`init`** writes the project from a template, asking for what the flags leave out: package name, display name, namespace, code. It writes `orivon-sdk.json` (the project file), `site/` (the integration itself: the manifest in `site/.well-known/orivon.json`, `index.html`, `resolver.js`, `names.js`, `icon.svg`, and `vendor/orivon-integration.js`, the page runtime), `test/resolver.test.ts`, `README.md`, `LICENSE` and `.gitignore`, then runs `hash` and prints the next three commands. The types of template are in [types-and-codes.md](types-and-codes.md).
3. **Edit** `site/resolver.js` and `site/names.js`, and the manifest fields in [manifest.md](manifest.md).
4. **`check`** reads the manifest as the browser's loader does and prints each problem, warning or hint, then a summary such as `1 integration · name-resolution · NAMES_0_3 · 0 problems, 0 warnings`. It ends by saying that the browser's install plan runs more checks, and which steps load the folder there, or that the Orivon this SDK is synced to has no Unpacked integrations.
5. **`test`** runs the official vectors of each code your page declares, in Node, through the browser's own rules ([testing.md](testing.md)). A failure prints the line the browser would log.
6. **`dev`** writes `assets[]` and the ddoc where they are stale, prints `Bundle sha256:...`, and says how to load the folder (next section). It then watches `site/` and prints a new `Bundle` line after each edit; `--no-watch` stops after the first.
7. **`hash`** writes `site/.well-known/orivon.json`'s `assets[]` and `site/.well-known/orivon-ddoc.json`, and prints the bundle hash: `Bundle sha256:<64 hex> · <n> files · <bytes> bytes`. Run it after every edit to a file under `site/`.
8. **`pack`** writes `out/<package>-<version>.car`, `out/pack.json`, and prints the CID and `pkg-hash` (the same bundle hash the Store lists). It refuses to pack a folder `hash` has not declared.
9. **`listing`** writes `out/listing.draft.json`, the fields of the Store's publish page, and says whether the Store's own reader accepts it. Fill `listing.git` and the rest in `orivon-sdk.json` first ([publishing.md](publishing.md)).

Every command's flags, writes and exit codes are in [cli.md](cli.md).

## Loading the folder in Orivon

An Orivon that has Unpacked integrations loads a folder on your computer through the install every site gets. The Orivon this SDK version is synced to has none: `orivon-sdk dev` says so, and prints the from-source steps in its place (next section). Where the setting exists:

1. In Orivon, open Settings > Developer and turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations, press `Add folder...` and choose your `site/` folder.
3. The card shows a line `Bundle sha256:...`. It must equal the hash `dev` or `hash` printed. If it does not, run `hash`, then press Reload.
4. After each edit, run `hash` (or leave `dev` running), then press Reload on the card.

The browser asks its normal install question, runs the same checks as for a site, and runs your page from the pinned copy. A failure reads as the browser writes it, and reaches `orivon://report`: [debugging.md](debugging.md). A code you define yourself must end in the host the card shows while the folder is loaded, and changes once when you publish: [types-and-codes.md](types-and-codes.md).

## When your Orivon has no Unpacked integrations

`orivon-sdk dev --recipe` prints a `recipe.json` for Orivon's ports tool (`dev --recipe > recipe.json` keeps it alone) and the three steps: clone the public Orivon repository and run `npm ci`; save the recipe in a clone of the public ports repository and run its `run` command; start Orivon from source with `ORIVON_ETH_NAMES_FILE` set to the ports clone's `out/names.json`, and open `<id>.eth`. The steps are printed with the addresses of both repositories, and are the same for any template.

## Next

[manifest.md](manifest.md) for the fields you edit, [hosting.md](hosting.md) for what runs where, [testing.md](testing.md), [publishing.md](publishing.md), [getting-judged.md](getting-judged.md).
