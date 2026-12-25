# Hosting

For a developer deciding how an integration runs: the three hostings (page, component and data), what each is handed, and what each cannot do.

| Hosting | What runs | Test it with |
|---|---|---|
| [Page](#page) | A hidden page, its scripts in order | `orivon-sdk test`, in Node |
| [Component](#component) | A WebAssembly component in a Worker | Orivon only |
| [Data](#data) | Nothing: the browser reads the entry | `orivon-sdk check` |

Orivon's [integration hosting page](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integration-hosting.md) is the normative description. The types are the `Integration` interfaces of `orivon-contracts`. Which hostings a type has, and which the browser runs, are in [types-and-codes.md](types-and-codes.md). Everything here holds for the Orivon this SDK version is synced to.

## What every hosting shares

- **A sealed host.** Each hosted declaration gets one hidden host: an offscreen view never attached to a window, in a session of its own. Two integrations of one site share no storage or message channel.
- **A short life.** The browser starts a host when something asks for it. It puts the host to sleep after ten minutes without a call. At most four hosts are live at once, and a fifth puts the least recently used to sleep.
- **Background.** An integration the person gave `background` runs from the browser's start.
- **Clean removal.** Removing an integration clears everything its host stored.
- **Read-only reach.** A host serves only the integration's own bundle, read-only, at the hash the person accepted. A request to any other origin, a WebSocket, a popup, a dialog, a download, a permission and a device are all refused.
- **One way out.** Whatever the integration needs from outside comes through the channel the browser gives it: codes (`use`), and for a type that reaches the network, `net`.
- **Three strikes.** Three strikes in ten minutes (a missed deadline, a result of the wrong shape) make an integration Failing. The browser leaves it out of the order for a minute ([debugging.md](debugging.md)).

## Page

A page integration is the document of its `entry`: a hidden page with the browser's `window.orivonIntegration` in it, and in no other document. Its scripts run in order. It has no DOM to draw on, so do not write to `document` for the person to see.

```js
import { defineIntegration, refuse, log, progress } from './vendor/orivon-integration.js'
defineIntegration({ NAMES_0_3: { async resolve (context, name) { /* ... */ } } }, { id: 'names' })
```

`orivon-integration` is optional sugar. `window.orivonIntegration.provide(code, implementation)` works bare ([the package page](../packages/integration/README.md) lists every export).

- **One object per code, one function per function of the code.** `provide` takes a code once. It takes only a code the entry declares (its `codes`, or the code its type answers). It takes exactly the functions the Standard defines for the groups the page answers. A second call, an undeclared code and a function the Standard does not define throw `invalid`. A call before `provide` ran is answered `unavailable`.
- **Arguments and results.** `context` comes first, then the arguments, already checked against the Standard. The browser checks the result against the Standard before the asker sees it, and a wrong shape ends the call `invalid`. A function that throws is answered `unavailable`, so the browser walks to the next provider. `refuse(code, message)` throws one of `invalid`, `unavailable`, `limit`, `denied` or `timeout`.
- **`context`** holds `depth`, `deadlineAt`, `signal`, `use` and `progress`. It names neither the site nor the person. `depth` is 1 for a call a site or the browser made, and one more for each call made inside it. Past 4 the browser refuses `limit`.
- **Streams.** A function whose Standard declares a stream returns an async iterable, such as an async generator. Each value yielded is an item, the value returned is the final value, and the browser checks each against the Standard. `context.signal` fires when the asker cancels, when the stream waits too long between items, or when it runs too long in all. A throw before the first item is `unavailable`, and the browser tries the next provider. A throw after an item ends the stream `unavailable`.
- **`use`.** `context.use(code)` asks for a code on behalf of the call being served, with the call's deadline less a hop and depth plus one. `window.orivonIntegration.use(code)` asks on the integration's own behalf, at depth 1. Both answer a handle with the code's functions, or `null` when the person granted nothing or nothing provides the code. Only the codes the entry lists in `uses`, each with a `why`, can be asked. `optional: true` lets the integration work without one.
- **`progress(detail, fraction?)`** says what the call is doing, for the loading screen. It is plain text cut at 100 characters, and it never throws. It is shown, never logged ([debugging.md](debugging.md)).
- **`net`** exists only on a type that reaches the network (a network node, data gathering, a tunnel and a protocol), and only while the person holds that reach. It has `connect`, `connectSecure` and `lookup`, as `orivon.net` has them, under the integration's own route. A protocol's `net` list narrows its reach to the servers it names: at most eight, each with a `why` of at most 160 characters. A logic type has no way out but codes.
- **Other types.** `provideTunnel(open)` exists on a `tunnel` entry only, once. `agent` exists on an `ai-agent` entry only.
- **A library** (a hash or an ABI coder) is a file of `site/`: copy its browser-ready ES module next to your page, such as `site/vendor/keccak.js`, import it by that relative path and run `orivon-sdk hash`. The host fetches nothing else, and the file counts in the bundle hash.

## Component

A component is a WebAssembly component built against the world `orivon:integration@0.1.0`, which `orivon-contracts` carries as `wit/orivon-integration.wit`.

| Direction | Name | What it is |
|---|---|---|
| Exports | `orivon:integration/provider` | The reactor: `call(code, function, args, context)` returns a value or a failure, which the browser reads as `unavailable` |
| May export | `orivon:integration/background` | Keeps the component running between calls, under the `background` grant |
| Imports | `orivon:integration/uses` | Its `use`, on its own grants |
| Imports | `orivon:integration/progress` | Says what a call is doing, for the loading screen |

Values are the Standard's bounded types, as a table of nodes that is walked to a depth of eight and at most 65,536 nodes.

### Build one

1. **Start from the `component-rust` template ([templates.md](templates.md)).** It is a working component with its build script and its jco step.
2. **Check it.** `check` verifies `module`, `hash` and `export`. `test` says a component can only be tried in Orivon.
3. **To build one yourself,** compile the `.wasm` with a toolchain that targets the component model (for example Rust with a WASI target). Then transpile it with `jco`, as Orivon's `reactorTranspileCommand` does:

```
jco transpile logic/calc.wasm --name calc -o calc.p2 --instantiation async --async-mode jspi --no-nodejs-compat
```

The output folder sits beside the module (`logic/calc.wasm` and `logic/calc.p2/`) and is part of the bundle. `hash` is the SHA-256 of the module alone, which `orivon-sdk hash` writes.

### The JSPI lists

The browser answers some imports and exports with a promise, and jco must be told which. Every one named in `ASYNC_IMPORTS` and `ASYNC_EXPORTS` of Orivon's [`jco-output.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/src/shim/wasi-p2/jco-output.ts) is asynchronous. A function with no result stays synchronous.

| For | Asynchronous |
|---|---|
| The integration world | The import `orivon:integration/uses#call`, the export `orivon:integration/provider#call`, and `orivon:integration/background#run` when the component exports it |
| The WASI imports | The blocking calls of `wasi:io/poll`, `wasi:io/streams` and `wasi:filesystem/types`, and the two `finish-` calls of `wasi:sockets` |

The install refuses output that lowers an asynchronous import as a synchronous one.

### What a component cannot do

- **Stream.** It cannot answer a function that streams.
- **Run in parallel.** It runs one call at a time in one Worker. A call past its deadline ends the Worker: the call is `timeout` and the next starts a fresh one.
- **Listen or send datagrams.** It has no listener and no datagram socket.
- **Reach out freely.** Glue may never name `wasi:http`. It may name `wasi:sockets` only in a type that reaches the network, which is given sockets only while the person holds that reach. A read or write moves at most 64 KiB.
- **Name an unpublished module.** Its glue may not name a core module the site does not publish. The install runs the vectors of its codes in a host of its own, with no network, before the person is asked.
- **Run in Node.** `orivon-sdk test` has no host for it. Load it in Orivon as an unpacked integration. The Orivon this SDK version is synced to loads a folder through Settings > Developer > "Unpacked integrations", then Integrations > Unpacked > `Add folder...`. An older Orivon may not, and then `orivon-sdk dev --recipe` is the way ([getting-started.md](getting-started.md)).

## Data

A data integration has no running code. The browser reads what the entry names. Where each type keeps it:

| Type | Member | What it is |
|---|---|---|
| `web3-score` | `address` | Where the provider's verdicts are read from, plus the optional `outputs` |
| `catalogue` | `feed` | `ipfs://<cid>` of the suggestions feed |
| `search` | `url`, `suggest` | The engine's address, with `%s` once for the query |
| `standard` | `code`, `module`, `hash` | The definition of one code, as a file of the bundle |

A `data-gathering` entry is not data in this Orivon: it needs `records` and runs as a page, and `check` refuses an entry with an `endpoint` and no `entry` ([types-and-codes.md](types-and-codes.md)). `check` reads the entry's members. A `url`, `suggest` or `endpoint` must be an `https://` address of at most 2048 characters, with no white space, user name or password, as the browser holds it. A search `url` carries `%s` exactly once, and the `endpoint` of an entry whose `records` include `ipfs` or `bzz` is a server alone, `https://host` with no path and no port (a server on this computer may name one). A catalogue's `feed` is `ipfs://` and a CID, since the install reads a feed by content address alone; a score provider's `address` is an `ipfs://` address, an ENS name or an https address, and a verdict filed in another bucket than its `id` hashes to is a problem naming the file it belongs in. A `feed` that is the CID of none of the site's feed files, and an address on `example.com`, `example.net` or `example.org`, are warnings. The content behind an address is the browser's to check. The format of each is in Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integrations.md) and, for the feed, its [catalogue feed page](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/catalogue-feed.md).

## Next

| Read | When |
|---|---|
| [Testing](testing.md) | You run the vectors of a page integration |
| [Debugging](debugging.md) | A host goes Failing |
| [Templates](templates.md) | You start from `component-rust` or another template |

In Orivon's docs: [integration hosting](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integration-hosting.md), how a page, a component and data are hosted and sealed.

---

[All docs](../INTEGRATIONS.md#documentation) · Previous: [<- Own codes](own-codes.md) · Next: [Testing ->](testing.md)
