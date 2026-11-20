---
name: orivon-integration
description: Use when writing, testing or publishing an Orivon integration (one entry of `integrations[]` in a site's `/.well-known/orivon.json`: a name resolver, protocol, tunnel, network node, Web3 Score source, catalogue, search engine or WebAssembly component), when running `orivon-sdk` (init, check, test, dev, hash, pack, listing, doctor), when editing an integration manifest or a page that calls `defineIntegration` or `window.orivonIntegration.provide`, when a `check` or `test` failure or an install refusal has to be read, and when preparing a Store listing.
---

# Writing an Orivon integration

An integration is a hidden page, a WebAssembly component or plain data that the browser runs for every other page. `orivon-sdk` scaffolds, checks, tests, hashes and packs it; the Orivon Store lists it. What follows holds for the Orivon this SDK version is synced to (`SOURCE.json`).

## The programming model

One object per code, one function per function of the code. `context` comes first, then the code's arguments. Return the result shape or `throw refuse(code, message)`.

```js
import { defineIntegration, refuse, progress } from './vendor/orivon-integration.js'
const NAME = /^[a-z0-9-]{1,63}\.acme$/
defineIntegration({
  NAMES_0_3: {
    async resolve (context, name) {
      if (!NAME.test(name)) throw refuse('invalid', 'not a .acme name')
      progress(context, `Looking up ${name}`)
      return { ownerDefault: null, records: [], provenance: { by: 'Acme names', proven: false } }
    }
  }
}, { id: 'names' })
```

- `refuse` codes are `invalid`, `unavailable`, `limit`, `denied`, `timeout`. A thrown anything else is `unavailable`.
- `context.use(code)` asks another code on behalf of the call, and answers a handle or `null`. List each code in the entry's `uses`, with a `why`, and ask the narrowest profile: a row cannot narrow a group, so a resolver that only reads a chain asks `ETH_NET_0_1_READONLY`, never `ETH_NET_0_1`, which also asks the person to allow sending transactions.
- `log.warn` and `log.error` are the only logs the browser relays; `progress` is shown on the loading screen, never logged.
- The helper is optional: `window.orivonIntegration.provide(code, impl)` works bare.

## The commands

Run them in the project folder, in this order: `orivon-sdk check`, `test`, `hash`, `pack`, `listing`. `dev` keeps the hash fresh and says how to load the folder in Orivon. `doctor` checks the machine. Read a failure's words, and fix the cause: [traps.md](traps.md).

## The rules that bite

1. `hash` after every edit under `site/`. `check` only warns of a new file missing from `assets[]` and never reads the ddoc; `hash --check` and `pack` refuse a stale one.
2. A code is provided only if the entry declares it; a code of your own is `CODE@host`, and the host is the site's own.
3. A result is checked against the Standard before the asker sees it. The test host does not check it: assert it.
4. A reserved name is refused: namespaces such as `.test`, `.example`, `.localhost`, `.invalid`, `.orivon`; schemes the browser uses.
5. Never edit `site/vendor/orivon-integration.js`, `assets[]` or the ddoc by hand.
6. A page has no network. Reach servers through `net` (types that reach the network only) and everything else through codes.
7. Never invent a Store address, a fee or a verdict. The wallet, the Orivon ID name and the Store page are the person's.
8. Say which Orivon a statement holds for: copy the Orivon row of `orivon-sdk doctor`, never type a commit from memory.

## Read next

| For | Page |
|---|---|
| Choosing a type and filling its decisions | [new-integration.md](new-integration.md) |
| Testing before the browser | [testing.md](testing.md) |
| The human steps to a Store listing | [publishing.md](publishing.md) |
| The refusals and mistakes seen so far | [traps.md](traps.md) |
| The long form | The `docs/` folder of your clone of the SDK: `docs/getting-started.md`, `manifest.md`, `name-resolvers.md`, `own-codes.md`, `hosting.md`, `debugging.md` |
