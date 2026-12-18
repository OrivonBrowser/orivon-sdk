# @orivon/integration

What an integration page imports, and what its tests import. Two parts, MIT-licensed, taken into a developer's own project:

- **`src/index.js`**: the page runtime. One plain JavaScript file with no imports and no build step, copied into a site. It is sugar over
  `window.orivonIntegration`: an integration works without it, and with it each code is one object, each function of the code is one
  function, `context` comes first, and a function returns its result or throws a refusal.
- **`src/test-host/`**: a fake browser for Node. It stands the same `window.orivonIntegration` up with the browser's rules, loads the
  entry page of a site folder, and runs the official vectors of a code against what the page provided.

The package is on npm: `npm install --save-dev @orivon/integration`. `@orivon/standards` and `@orivon/contracts` are its only dependencies, and the
test host is the only part that uses them. Licence: [MIT](../../LICENSE-MIT). Its [`NOTICE`](NOTICE) says which files of the MIT packages are copied from Orivon.

## The page runtime

```js
import { defineIntegration, refuse, log, progress } from './vendor/orivon-integration.js'

const NAME = /^[a-z0-9-]+\.acme$/

defineIntegration({
  NAMES_0_3: {
    async resolve (context, name) {
      if (!NAME.test(name)) throw refuse('invalid', `${name} is not a .acme name`)
      progress(context, `Looking up ${name}`)
      return { ownerDefault: null, records: [{ type: 'ipv4', value: '93.184.216.34' }], provenance: { by: 'Acme names', proven: false } }
    }
  }
}, { id: 'names' })
```

| Export | What it does |
|---|---|
| `defineIntegration(impls, { id?, debug? })` | `provide`s each code of `impls` with its functions, and returns the host. A thrown `refuse(...)` keeps its code; any other thrown value is answered `unavailable` and logged with `log.error`: with its message for a folder loaded for testing, and as `threw <the error's name>` for an installed integration, since the message may hold a name a person looked up. `id` prefixes every log line; `debug` turns `log.debug` on. Throws `this page is run by the browser as an integration` when no browser hosts the page. |
| `refuse(code, message)` | An error carrying `code`: `invalid`, `unavailable`, `limit`, `denied` or `timeout`. Any other code throws at once. The browser writes `message` to its log of the integration's calls only while the integration is a folder loaded for testing, never for an installed one. |
| `log.warn(...)`, `log.error(...)` | One line to `console.warn` or `console.error`, which the browser relays to `orivon://report`. |
| `log.debug(...)` | `console.log`, only with `debug: true`. The browser never relays it. |
| `progress(context, detail, fraction?)` | Says what the call is doing, for the loading screen. Cut to 100 characters. Never throws. |
| `useCode(hostOrContext, code, options?)` | `hostOrContext.use(code, options)`: the handle of the code's functions, or `null`. Typed for an official code. |
| `withDeadline(context, promise)` | Settles with `promise`, or rejects `timeout` when `context.signal` fires first. |
| `provideTunnel(open)`, `agent()` | The host's own, with a clear error where the integration's type has none. |

`context` holds `depth`, `deadlineAt`, `signal`, `use` and `progress`, and nothing about the person or the asking site. Use
`context.use` inside a call, and `host.use` for work on the integration's own behalf.

**The log budget** mirrors the browser's relay budget: at most 20 lines in a minute and 500 characters a line. `log` keeps to it: a line
past it is dropped, and when the minute ends one line says `... <n> more lines dropped this minute`. The browser drops what a page
writes past the same budget, so a page that logs in a loop never fills a report.

**Types.** `src/index.d.ts` types `defineIntegration` against `Codes` of `@orivon/standards/codes`: `NAMES_0_3` must hold `resolve`,
with `name` a string and the result in the standard's shape, and a wrong shape is an editor error. A code the official registry does
not have (`TRADE_0_1@bisq.eth`) takes functions with any arguments.

**Vendoring.** A site copies `src/index.js` as `site/vendor/orivon-integration.js` and does not edit it; its first line names the
version. `orivon-sdk init` writes the copy and `orivon-sdk doctor` compares it with the SDK's.

## The test host

```ts
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'

it('passes the official vectors of NAMES_0_3', async () => {
  const manifest = JSON.parse(readFileSync('site/.well-known/orivon.json', 'utf8'))
  const t = createTestHost({ manifest, entryId: 'names' })
  await loadEntry('site', 'index.html', t.host)
  const report = await runCodeVectors(t, 'NAMES_0_3')
  expect(report.failed, report.format()).toEqual([])
  expect(await t.provided['NAMES_0_3']?.['resolve']?.(t.context(), 'shop.acme')).toMatchObject({ records: [{ type: 'ipv4' }] })
  t.close()
})
```

| Export | What it does |
|---|---|
| `createTestHost({ manifest, entryId, answers?, decline?, net?, siteDir?, modules?, debug?, origin? })` | The fake browser for one entry of the manifest's `integrations`. The page reads `window.location` from `origin`, which is a folder loaded for testing unless you give a site's origin (`https://acme.org`), as the lines of an error a function threw differ between the two. |
| `loadEntry(siteDir, entryPath, host)` | Stands `host` as `window.orivonIntegration`, reads the entry page and runs its `<script>` tags in order. A `type="module"` script is imported from its file, so `./vendor/orivon-integration.js` resolves; the classic scripts of the page run in a `node:vm` scope made for the load, which holds `window`, `orivonIntegration`, `location`, `console`, the timers and `URL`, so the same page loads again in one process; what such a script provides is answered with values and errors of this process. Resolves when every script has settled. |
| `runCodeVectors(t, code, { includeLive?, now? })` | Calls the vectors of `code` on the functions the page provided, with a context as the browser builds it for an install's tests. Returns the runner's report with `code` and `format()`: the line the browser logs for a failure (`[integrations] <name> failed its tests for <code>: <function> <reason>`), or an empty string. |
| `createFakeUse(registry, { answers?, decline?, browserOnly? })` | The fake `use` alone, for a test that is not about a page. |

`createTestHost` returns `{ host, entry, provides, registry, provided, calls, uses, logs, progress, proofs, conditions, plans, opener, context(), forget(), close() }`:

- `host` is what the page sees. Its `provide` enforces the browser's rules: the code must be one the entry provides for its type and
  `codes`, once, with exactly the functions the standard defines for the groups the page answers (never a group the browser answers
  itself); a wrong call throws `invalid`. `net` and `router` are present only when given, `provideTunnel` only for a `tunnel` entry and `agent` only
  for an `ai-agent` entry. `condition` keeps each report as the browser does (`conditions`), `refusal`, `limit`, `unavailable` and `unsent`
  make the error the asker is answered with (`code`, and `words` as `<name>: <words>`), `onForget` handlers run on `forget()`, and
  `secrets` seals under a key of the host alone, granted when the entry declares `capabilities.secrets`. With `siteDir`, the module of each `standard` entry of the manifest is read from the site folder and held, so a code the site defines needs nothing else; a module the browser refuses throws. `modules` adds standards from outside the project.
- `provides` lists the codes the entry provides, as the browser derives them from its type and `codes`: the codes it is tested for at
  install. `provided` holds what the page provided, by code. `context({ deadlineMs?, now?, signal?, proof?, row?, partition?, siteId? })` builds
  the context to call it with; its `prove` adds to `proofs`.
- `use` answers from `answers`, keyed `CODE.function` or `function`, each a value or a function of the arguments. A code in `decline`
  gives `null`, and a function with no answer throws `unavailable`. The arguments of every call are held to the standard's shapes
  with the runner's own `checkArgs`, and a breach throws `invalid`. A function that streams answers with a `CodeStream` of the
  scripted items. `uses` lists each request and `calls` each call that passed.
- `logs` holds the `console.warn` and `console.error` lines written while the host is live, and `progress` the lines given to
  `progress`. `debug: true` also writes the log lines to the real console.
- `close()` puts the console and the globals back and fires the signal of every context.

The host has no DOM: a script that reads `document` fails. A module script's own imports load once per process, and an inline module
script cannot import a relative file. Scripted answers are returned as given, not checked against the standard's result shape.

The test host is TypeScript: it runs under vitest, or under plain `node` (22.18 or newer), which strips its types, with no flag.
