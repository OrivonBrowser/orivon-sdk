# Hosting

For a developer deciding how an integration runs, this page describes the three hostings (page, component and data), what each is handed, and what each cannot do.

The normative description is Orivon's [integration hosting page](https://github.com/OrivonBrowser/orivon-mvp/blob/389060ba561628c69193938436fd8c4dd0a0ecdf/docs/architecture/integration-hosting.md); the types are the `Integration` interfaces of `@orivon/contracts`. Everything here holds for the Orivon this SDK version is synced to. Which hostings a type has, and which the browser runs, are in [types-and-codes.md](types-and-codes.md).

## What is common

One sealed, hidden host exists for each hosted declaration: an offscreen view that is never attached to a window, in a session of its own, so two integrations of one site share no storage or message channel. The browser starts a host when something asks for it and puts it to sleep after ten minutes without a call, and at most four hosts are live at once; a fifth puts the least recently used to sleep. An integration the person gave `background` runs from the browser's start. Removing an integration clears everything its host stored.

A host serves only the integration's own bundle, read-only, at the hash the person accepted. A request to any other origin, a WebSocket, a popup, a dialog, a download, a permission and a device are all refused. Whatever the integration needs from outside comes through the channel the browser gives it: codes (`use`), and for a type that reaches the network, `net`.

Three strikes in ten minutes (a missed deadline, a result of the wrong shape) make an integration Failing, and the browser leaves it out of the order for a minute ([debugging.md](debugging.md)).

## Page

A page integration is the document of its `entry`: a hidden page with the browser's `window.orivonIntegration` in it, and in no other document. Its scripts run in order. It has no DOM to draw on; do not write to `document` for the person to see.

```js
import { defineIntegration, refuse, log, progress } from './vendor/orivon-integration.js'
defineIntegration({ NAMES_0_3: { async resolve (context, name) { /* ... */ } } }, { id: 'names' })
```

`@orivon/integration` is optional sugar: `window.orivonIntegration.provide(code, implementation)` works bare ([the package page](../packages/integration/README.md) lists every export).

- **One object per code, one function per function of the code.** `provide` takes a code once, only a code the entry declares (its `codes`, or the code its type answers), with exactly the functions the Standard defines for the groups the page answers. A second call, an undeclared code and a function the Standard does not define throw `invalid`. A call before `provide` ran is answered `unavailable`.
- **Arguments and results.** `context` comes first, then the arguments, already checked against the Standard. The result is checked against the Standard before the asker sees it: a wrong shape ends the call `invalid`. A function that throws is answered `unavailable`, so the browser walks to the next provider; `refuse(code, message)` throws one of `invalid`, `unavailable`, `limit`, `denied` or `timeout`.
- **`context`** holds `depth` (1 for a call a site or the browser made, one more for each call made inside it; past 4 the browser refuses `limit`), `deadlineAt`, `signal`, `use` and `progress`. It names neither the site nor the person.
- **Streams.** A function whose Standard declares a stream returns an async iterable, such as an async generator: each value yielded is an item, the value returned is the final value, and the browser checks each against the Standard. `context.signal` fires when the asker cancels, when the stream waits too long between items or runs too long in all. A throw before the first item is `unavailable` and the browser tries the next provider; a throw after an item ends the stream `unavailable`.
- **`use`.** `context.use(code)` asks for a code on behalf of the call being served, with the call's deadline less a hop and depth plus one. `window.orivonIntegration.use(code)` asks on the integration's own behalf, depth 1. Both answer a handle with the code's functions, or `null` when the person granted nothing or nothing provides the code. Only the codes the entry lists in `uses`, each with a `why`, can be asked, and `optional: true` lets the integration work without one.
- **`progress(detail, fraction?)`** says what the call is doing, for the loading screen: plain text cut at 100 characters, and it never throws. It is shown, never logged ([debugging.md](debugging.md)).
- **`net`** exists only on a type that reaches the network (a network node, data gathering or a tunnel, and a protocol) and only while the person holds that reach: `connect`, `connectSecure` and `lookup`, as `orivon.net` has them, under the integration's own route. A protocol's `net` list narrows its reach to the servers it names, at most eight, each with a `why` of at most 160 characters. A logic type has no way out but codes.
- **Other types.** `provideTunnel(open)` exists on a `tunnel` entry only, once; `agent` on an `ai-agent` entry only.

## Component

A component is a WebAssembly component built against the world `orivon:integration@0.1.0`, which `@orivon/contracts` carries as `wit/orivon-integration.wit`. It exports the reactor `orivon:integration/provider` (`call(code, function, args, context)` returns a value or a failure, which the browser reads as `unavailable`) and may export `orivon:integration/background`. It imports `orivon:integration/uses` (its `use`, on its own grants) and `orivon:integration/progress`. Values are the Standard's bounded types, as a table of nodes that is walked to a depth of eight and at most 65,536 nodes.

**Toolchain.** The `component-rust` template ([templates.md](templates.md)) is a working component with its build script and its jco step: start from it. `check` verifies `module`, `hash` and `export` while `test` says a component can only be tried in Orivon. To build one yourself, compile the `.wasm` with a toolchain that targets the component model (for example Rust with a WASI target), then transpile it with `jco`, as Orivon's `reactorTranspileCommand` does:

```
jco transpile logic/calc.wasm --name calc -o calc.p2 --instantiation async --async-mode jspi --no-nodejs-compat
```

The output folder sits beside the module (`logic/calc.wasm` and `logic/calc.p2/`), is part of the bundle, and `hash` is the SHA-256 of the module alone.

**The JSPI lists.** The browser answers some imports and exports with a promise, and jco must be told which: every one named in `ASYNC_IMPORTS` and `ASYNC_EXPORTS` of Orivon's [`jco-output.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/389060ba561628c69193938436fd8c4dd0a0ecdf/src/shim/wasi-p2/jco-output.ts) is asynchronous, and a function with no result stays synchronous. For the integration world they are the import `orivon:integration/uses#call` and the export `orivon:integration/provider#call`, with `orivon:integration/background#run` when the component exports it; for what the WASI imports are, they are the blocking calls of `wasi:io/poll`, `wasi:io/streams` and `wasi:filesystem/types` and the two `finish-` calls of `wasi:sockets`. The install refuses output that lowers an asynchronous import as a synchronous one.

**What a component cannot do.**

- It cannot answer a function that streams.
- It runs one call at a time in one Worker, and a call past its deadline ends the Worker: the call is `timeout` and the next starts a fresh one.
- It has no listener and no datagram socket. Glue may never name `wasi:http`, and may name `wasi:sockets` only in a type that reaches the network, which is given sockets only while the person holds that reach; a read or write moves at most 64 KiB.
- Its glue may not name a core module the site does not publish. The install runs the vectors of its codes in a host of its own, with no network, before the person is asked.
- It cannot be tried in Node: `orivon-sdk test` has no host for it. Load it in Orivon as an unpacked integration ([getting-started.md](getting-started.md)).

## Data

A data integration has no running code; the browser reads what the entry names. Where each type keeps it:

| Type | Member | What it is |
|---|---|---|
| `web3-score` | `address` | where the provider's verdicts are read from, plus the optional `outputs` |
| `catalogue` | `feed` | `ipfs://<cid>` of the suggestions feed |
| `search` | `url`, `suggest` | the engine's address, with `%s` for the query |
| `standard` | `code`, `module`, `hash` | the definition of one code, as a file of the bundle |
| `data-gathering` | `endpoint` | an entry with only an `endpoint` and no `entry` is data |

The format of each is in Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/389060ba561628c69193938436fd8c4dd0a0ecdf/docs/architecture/integrations.md) and, for the feed, its [catalogue feed page](https://github.com/OrivonBrowser/orivon-mvp/blob/389060ba561628c69193938436fd8c4dd0a0ecdf/docs/architecture/catalogue-feed.md). `check` reads the entry's members; the content behind an address is the browser's to check.
