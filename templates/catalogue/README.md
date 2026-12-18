# {{name}}

A catalogue for Orivon: a feed of integrations the browser may offer when a site asks for something nothing it has installed provides.
The package is `{{package}}`. It is data only: no page, no code, nothing to run. The feed is `site/catalogue.json`, and the manifest names it
by content address.

## What to edit

| File | What it holds |
|---|---|
| `site/catalogue.json` | the feed: its name, and the entries it suggests |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `feed` and, if you want it, `onTheFly` |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/catalogue.test.ts` | the checks that the feed keeps to the format |

The two entries here are samples about made-up names: replace them. Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone:
`orivon-sdk hash` writes them. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does.

## The feed

One JSON file of at most 1 MiB, `"format": "orivon-catalogue/1"`, with a `name` (1 to 80 characters) and up to 2000 `entries`. An entry is:

| Field | Meaning |
|---|---|
| `address` | required: the site that offers the integration, as an ENS name (`names.acme.eth`) or `ipfs://<cid>` |
| `name` | required: 1 to 80 characters, one line |
| `summary` | at most 280 characters, one line |
| `provides` | what the entry answers, each list at most 16 values: `codes` (`BTC_NET_0_1`), `recordTypes` (`magnet`), `namespaces` (`.sol`) and `types` (`network-node`) |

There is no field for payment, a rank or an icon: a reader copies only these fields, so another one carries nothing a match can see.
An entry with an address already listed is left out, and the rest of the feed stays. The sheet that offers entries lists at most five, in
the person's order of catalogues and each feed's own order, the higher Web3 Score level first within one catalogue. A match is made on
this computer, so a catalogue never learns what a person needed or which site asked. An entry at `ipfs://<cid>` is matched but not
offered in the sheet in this version of Orivon, so list sites by ENS name.

## The feed's address is its content address

`feed` is `ipfs://<cid>`, where the CID is the one of `catalogue.json` itself. A name, an IPNS key or a web address is refused, because each
can be made to say something else tomorrow: what a person added is what they get, until they add something else. The install reads the
file through a verifier that checks every block against the CID.

So the value in the manifest follows the file. After every edit to `site/catalogue.json`:

```
ipfs add --cid-version 1 site/catalogue.json    # prints the CID, and keeps the file pinned in your node
```

Put `ipfs://` and that CID in `feed`, then run `orivon-sdk hash`. The CID this template starts with is the one of the sample feed as
it came. A new feed is a new version of the package: a row that names another CID is another file. Keep every feed you have published
pinned where it stays reachable, since the browser fetches it again from the network.

## The commands

```
npx orivon-sdk check      # the manifest as the browser reads it
npx orivon-sdk test       # a data integration has nothing to run: it says so
npx orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
npx orivon-sdk hash       # after an edit to anything under site/
npx orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
npx orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`orivon-sdk check` holds `feed` to `ipfs://` and a content identifier, as the install does, and warns when it is the identifier of none of the
feed files in `site/` (an edit to `catalogue.json` that left `feed` as it was). `test/catalogue.test.ts` reads the feed itself and runs with vitest
alone: `npm install --save-dev vitest`, then `npx vitest run`. The project's `package.json` holds `"type": "module"`: keep it.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The install reads the feed at `feed` and refuses the catalogue when it is not at that content identifier or does not
answer as a catalogue, so pin `catalogue.json` first. The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields. A catalogue is additive: turning it on adds suggestions and never replaces what
answers a trust decision.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template catalogue` asks `package` and `name`. Each is also a flag (`--name "My name"`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
