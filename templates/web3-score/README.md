# {{name}}

A Web3 Score provider for Orivon: it publishes judged levels for sites, and the browser reads them. The package is `{{package}}`. It is
data only: no page, no code, nothing to run. The files of the format are in `site/score/`, and the manifest says where they are published.

## What to edit

| File | What it holds |
|---|---|
| `site/score/provider.json` | the provider's description: its name, and `bucketHexChars` (1 or 2) |
| `site/score/website/<bucket>.json` | the verdicts about websites, each filed in the bucket its identifier hashes to |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, the entry's `id`, `name`, `address` and `outputs`, and, if you want it, `onTheFly` |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/score.test.ts` | the checks that each file keeps to the format |

The two verdicts here are samples about made-up identifiers: replace them. Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone:
`orivon-sdk hash` writes them. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does.

## How the folder is laid out

A client fetches `P/provider.json` and then `P/<subject>/<bucket>.json`, where `P` is the address. `<subject>` is `website`, `operation`,
`connection` or `integration`; `<bucket>` is the first `bucketHexChars` characters of the lower-case hex SHA-256 of the identifier's
UTF-8 bytes, the whole identifier included, its `sha256:` prefix too. A bucket holds every verdict whose identifier falls in it, in
`entries`. The client finds its identifier there itself, so the provider learns only the bucket. No bucket file, or an
empty `entries`, both mean "no score"; any other failure means "this provider did not answer".

An identifier is `<type>:<value>`: `sha256:<bundle hash>` for a website with a declared bundle, `cid:<cid>` for IPFS content,
`integration:<hash>#<declaration id>` for an installed integration, and others. Each verdict has an `id`, a `name`, `evaluated`
(`YYYY-MM-DD`), a `trustlessity` of `level` and `privacy`, and optionally `summary`, `evidence`, `warnings`, `security` and `names`. The
scale of each subject, what each level means and the identifier types are in Orivon's page on Web3 Score providers. `orivon-sdk check` reads
the place of each verdict: the bucket is the first `bucketHexChars` hexadecimal characters of the SHA-256 of the whole `id`, `sha256:` included,
and a verdict in another bucket's file is a problem that names the file it belongs in. `test/score.test.ts` holds the files to the other parts
that are easy to get wrong.

A verdict is not the level a person sees. The page shows the lower of the verdict and the rating of whatever loaded the site: the name resolver
that chose the record and the source that fetched the content. Something no provider has rated lends Level 2, so a judged Level 4 can show as
"Capped at Level 2: loaded through <sources>, which are not rated by any Web3 Score provider." on the site's Web3 Score page. Rating those
sources is the providers' job, not a field of your files.

`outputs` in the manifest lists the kinds of verdict the provider gives (`["website"]` here). Leave it out and every kind the format defines
is expected, and the install reads one bucket of each. An integration is rated on the `integration` subject, so a provider that
publishes none leaves every third-party integration unrated.

## Where to publish it

`address` is where the files are published: an `https` address, an `ipfs://` address or an ENS name. The browser asks `address/provider.json`
and, when that is not there, `address/score/provider.json`, so the folder is named `score`, and an ENS name that points at a site holding
`score/` works as it is. The default answer to the prompt is a placeholder, and `orivon-sdk check` warns while `address` is one: replace it.

- An ENS name keeps `address` the same when the verdicts change; you update the name's content instead.
- An `ipfs://` address is the folder's own CID, so it changes with every edit and so does the manifest.
- Orivon asks the provider to answer when the integration is installed, and refuses it when `provider.json` is not at `address` within
  15 seconds. Publish `site/score/` before you load the folder, or the install question never opens.

## The commands

```
npx orivon-sdk check      # the manifest as the browser reads it
npx orivon-sdk test       # a data integration has nothing to run: it says so
npx orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
npx orivon-sdk hash       # after an edit to anything under site/
npx orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
npx orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`test/score.test.ts` runs with vitest alone: `npm install --save-dev vitest`, then `npx vitest run`. The project's `package.json` holds `"type": "module"`: keep it.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

Publish `site/score/` at `address` first (see above), or the install question never opens. The card shows the bundle hash, which must equal the one
`orivon-sdk dev` prints. After an edit, run `orivon-sdk hash` and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields. Providers are ordered: the person decides which are on and in what
order, and a verdict is only as good as the evidence behind it.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template web3-score` asks `package`, `name` and `address`. Each is also a flag (`--address scores.example.eth`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
