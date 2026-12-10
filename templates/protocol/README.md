# {{name}}

A protocol for Orivon: it serves the pages of `{{scheme}}://<name>/<path>` addresses from a table you edit, in a hidden page the
browser calls when the person opens one. The package is `{{package}}`. Plain JavaScript, no build step.

## What to edit

| File | What it holds |
|---|---|
| `site/pages.js` | the table: each name under `{{scheme}}://`, and its pages by path |
| `site/protocol.js` | the three functions of `PROTOCOL_0_1`: `canonical`, `mount` and `read` |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `schemes`, `loadingScreen`, `net` and `onTheFly` |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/protocol.test.ts` | the assertions about your table |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does.

## How the three functions fit

- `canonical(scheme, name)` gives the one spelling of a name, so one site has one origin; a text that is not a name of the scheme is
  answered with a `refusal` in words a person can read, never thrown.
- `mount(scheme, name, partition)` fixes what one page load reads and answers a `mountId`, or a `problem` (`not-found`,
  `unavailable`, `unsupported` or `refused`) with a `detail`. A name that does not exist is a `not-found` answer.
- `read(mountId, path, query, offset, length)` answers the status, the headers, the size when known, the bytes from `offset` (at most
  `length`, and 1 MiB at most) and whether they end the body. A scheme this protocol does not serve and a `mountId` it did not make
  are refused `invalid`.

The browser sets the security headers itself, takes only an allowed list of headers and statuses from the answer, and checks every
answer's shape, bounds and consistency. A request carries nothing about the person.

## Reaching further than a table

A real protocol fetches its pages from somewhere. Two ways, each declared in the manifest so the person sees it when installing:

- **Servers of your own, in `net`.** Each entry is `{ "server": "host:port", "optional": true, "why": "..." }`. The integration
  reaches that server over `https`, its name checked against its certificate, and no other: `host.net.connectSecure({ host, port })` on
  the host `defineIntegration` returns. This template declares `"net": []`, so it reaches nothing; leave the field out and its sockets
  reach any public server, which suits a protocol whose peers cannot be listed.
- **Codes, in `uses`.** Each entry is `{ "code": "IPFS_0_1", "why": "..." }`, and `context.use('IPFS_0_1')` returns the code's
  functions or `null`. The person grants each one at install.

`followsNames: true` makes `{{scheme}}://vitalik.eth` open that name's own site without asking this integration. `loadingScreen` is the
`title` and `detail` of the screen over the tab while one of your pages loads. The `title` is always shown. The `detail` shows only in the plain
screen the tab starts with, before the browser has reported the steps of the load: the steps screen that replaces it (Name, Content, Page) shows
the `title`, the steps and the line your page gives through `progress`, and never the `detail`.

## The commands

```
orivon-sdk check      # the manifest as the browser reads it
orivon-sdk test       # the official vectors of PROTOCOL_0_1, run through the browser's own host
orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
orivon-sdk hash       # after an edit to anything under site/
orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`test/protocol.test.ts` runs with vitest and the SDK's test host. Set it up in this order:

1. `npm install --save-dev vitest`.
2. Link the SDK's package, which is not on npm yet: in a clone of the SDK run `npm install` and `npm link --workspace @orivon/integration`, then in your project run `npm link @orivon/integration`. Once it is on npm, `npm install --save-dev @orivon/integration` replaces this step.
3. `npx vitest run`.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`. An editor or `tsc` reads the linked package's TypeScript sources, so a `tsconfig.json` of yours needs `"allowImportingTsExtensions": true` (with `"noEmit": true`); vitest needs no such setting.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

Open `{{scheme}}://hello`. The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints; after an
edit, run `orivon-sdk hash` and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template protocol` asks `package`, `name` and `scheme`. Each is also a flag (`--scheme pages`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
