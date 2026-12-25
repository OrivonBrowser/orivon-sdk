# {{name}}

A Web3site for Orivon with no build step: one page, one stylesheet and one script, and a note the page saves in the site's own
private storage. Its id is `{{id}}`. Plain JavaScript, small enough to read in five minutes.

## What each file is

| File | What it holds |
|---|---|
| `site/index.html` | the page: the link to the manifest, the two tags and the text of the visitor page, one stylesheet and one module script, and no inline script or style |
| `site/app.js` | what the page does: what it is to Orivon, the permissions it holds, and the one button that asks for private storage and saves the note in it |
| `site/style.css` | the look of the page |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, `entry`, and `capabilities`, which holds `fs` only, since that is all the button asks for |
| `site/vendor/orivon-site.js` | the runtime of `orivon-site`, copied in by `init` and never edited; `orivon-sdk doctor` says when it differs from the SDK's own |
| `site/orivon-gate/` | the visitor page of `orivon-site`, seven files copied in by `init` and never edited; `orivon-sdk doctor` says when one differs from the SDK's own; beside them `site-icon.svg` and `site-background.svg`, copies of the pictures `gate` in `orivon.json` names, which the tag in `index.html` names too |
| `test/app.test.js` | the test of `app.js` against a fake `window.orivon` |
| `orivon.json` | the project file: where the site is (`site`) |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them.

## Why the page has no inline script

A site Orivon has registered is served under a policy that runs no inline script, no inline style and no `on...=` attribute. So
`index.html` only links `app.js` and `style.css`, and `app.js` reaches the elements by their `id`. Keep to that as the page grows.

## What a visitor without Orivon sees

`site/index.html` starts with the visitor page: two script tags, the second carrying its settings (mode `page`, and no address yet), and a `<noscript>` text, which tell a visitor in another browser what this site needs. The second tag also names the site: its title, description, icon and background picture (`data-title`, `data-description`, `data-icon`, `data-background`), the values `gate` in `orivon.json` holds, the pictures copied from `.orivon/visitor-page/` into `site/orivon-gate/`. A site with no build step takes a change of them in both places, and `orivon-sdk check` hints at a tag that lacks one. Add `data-address="yourname.eth"` to the second tag, a `.eth` name, `ipfs://<name>` or `ipns://<name>` that Orivon opens the site at; `data-mode="card"` lets the site run with a card in a corner, and `data-mode="off"` shows nothing.
A page you add takes the same two tags, with `../` before `orivon-gate` for each folder it stands in. To drop the visitor page, remove the tags, the text and `site/orivon-gate/`, and put `"gate": "off"` in `orivon.json`, or `orivon-sdk check` hints at every page.

## Open it in Orivon from this computer

Serve the `site` folder with any static file server. This one needs no install and answers on this computer only:

```
python3 -m http.server 4780 --bind 127.0.0.1 --directory site
```

Then open `http://127.0.0.1:4780/` in Orivon. The page links its manifest, so Orivon asks once whether the site may use what the
manifest declares, private storage, and lets it until Orivon closes. `orivon-sdk dev` prints this command and this address. Press
"Save the note", reload the page, and the note is still there. A permission can be changed in Settings, Web3sites. Opened in
another browser, the page says it is a Web3site and to open it in Orivon.

## What the page does

- `siteState()` says which of four things the page is: `absent` (no Orivon), `unregistered` (Orivon does not know the page as a
  site), `refused` (Orivon will not speak for it) or `registered`. `app.js` shows a sentence for each of the first three.
- `grants.subscribe` keeps the line "This site may use: ..." current, so a permission changed in Settings shows at once.
- The button calls `grants.request({ capability: 'fs' })` when the site does not hold private storage yet, then writes
  `note.txt` with `orivon.fs.writeFile`. A refused request is said, and so is a failure, in the words of `explain(error)`.
- On load, a site that holds private storage reads `note.txt` back with `orivon.fs.readFile`.

## Add a capability

1. Declare it in the manifest's `capabilities`, under its key: for example `"secrets": {}`. `orivon-sdk check` refuses a key the
   targeted Orivon does not read.
2. Run `orivon-sdk hash`.
3. In `app.js`, ask for it when the person presses a button that needs it: `await grants.request({ capability: 'secrets' })` is
   `orivon.app.requestGrant` followed by a fresh read of the grants, and answers true or false. The call after it uses
   `orivon.secrets`. Catch what it throws and show `explain(error).words`.

`docs/manifest.md` in your clone of the SDK says which fields a manifest holds.

## The commands

```
npx orivon-sdk check      # the manifest and the files, as the browser reads them, and the capability keys
npx orivon-sdk test       # says this site has no integration to test; the test of app.js is run by vitest, below
npx orivon-sdk dev        # says how to serve this folder and open it in Orivon
npx orivon-sdk hash       # after an edit to anything under site/: writes assets[] and the ddoc, prints the bundle hash
npx orivon-sdk pack       # .orivon/{{id}}-<version>.car, the CID and the package hash
```

`check` warns about a file `assets[]` lacks, and `pack` refuses a folder `hash` has not declared as it stands. The Store lists
integrations, so `orivon-sdk listing` has nothing to draft for a site: a Web3site is published as the folder `pack` writes, at the
`ipfs://` address of the CID it prints, and keeping that address served is your own job.

`test/app.test.js` runs with vitest and the fake `window.orivon` of `orivon-site/testing`. Set it up in this order:

1. `npm install --save-dev vitest`.
2. `npm install --save-dev orivon-site`.
3. `npx vitest run`.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`.

## Another project from this template

`orivon-sdk init <dir> --template site` asks `id` and `name`. Each is also a flag (`--id my-shop`) that skips its question, and
`--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence to the one you choose.
