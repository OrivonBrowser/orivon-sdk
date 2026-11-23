# Testing an integration

For an agent that has written or changed an integration and has to show that it works, this page says which test to run, what each proves, and what only the browser can show.

It holds for the Orivon this SDK version is synced to. The long form is `docs/testing.md` in your clone of the SDK.

## The order

1. `orivon-sdk check` reads the manifest as the browser's loader does. Fix every problem; read every warning.
2. `orivon-sdk test` loads each page entry in Node and runs the official vectors of each code it provides. It is the browser's own runner, so a vector that passes here passes at install. A failure prints `[integrations] <name> failed its tests for <code>: <function> <reason>` and exits 1.
3. Your own vitest file, `test/*.test.ts`: the answers that are yours (a table, a parser, an error path). The official vectors are thin: a resolver has two, and one is `live`.
4. `orivon-sdk hash --check`, so a stale `assets[]` or ddoc shows before the pack does.
5. The folder loaded in Orivon as an unpacked integration, for a component and for what Node cannot see. Each folder needs a package name (`id`) no other folder or site in that browser has added: a second one with the same `id` is refused.

Report the tails of `check` and `test` to the person as they are printed, and say which of the five were run.

## Writing the own test

```ts
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'
const t = createTestHost({ manifest, entryId: 'names' })
await loadEntry('site', 'index.html', t.host)
const report = await runCodeVectors(t, 'NAMES_0_3')
expect(report.failed, report.format()).toEqual([])
const answer = await t.provided['NAMES_0_3']?.['resolve']?.(t.context(), 'shop.acme')
t.close()
```

- `t.close()` always: it puts the console and the globals back.
- A code your own `standard` entry defines needs `siteDir: 'site'` in `createTestHost`, so its module is read; `orivon-sdk test` passes it itself.
- A code the entry does not declare, a function the Standard does not define, or a second `provide` throws `invalid` at load, as in the browser.
- Script what the integration asks of others with `answers: { 'CODE.function': value-or-function }`; `decline: ['CODE']` gives `null`, as when the person granted nothing. `t.uses` and `t.calls` say what was asked.
- Test a refusal by catching it: `await expect(call()).rejects.toMatchObject({ code: 'invalid' })`.

## What a pass does not prove

- **A result's shape.** The test host returns your answer as given. The browser checks it against the Standard and turns a wrong shape into `invalid`. Assert it with `checkResult(spec, answer)` from `@orivon/standards`, and `createOfficialRegistry().lookup(code)` for the spec. The test imports `@orivon/integration/test-host` and `@orivon/standards`: until they are on npm, link them as `docs/testing.md` says (`npm link --workspace @orivon/integration --workspace @orivon/standards` in the SDK clone, then `npm link @orivon/integration @orivon/standards` in the project).
- **A sealed page.** Node does not refuse `fetch`, a WebSocket or another origin, and has no DOM: a script can pass here and fail in the browser. Read the script for both.
- **Time and limits.** Deadlines fire only with `deadlineMs`; the browser's host, call and progress limits do not apply.
- **A component.** There is no host for WebAssembly components here: `test` says that only the browser runs it, and how to load the folder there.
- **The network.** `test --live` runs the vectors marked live. Run them before a release, never in a gate that must always pass.

## When a vector fails

Read the function and the reason in the line. Fix the function, not the vector: a vector is the browser's, and a check weakened to pass is a bug that ships. If the reason names a shape, compare your answer with the Standard's result in `docs/types-and-codes.md` and its module. If a script throws at load, the line names the script.
