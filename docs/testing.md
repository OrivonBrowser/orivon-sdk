# Testing

For a developer testing an integration before it meets the browser, this page covers `orivon-sdk test`, your own vitest tests with the test host, scripting `use` answers, live vectors, and what Node cannot show you.

## `orivon-sdk test`

`test` loads each page-hosted entry of the manifest in Node through `@orivon/integration`'s test host and runs the official vectors of every code the entry provides, in the browser's own way: its rules for `provide`, its argument checks and its runner. The browser runs the same vectors when it installs an integration, so a vector that passes here passes there. The host's `use` is granted nothing, as at install.

```
names · NAMES_0_3: 1 vector passed, 1 skipped
1 integration · 1 code tested · 1 vector passed, 1 skipped · 0 failures
```

A failure prints the line the browser prints and exits 1: `[integrations] <name> failed its tests for <code>: <function> <reason>`. A script that throws while the page loads is a failure too, and the line names the script. `--code` keeps one code, `--entry` one integration. A `component` entry says that only the browser runs it, with the steps that load the folder there (or that the Orivon this SDK is synced to has no Unpacked integrations), and a `data` entry prints `data, nothing to run`. What each line means is in [`packages/sdk/commands.md`](../packages/sdk/commands.md).

The official vectors are thin: a resolver has two, and one needs the real network. Passing them shows that your page loads, provides what the Standard defines and answers well-formed calls; it does not show that your answers are right. The assertions about your own data belong in a test of your own.

## Your own tests

The template writes `test/resolver.test.ts`. Install the test dependencies once, then run vitest:

```bash
npm install --save-dev vitest @orivon/integration @orivon/standards
npx vitest run
```

Until the packages are published, run `npm install` and then `npm link --workspace @orivon/integration --workspace @orivon/standards` in a clone of the SDK, and `npm link @orivon/integration @orivon/standards` in your project in place of the install.

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'

const SITE = 'site'
const manifest = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8'))

it('answers a name of its table and passes the official vectors', async () => {
  const t = createTestHost({ manifest, entryId: 'names' })
  await loadEntry(SITE, 'index.html', t.host)
  const report = await runCodeVectors(t, 'NAMES_0_3')
  expect(report.failed, report.format()).toEqual([])
  const answer = await t.provided['NAMES_0_3']?.['resolve']?.(t.context(), 'shop.acme')
  expect(answer).toMatchObject({ records: [{ type: 'ipv4' }] })
  t.close()
})
```

`createTestHost` returns the fake browser: `host` is what the page sees, `provided` holds what it provided by code, `context({ deadlineMs?, now?, signal? })` builds the `context` to call it with, `logs` holds the `console.warn` and `console.error` lines it wrote, and `progress` the lines given to `progress`. Its `provide` enforces the browser's rules, so a code the entry does not declare, a function the Standard does not define, or a second `provide` throws `invalid` at load. Call `t.close()` at the end: it puts the console and the globals back. Every export and option is in [the package page](../packages/integration/README.md).

## Scripting `use` answers

An integration that calls other codes (`context.use(code)`, or `window.orivonIntegration.use(code)`) needs answers to those calls. `answers` scripts them:

```ts
const t = createTestHost({
  manifest, entryId: 'names',
  answers: { 'NAMES_0_3.resolve': (name: string) => ({ ownerDefault: null, records: [], provenance: { by: name, proven: false } }) },
  decline: ['IPFS_0_2']
})
```

An answer is keyed `CODE.function` or `function`, and is a value or a function of the arguments. A code in `decline` gives `null`, as when the person granted nothing. A function with no answer throws `unavailable`. The arguments of every call are held to the Standard's shapes with the runner's own `checkArgs`, and a breach throws `invalid`. `t.uses` lists each request and `t.calls` each call that passed, so a test can assert what your integration asked for and with what. A function that streams is scripted with an async generator or a list of items.

Scripted answers and the results of your own functions are returned as given: the test host does not check them against the Standard's result shape, and the browser does. A wrong shape, such as a record `type` that is not one of the Standard's, is an `invalid` answer in the browser and passes silently here. Assert it:

```ts
import { checkResult, createOfficialRegistry } from '@orivon/standards'

const spec = createOfficialRegistry().lookup('NAMES_0_3')?.functions['resolve']
expect(spec !== undefined && checkResult(spec, answer)).toEqual({ ok: true, bytes: expect.any(Number) })
```

## Live vectors

A vector marked `live` needs the real network, so the browser skips it at install and `test` skips it by default (`skipped` in the summary). `orivon-sdk test --live`, or `runCodeVectors(t, code, { includeLive: true })`, runs them. A live vector depends on the network and the data behind it: run it before a release, not in a gate that must always pass.

## What Node lacks

- **No DOM.** A script that reads `document` fails. An inline module script cannot import a relative file.
- **No seal.** The browser's host refuses every request to another origin and every WebSocket; the test host does not, so a module script that calls `fetch` works in Node and fails in the browser. Reach the network through `net`, or through codes.
- **No clock pressure.** Deadlines fire only when you build a context with `deadlineMs`, and the browser's limits on hosts, calls in flight and progress lines do not apply.
- **No `net` unless you give it:** `createTestHost({ net })` gives the page a `net` in tests of a type that has one.
- **No components.** There is no host for WebAssembly components here.

## Components and the browser

A component, and anything the checks above cannot see, is tried in Orivon as an unpacked integration ("Unpacked integrations" in Settings > Developer, then the Unpacked view of Integrations): the browser installs the folder the way it installs a site's, with the same checks and the same vectors in a real sealed host, and shows the verdict on the card ([getting-started.md](getting-started.md)). A failure reaches `orivon://report` ([debugging.md](debugging.md)).
