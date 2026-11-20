# {{name}}

A tunnel for Orivon: a hidden page that carries the browser's own TCP connections when the person routes traffic through it. The
package is `{{package}}`. Plain JavaScript, no build step.

As it comes, the tunnel relays each connection straight to its target through a socket of its own (`host.net.connect`), which changes
nothing about the route. A real tunnel connects to its own entry point and speaks that tunnel's protocol first (a SOCKS5 or HTTP CONNECT
handshake, a circuit), then returns the streams. That change is the one thing to make.

## What to edit

| File | What it holds |
|---|---|
| `site/relay.js` | the opener: what happens for each connection the browser routes through the tunnel |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `kinds` and, if you want it, `onTheFly` |
| `orivon-sdk.json` | the fields of the Store listing only you can write: `listing.git` first, then `description` and the rest |
| `test/relay.test.ts` | the assertions about the opener, with a scripted `net` |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited. The manifest's optional `package` block is a field the next Orivon reads: the Orivon this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target reads it.

## The opener

`provideTunnel(async (target) => ...)` registers one function. The browser calls it for each connection it routes through the tunnel,
with `{ host, port, isolation }`, and it returns `{ readable, writable }`: the bytes of that one connection, as `Uint8Array` streams.
`isolation` is a token that stays the same for one identity the browser keeps apart (a site, a profile, a temporary session) and differs
between identities; it names no origin, and the browser does not check that the tunnel uses it. `kinds` is `["tcp"]`: the opener carries
TCP, and `check` refuses a tunnel that does not list it.

`host.net` is present only for an integration of a type that reaches the network and holds that reach. It has `connect`, `connectSecure`
and `lookup`, with the checks and errors of `orivon.net`, and the person's own route for the integration lies beneath it.

## What a tunnel is trusted with

A tunnel sees where the person goes: the host and port of every connection routed through it, when each is made and how much it
carries. It carries the bytes of each connection, so what it can read of them is whatever the connection leaves readable. It cannot
tell which site asked, and it is given no cookie, account or setting of the browser. The browser routes only what the person chose to
send through a tunnel, and a tunnel that is installed and not chosen carries nothing. Write the README of your own tunnel with that in
mind: say who runs the entry point, what it logs and what it keeps. The opener here writes nothing about a destination to the log, and
yours should not either, because the log is relayed to reports other people read.

## The commands

```
orivon-sdk check      # the manifest as the browser reads it
orivon-sdk test       # a tunnel provides no code: it says the page loads and has nothing to test
orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
orivon-sdk hash       # after an edit to anything under site/
orivon-sdk pack       # out/{{package}}-<version>.car, the CID and the pkg-hash
orivon-sdk listing    # out/listing.draft.json, judged by the Store's own reader
```

`test/relay.test.ts` runs with vitest and the SDK's test host, which hands the page a `net` you script. Set it up in this order:

1. `npm install --save-dev vitest`.
2. Link the SDK's package, which is not on npm yet: in a clone of the SDK run `npm install` and `npm link --workspace @orivon/integration`, then in your project run `npm link @orivon/integration`. Once it is on npm, `npm install --save-dev @orivon/integration` replaces this step.
3. `npx vitest run`.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`. An editor or `tsc` reads the linked package's TypeScript sources, so a `tsconfig.json` of yours needs `"allowImportingTsExtensions": true` (with `"noEmit": true`); vitest needs no such setting.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints. After an edit, run `orivon-sdk hash`
and press Reload there. Making it carry something is the person's choice, in the browser's settings for tunnels.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields.

Besides the draft, the Store's publish page asks three things of you, and [the publishing page](https://github.com/Sp3rick/orivon-sdk/blob/main/docs/publishing.md) explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template tunnel` asks `package` and `name`. Each is also a flag (`--name "My name"`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
