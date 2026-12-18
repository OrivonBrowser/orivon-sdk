# {{name}}

A search engine for Orivon's address bar. The package is `{{package}}`. It is data only: no page, no code, nothing to run. The manifest holds two
addresses, and the browser does the rest.

## What to edit

| File | What it holds |
|---|---|
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `url`, `suggest` and, if you want it, `onTheFly` |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/search.test.ts` | the checks that both addresses keep to the rules below |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does. The addresses are answers to the
prompts of `init`, and they are only placeholders until you replace them with your engine's.

## What the browser does with it

- **`url`** is the address of a search. The text a person typed replaces `%s`, written as a search form sends it (a space is `+`), and the
  browser opens the result in a tab. `%s` stands once, and never in the host: what a person types must not choose which server is
  contacted. The address is `https`, or the scheme of an address Orivon opens that the browser does not keep for itself (`http://` is not one),
  with a host, no user name or password, and at most 2048 characters. The install refuses an engine whose address breaks one of these.
- **`suggest`** is optional: the address that returns suggestions for the text typed so far, `%s` standing where the text goes. It is `https`.
  The browser asks it only for the engine the person made their default and only when they turned suggestions on, never in a private
  window, and what is typed leaves the computer to this server before the person presses Enter, which is why the field is optional.
  The request carries no cookie and no referrer, follows no redirect, gives up after 1.5 seconds and reads at most 64 KB. The answer is JSON in
  the OpenSearch shape, `["typed text", ["suggestion", "another"]]`, or a list of objects holding `phrase` or `value`; at most four are shown,
  without the text itself. `init` wrote an address here: delete the `suggest` line if your engine has none. The host must be public: the
  browser never asks an address on this computer (`localhost`, `127.0.0.1`) or a private one, so Settings says the engine "does not offer
  suggestions" while `suggest` points at one.

The person chooses which engine is the default for the address bar, and a search goes to the default engine alone. An installed engine is a
Web2 engine: Settings > Search lists it as "Web2 search engine" with a "Make default" button. The address bar starts in Web3 mode, which
searches Orivon's own Web3 engines, so a typed query reaches your engine with the address bar on Web2.

The engine learns every search made through it, and the address the request came from. Say in your README who runs it and what it keeps.

## The commands

```
npx orivon-sdk check      # the manifest as the browser reads it
npx orivon-sdk test       # a data integration has nothing to run: it says so
npx orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
npx orivon-sdk hash       # after an edit to anything under site/
npx orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
npx orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`orivon-sdk check` holds both addresses to the browser's rules (`%s` once in `url`, `suggest` https) and warns while either is still an `example.com`
address. `test/search.test.ts` reads them as well and runs with vitest alone: `npm install --save-dev vitest`, then `npx vitest run`. The
project's `package.json` holds `"type": "module"`: keep it.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints. After an edit, run `orivon-sdk hash`
and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template search` asks `package`, `name`, `url` and `suggest`. Each is also a flag (`--suggest "https://find.example.org/hint?q=%s"`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
