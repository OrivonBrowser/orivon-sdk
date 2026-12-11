# @orivon/contracts

The `orivon.*` capability API and the integration types, as TypeScript types and the few constants
that go with them, for the author of a site or an integration. Everything in `src/`, `surface.txt` and
`wit/` is copied from Orivon's own sources by the sync tool and is never edited here; `index.ts` and
`globals.d.ts` are written by hand. This page describes this repository's package today: it is not
published yet.

Synced from Orivon at 8b0685c93 (no release)

The commit, and a hash of every copied file as Orivon has it and as it is written here, are in
[`SOURCE.json`](../../SOURCE.json) at the repository root. If a type is wrong, the fix belongs to
Orivon; the next sync brings it.

## What it holds

- `src/`: the types of the capability API (`Orivon`, its `net`, `fs`, `use` and the rest), of an
  integration's manifest entry and of what a page-hosted integration is handed, plus the constants
  such as `LIMITS`. Import from the package root, never from a file in `src/`.
- `globals.d.ts`: the two globals the browser injects. A page gets `window.orivon`; the sealed
  document of a page-hosted integration also gets `window.orivonIntegration`. Both are absent in any
  other document, so both are typed as possibly `undefined`. Importing anything from the package
  root brings these declarations along. A program whose pages are written to run in Orivon declares
  `orivon: Orivon` in the interface `OrivonPresence`, and the global `orivon` is then typed as always
  there; `orivon-sdk` does.
- `manifest.schema.json`: a JSON Schema for the manifest at `/.well-known/orivon.json`, written by the sync from `interface Manifest` and the keys the browser reads inside `capabilities`. It is closed there, where the browser refuses the whole manifest for an unknown key, and open elsewhere, as the browser is. Import it as `@orivon/contracts/manifest.schema.json`, or point an editor at the file.
- `surface.txt`: the contracts with their comments removed, as Orivon records them, so a reader can
  see the whole surface in one file.
- `wit/orivon-integration.wit`: the same operations for an integration built as a WebAssembly
  component.

## In a site

```ts
import type { Manifest } from '@orivon/contracts'

export async function describePage (): Promise<string> {
  const api = window.orivon
  if (api === undefined) return 'open this page in Orivon'
  const manifest: Manifest = await api.app.manifest()
  return `${manifest.name} runs on Orivon API ${String(manifest.orivonApiVersion)}`
}
```

## In an integration

```ts
import type { IntegrationImplementation } from '@orivon/contracts'

const implementation: IntegrationImplementation = {
  answer: (context, subject) => {
    context.progress('Answering')
    return { subject, depth: context.depth }
  }
}

window.orivonIntegration?.provide('EXAMPLE_0_1', implementation)
```

`EXAMPLE_0_1` and `answer` stand for a standard code and a function of it. The codes of each
integration type, and the functions a standard defines, are packaged in `@orivon/standards`, which sits beside this package in the SDK's repository.

Both examples are compiled by `npm run typecheck`, from `tests/consumer/`.

Licence: [MIT](../../LICENSE-MIT). It is a library a developer takes into their own project. The files copied from Orivon are covered by the grant in [`NOTICE`](NOTICE).
