# Testing

For a developer testing an integration before it meets the browser: the official vectors, your own vitest tests, scripted `use` answers, live vectors, and what Node cannot show you.

| You want | Use | Section |
|---|---|---|
| The official vectors, run in Node | `orivon-sdk test` | [Run the official vectors](#run-the-official-vectors) |
| Assertions about your own data | vitest with `createTestHost` | [Write your own tests](#write-your-own-tests) |
| Answers for the codes your integration calls | `answers` and `decline` | [Script `use` answers](#script-use-answers) |
| The vectors that need the real network | `orivon-sdk test --live` | [Live vectors](#live-vectors) |
| A component, or anything Node cannot see | Orivon, as an unpacked integration | [Try it in Orivon](#try-it-in-orivon) |

## Run the official vectors

`orivon-sdk test` loads each page-hosted entry of the manifest in Node through `@orivon/integration`'s test host. It runs the official vectors of every code the entry provides, the browser's way: its rules for `provide`, its argument checks and its runner.

The browser runs the same vectors when it installs an integration, so a vector that passes here passes there. The host's `use` is granted nothing, as at install.

```
names · NAMES_0_3: 1 vector passed, 1 skipped
1 integration · 1 code tested · 1 vector passed, 1 skipped · 0 failures
Skipped vectors are the ones that need the real network, which the browser leaves out when it installs an integration (--live runs them), and the ones the browser answers itself.
```

The last line follows the summary whenever a vector was skipped.

| When | `test` does |
|---|---|
| A vector fails | Prints the line the browser prints and exits 1: `[integrations] <name> failed its tests for <code>: <function> <reason>` |
| A script throws while the page loads | Counts a failure and names the script in the line |
| The page logs `console.warn` or `console.error` | Prints nothing on a pass. When anything of that entry fails, the page's lines follow as `  warn: <text>`, and the `log` helper's budget of 20 lines a minute means the first 20. A `console.log` of the page is printed as written |
| `--code <CODE>` | Keeps one code |
| `--entry <id>` | Keeps one integration |
| `--live` | Also runs the live vectors ([below](#live-vectors)) |
| A `component` entry | Prints `<id>: component, turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder..., to test it`. If the Orivon the project targets cannot load a folder, it says the browser alone runs the component and points to `dev --recipe` |
| A `data` entry | Prints `data, nothing to run` |

What each line means: [`packages/sdk/commands.md`](../packages/sdk/commands.md).

**The official vectors are thin.** A resolver has two, and one needs the real network. Passing them shows that your page loads, provides what the Standard defines and answers well-formed calls. It does not show that your answers are right: assert your own data in a test of your own.

## Write your own tests

The template writes `test/resolver.test.ts`. Set the test dependencies up once, in this order, then run vitest:

1. `npm install --save-dev vitest`.
2. Link the SDK's packages, which are not on npm yet: in a clone of the SDK run `npm install` and `npm link --workspace @orivon/integration --workspace @orivon/standards`, then in your project run `npm link @orivon/integration @orivon/standards`. Once they are on npm, `npm install --save-dev @orivon/integration @orivon/standards` replaces this step.
3. `npx vitest run`.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`. An editor or `tsc` reads the linked packages' TypeScript sources, so a `tsconfig.json` of yours needs `"allowImportingTsExtensions": true` (with `"noEmit": true`) for the snippets below; vitest needs no such setting.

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

`createTestHost` returns the fake browser:

| Member | What it holds |
|---|---|
| `host` | What the page sees |
| `provided` | What the page provided, by code |
| `context({ deadlineMs?, now?, signal?, proof?, row?, partition?, siteId? })` | Builds the `context` to call a provided function with |
| `logs` | The `console.warn` and `console.error` lines the page wrote. A function that throws is logged with its message, as for a folder loaded for testing; with `origin: 'https://acme.org'` the page is an installed integration's, and the line says `threw TypeError` and no more |
| `progress`, `proofs` | The lines given to `progress`, and the blocks given to `prove` |
| `conditions`, `forget()` | The reports the page holds under each `condition` id, and a call of its `onForget` handlers |
| `uses`, `calls` | Each request and each passed call ([next section](#script-use-answers)) |
| `close()` | Puts the console and the globals back: call it at the end |

Its `provide` enforces the browser's rules. A code the entry does not declare, a function the Standard does not define, or a second `provide` throws `invalid` at load. When your own `standard` entry defines a code, add `siteDir: SITE` so its module is read; `orivon-sdk test` does it for you. Every export and option is in [the package page](../packages/integration/README.md).

## Script `use` answers

An integration that calls other codes (`context.use(code)`, or `window.orivonIntegration.use(code)`) needs answers to those calls. `answers` scripts them, and `decline` names the codes the person did not grant:

```ts
const t = createTestHost({
  manifest, entryId: 'names',
  answers: { 'NAMES_0_3.resolve': (name: string) => ({ ownerDefault: null, records: [], provenance: { by: name, proven: false } }) },
  decline: ['IPFS_0_2']
})
```

| Rule | Detail |
|---|---|
| Key | `CODE.function` or `function` |
| Value | A value, or a function of the arguments. A function that streams takes an async generator or a list of items |
| `decline` | A code listed there gives `null`, as when the person granted nothing |
| No answer | The function throws `unavailable` |
| Arguments | Held to the Standard's shapes with the runner's own `checkArgs`: a breach throws `invalid` |
| Assertions | `t.uses` lists each request and `t.calls` each call that passed: assert what your integration asked for, and with what |

**Results are not checked.** Scripted answers and the results of your own functions are returned as given. The browser checks them against the Standard's result shape and the test host does not. A wrong shape, such as a record `type` that is not one of the Standard's, is an `invalid` answer in the browser and passes silently here. Assert it:

```ts
// needs @orivon/standards: link it as the section above says, or `npm install --save-dev @orivon/standards`
import { checkResult, createOfficialRegistry } from '@orivon/standards'

const spec = createOfficialRegistry().lookup('NAMES_0_3')?.functions['resolve']
expect(spec !== undefined && checkResult(spec, answer)).toEqual({ ok: true, bytes: expect.any(Number) })
```

## Live vectors

A vector marked `live` needs the real network. The browser skips it at install, and `test` skips it by default (`skipped` in the summary).

- **Run them** with `orivon-sdk test --live`, or `runCodeVectors(t, code, { includeLive: true })`.
- **When:** before a release. A live vector depends on the network and the data behind it, so keep it out of a gate that must always pass.
- **Which names they ask.** The official live vector of a resolver asks `vitalik.eth`. A template's resolver of another namespace refuses that name as `invalid`, so `--live` fails on an unmodified template: assert your own names in your own test instead ([name-resolvers.md](name-resolvers.md)).

## What Node lacks

| Gap | What it means |
|---|---|
| **No DOM** | A script that reads `document` fails. An inline module script cannot import a relative file |
| **No seal** | The browser's host refuses every request to another origin and every WebSocket. The test host does not, so a module script that calls `fetch` works in Node and fails in the browser. Reach the network through `net`, or through codes |
| **No clock pressure** | Deadlines fire only when you build a context with `deadlineMs`. The browser's limits on hosts, calls in flight and progress lines do not apply |
| **No `net` unless you give it** | `createTestHost({ net })` gives the page a `net` in tests of a type that has one |
| **No components** | There is no host for WebAssembly components here |

## Try it in Orivon

A component, and anything the checks above cannot see, is tried in Orivon as an unpacked integration. The Orivon this SDK is synced to loads a folder:

1. **Settings > Developer:** turn on "Unpacked integrations" (once).
2. **Integrations > Unpacked:** press `Add folder...` and choose your `site/` folder.

The browser installs the folder the way it installs a site's, with the same checks and the same vectors in a real sealed host, and shows the verdict on the card ([getting-started.md](getting-started.md)). A failure reaches `orivon://report` ([debugging.md](debugging.md)). A vector that expects a refusal writes `<principal> (install check) <code>.<function> refused (<kind>)` to the log as news, not a warning, within 20 lines a minute of its own, with the function's own words only for a folder loaded in Unpacked. The check's host ends with code 0 once the check is done, which writes nothing; a crash still warns.

- **Reload.** The button says "Reloading..." while it works, and so does "Removing..." for Remove. A folder that now declares more entries asks to add the new ones, one that dropped entries asks before removing them, and a grant that widened asks the update question. The card then says what changed: "Added <names>.", "Updated <names>." or "Removed <names>.".
- **The card's title** is the name of each integration the folder loaded, once each and joined by commas. Its first detail line is `Unpacked` and the folder's path, then the bundle hash and the host. A folder whose first add was refused is titled with the folder's own name, and its card says why. An older Orivon may not load a folder: `orivon-sdk dev --recipe` is the way there.
- **One `id`, one folder.** The manifest's `id` is the package's name, and the first folder or site to add it holds it. A second folder with the same `id`, such as a copy of a project folder, is refused, and its card says: `<its host> cannot add the package <id>: <the first host> added a package of that name to this browser first, and only it may add to it or update it. Remove that package to free the name.` Give each folder an `id` of its own (`init --package`), or press Remove on the first card and Reload the second.

In Orivon's docs: [Integration hosting](https://github.com/OrivonBrowser/orivon-mvp/blob/88b2322875e93bc2f6ff6075d98989c845e38762/docs/architecture/integration-hosting.md), how a page, a component and data are hosted and sealed; [Standard modules](https://github.com/OrivonBrowser/orivon-mvp/blob/88b2322875e93bc2f6ff6075d98989c845e38762/docs/architecture/standard-boundary-module.md), what an official code is and where its boundary sits.

---

[All docs](../README.md#documentation) · Previous: [<- Hosting](hosting.md) · Next: [Debugging ->](debugging.md)
