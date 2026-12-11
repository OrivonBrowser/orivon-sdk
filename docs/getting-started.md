# Getting started

For a developer who has never written an Orivon integration: an empty folder to a draft Store listing, in about fifteen minutes.

| Step | Command | What you get |
|---|---|---|
| 0 | `orivon-sdk doctor` | What your computer is missing |
| 1 | `orivon-sdk init` | A working project, from a template |
| 2 | edit `site/` | Your integration |
| 3 | `orivon-sdk check` | The manifest, read as the browser reads it |
| 4 | `orivon-sdk test` | The official test vectors, run in Node |
| 5 | `orivon-sdk dev` | Your folder live in Orivon, re-hashed after every edit |
| 6 | `orivon-sdk pack` | The bundle as a CAR file, its CID and its package hash |
| 7 | `orivon-sdk listing` | A Store listing draft, checked by the Store's own reader |

## Before you start

- **Node 22.18 or newer**, git and an editor. `orivon-sdk doctor` checks them. On an older Node every command prints one line, `orivon-sdk needs Node 22.18.0 or newer; this is Node <yours>.`, and exits 1.
- **The command line.** Until the packages are on npm, link it from a clone of this repository: `npm ci`, then
  `npm link --workspace @orivon/sdk`. Node runs the TypeScript sources directly; nothing is built.
- **Orivon**, only for step 5. Until the release, that is the pre-release Orivon: [PRE-RELEASE.md](../PRE-RELEASE.md).
- **No wallet, domain, account or node** until you publish ([publishing.md](publishing.md)).

## 1. Write a project

```bash
orivon-sdk init my-names --template name-resolution --package com.acme.names --name "Acme names" --namespace .acme
cd my-names
```

`init` asks for whatever the flags leave out (package name, display name, namespace, code), then writes. Give each project its own package name: it becomes the manifest's `id`, and Orivon lets only the first folder or site that adds a name hold it ([testing.md](testing.md#try-it-in-orivon)). Left out, it is `com.acme.` and the folder's name, here `com.acme.my-names`: give your own for a project you publish.

```
my-names/
  orivon.json                     the project file
  package.json                    "type": "module", which Node and vitest read the scripts by
  site/                           the integration itself: this folder is what ships
    .well-known/orivon.json       the manifest
    .well-known/orivon-ddoc.json  the hash of every file, written by hash
    index.html                    loads the scripts below
    resolver.js, names.js         your code
    icon.svg
    vendor/orivon-integration.js  the page runtime
  test/resolver.test.ts
  README.md, LICENSE, .gitignore
```

It ends by running `hash` and printing the next three commands. The other templates: [templates.md](templates.md).

## 2. Edit

Change `site/resolver.js` and `site/names.js`. The manifest's fields are in [manifest.md](manifest.md).

## 3. Check

`orivon-sdk check` reads the manifest as the browser's loader does. It prints each problem, warning or hint, then a
summary:

```
1 integration · name-resolution · NAMES_0_3 · 0 problems, 0 warnings
```

Its last line is a reminder: the browser's install plan runs more checks, and loading the folder (step 5) shows their
verdict.

## 4. Test

`orivon-sdk test` runs the official vectors of each code your page declares, in Node, through the browser's own rules.
A failure prints the line the browser would log. More in [testing.md](testing.md).

## 5. Load it in Orivon

`orivon-sdk dev` writes `assets[]`, the module hashes and the ddoc where they are stale, names each file it wrote, and prints the bundle hash with the steps below (`orivon-sdk hash` prints the same hash followed by the number of files and bytes it covers):

```
wrote site/.well-known/orivon-ddoc.json
Bundle sha256:<64 hex>
In Orivon: Settings > Developer, turn on "Unpacked integrations" (once).
Then Integrations > Unpacked > Add folder... and choose <the absolute path of site/>.
The card's line "Bundle sha256:..." must show the hash above; after an edit here, press Reload there.
A code you define yourself must end in @ the host the card shows while the folder is loaded; set it to your site's host before you publish.
Watching <the absolute path of site/>; press Ctrl-C to stop.
```

It keeps watching `site/` and prints a new `Bundle` line after each edit; `--no-watch` stops after the first. Then, in
Orivon:

1. **Settings > Developer:** turn on "Unpacked integrations" (once).
2. **Integrations > Unpacked:** press `Add folder...` and choose your `site/` folder.
3. **Compare the hashes.** The card shows a `Bundle sha256:...` line. It must equal the one `dev` printed; if it does
   not, run `orivon-sdk hash`, then press Reload.
4. **After each edit**, with `dev` running, press Reload on the card. It says "Reloading..." while it works. When the folder now declares entries it did not, or dropped some, Reload asks to add the new ones, asks before removing the others, and the card then says "Added <names>.", "Updated <names>." or "Removed <names>.".

The browser asks its normal install question, runs the checks it runs for any site, and runs your page from the pinned
copy. Errors read as the browser writes them, and reach `orivon://report`: [debugging.md](debugging.md).

A second folder with the package name of one already added is refused, and its card says "<its host> cannot add the package
<id>: <the first host> added a package of that name to this browser first, and only it may add to it or update it. Remove that
package to free the name." Give each folder its own `--package`, or press Remove on the first card.

A code you define yourself must end in the host the card shows while the folder is loaded, and you write your own host
when you publish: [own-codes.md](own-codes.md).

## 6. Pack

`orivon-sdk hash` declares the bundle (`assets[]` and each module's `hash` in the manifest, and the ddoc) and prints its hash; `dev` has already
done it. Run it after every edit to a file under `site/` when `dev` is not running.

`orivon-sdk pack` writes `.orivon/<package>-<version>.car` and `.orivon/pack.json`, and prints the CID and the `pkg-hash`, the
bundle hash the Store lists. It refuses a folder `hash` has not declared.

## 7. Draft the listing

Fill `listing` in `orivon.json` first: `git`, `title`, `description` and the rest ([publishing.md](publishing.md)).
Then `orivon-sdk listing` writes `.orivon/listing.draft.json`, the fields of the Store's publish page, and says whether the
Store's own reader accepts it.

Every command's flags, writes and exit codes are in [cli.md](cli.md).

## If your Orivon cannot load a folder

An Orivon with no Unpacked integrations runs a folder another way. `orivon-sdk dev --recipe` prints a `recipe.json` for
Orivon's ports tool (`dev --recipe > recipe.json` keeps it alone) and four steps, with both repositories' addresses:

1. Clone the public Orivon repository and run `npm ci`.
2. In a clone of the public ports repository, save the recipe as `apps/<id>/recipe.json`, copy your site folder to
   `apps/<id>/site/` (a copy, never a link: the ports tool writes into that folder), and run its `run` command.
3. Start Orivon from source with `ORIVON_ETH_NAMES_FILE` set to the ports clone's `out/names.json`, and open `<id>.eth`.
4. After an edit, copy the site folder again and run the command of step 2 again.

The steps are the same for every template. `dev` prints them in place of the Unpacked steps when the Orivon it targets
cannot load a folder ([versioning.md](versioning.md)).

The recipe is one JSON object. It holds `id` (the package name's last label), `name` (the manifest's), a free `port` from 8900 to 8999, `eth` (`<id>.eth`), `"site": "site"`, `"manifest": "site/.well-known/orivon.json"`, and `entry` when the manifest's is not `index.html`.

What to expect: the released Orivon serves the folder at `<id>.eth` as a plain website. `index.html`, `resolver.js` and `names.js` load, and nothing runs your integration: no resolver answers a name of your namespace and no code is provided. It shows your pages, not your integration, so test the integration with `orivon-sdk test`. Orivon reads `ORIVON_ETH_NAMES_FILE` only when it is started with `ORIVON_DEV_ORIGINS=1`, which `npm run dev` sets: set it yourself in any other launch.

## Next

| Read | When |
|---|---|
| [The manifest](manifest.md) | You change a field |
| [Hosting](hosting.md) | You choose between a page, a component and data |
| [Testing](testing.md) | A vector fails |
| [Publishing](publishing.md) | You are ready to list |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/8b0685c938069ca14d30b4f4b4adc0d2e0024bfd/docs/architecture/integrations.md), the rules these pages follow.

---

[All docs](../README.md#documentation) · Next: [Templates ->](templates.md)
