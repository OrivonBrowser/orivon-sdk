# @orivon/standards

For a developer who tests an integration against the official codes, or who maintains this repository's copy of them, this page says what `@orivon/standards` holds.

The official Standard modules, the pure runner that checks an implementation against them, the validator
for a module, and the compatibility data of the Orivon versions this repository was synced from. A
Standard module is the JSON that says what a code such as `NAMES_0_3` means: its functions, their
arguments and results, the deadlines and the vectors an implementation must pass. The browser reads the
same modules and runs the same runner when an integration is installed, so a test here is the test the
browser applies.

Everything in `src/` is copied from Orivon's own sources by the sync tool and is never edited here;
`index.ts` is written by hand; `generated/` is written by the sync's two generators. This page describes
the package as this repository holds it, which is on npm: `npm install --save-dev @orivon/standards`.

Synced from Orivon at 9c7675f1f (no release)

The commit, and a hash of every copied and generated file, are in [`SOURCE.json`](../../SOURCE.json) at
the repository root. If a module is wrong, the fix belongs to Orivon; the next sync brings it.

## What it holds

- `src/official/`: the official modules as JSON, one per code, and `index.ts` that lists them with the
  SHA-256 each is pinned to. `createOfficialRegistry()` builds a registry from them and validates each.
- `src/conformance.ts`: `runConformance`, which runs a module's behaviour vectors through a function you
  give it, holds each call to the function's deadline and to the declared shapes, and reports what passed.
  A vector marked `live` needs the real network and is left out unless asked for.
- `src/validate-module.ts` and the files beside it: `validateModule`, which reads parsed JSON as a module and
  names every problem with its path.
- `src/module-format.ts`, `src/type-spec.ts`: the shape of a module and the bounded type language it
  describes values in (boolean, number, integer, string, bytes, enum, nullable, array, object).
- `src/standard-code.ts`: the grammar of a code and which provided code serves which requested one.
- `generated/codes.ts` and `generated/compat.json`, below.

The files of Orivon's standards folder that read broker or protocol state (the risk table, call context,
record identity and record types, schemes, agent modes) are not copied;
[`scripts/sync/manifest.ts`](../../scripts/sync/manifest.ts) lists each with the reason.

## Three entry points

| Import | What it gives |
|---|---|
| `@orivon/standards` | `runConformance`, `validateModule`, `checkArgs`, `checkResult`, the official registry and modules, the code grammar, and the types `StandardModule`, `FunctionSpec`, `BehaviourVector` and `TypeSpec` |
| `@orivon/standards/codes` | `Codes` and `CODE_META`, below |
| `@orivon/standards/compat` | the compatibility table, below |

## The two generated files

Both are rebuilt by `npm run sync` from the copied modules and never edited; `npm run check:synced` rebuilds
them and fails on a difference.

**`generated/codes.ts`** has one type per official code. `Codes['NAMES_0_3']['resolve']` is
`{ args: [name: string], result: { ... } }`, and a function that streams has `stream: { item, final }` in
place of `result`. `CODE_META` holds, per code, its `kind` and, per function, the `group`, the `deadlineMs`,
whether the function is `coreAnswered` or `browserOnly` (because its group or its whole code is) and whether
it streams. Bytes are `Uint8Array`, integers are `number`, an enum is a union of string literals, a nullable
is `T | null`, and a field the module marks optional is `?`.

**`generated/compat.json`** is `{ "entries": [...] }` with one entry for each Orivon commit synced from, oldest
first, only ever added to. An entry has the commit, the Orivon version, the nearest `v*` tag (or `null`), the
time synced, and what that Orivon enforces: `runnable` (the hostings it runs for each integration type, an
empty list for a type it does not run), `defaultHosting` (how a declaration with no `hosting` is hosted), the
integration types, the official codes, the limits (`INTEGRATION_LIMITS`, `USE_LIMITS`, `PACKAGE_LIMITS`
when the contracts have it, and `manifestBytes`, the most bytes a manifest may have) and `integrationShape` (each type's properties, which are required, and the
literal values of `hosting`, `kinds` and any other property typed as a union of strings), `manifestShape` (the
same for the manifest's own root properties, with `required`), `capabilitiesShape` (the keys the manifest reader accepts at each level of `capabilities`, with the levels
that lie under an object member and the one that is a list of objects: it refuses the whole manifest for any other key), and the names Orivon keeps for itself:
`reservedTopLevelDomains`, `reservedSchemes`, `reservedSchemePrefixes` and `reservedTwoLetterLabels` (the two-letter
labels ISO 3166-1 holds, read from Orivon's `src/protocols/iso-3166-codes.ts`); and `developerMode`, whether that
Orivon can load an integration from a folder on the computer (the sync records whether `src/main/unpacked/` exists
at the commit). Fifteen more fields say what a check needs to refuse as the browser does: `reachClass` (what each type can reach in the browser's own table: `logic`, `egress` or `open`),
`namespaceLabelPattern` (the label the install plan routes), `unsafeTextPattern` (the characters a text may not hold), `httpsUrlRule` (the longest https: address the manifest reader
accepts), `searchUrlRule` (the placeholder a search `url` carries once and, for an Orivon that holds it to a rule of its own, its longest length and the grammar of a scheme other than https), `endpointOriginRule` (the pattern of a server alone, the record types whose
`endpoint` must be one and the hosts that may name a port), `supportIssuesRule` (that the root's `support.issues` is held to the https: rule)
`addressRule` (what the `address` of a score provider and the `feed` of a catalogue may be), `feedRule` (that a feed is read only at the content
identifier of its file, how a feed file is told, and the browser's words for a refusal), `scoreFilesRule` (the folder, subjects, bucket lengths and hash
of a provider's files), `unpackedHostRule` (the protocol, the name and the label's pattern of the host a folder loaded for testing is served at, which
is how the browser tells it from an installed integration when it writes the words a function gave), `pagePolicy` (the sources of the `script-src` a registered site's pages are served with, none of which admits an inline script or an `on...=` attribute), `reservedPorts` (the ports a network pattern reaches only when it writes the port as one number: a `*` host, a `*` port and a range never reach one), `publicSuffixList` (the package that says which top-level domains the internet's DNS answers, with the version Orivon pins,
read from its `package.json`) and `integrationCapabilitiesRule` (the types that may declare no member of an integration's `capabilities` that reaches a
network, and those members). The twenty-eight Orivon sources that state `runnable`, the default hosting, the reserved names, the
two-letter labels, the manifest size limit, the reach table, the label pattern, the engine rule, the https: address rule, the six rules that read an address
or a file of a data integration (the search `url`, the `endpoint` of a data source, the root's `support`, the `feed` and `address`, the bucket of a verdict),
the host of a folder loaded for testing, the script sources of a registered site's pages, the ports a pattern must write as one number, the six files that list the keys of `capabilities` and the reader of an
integration's own `capabilities` are recorded under
`scripts/sync/compat-inputs/<short sha>/` and read with the TypeScript parser; when any changes shape
the sync stops and says what changed, so the table never holds a guess.

## Validate a module

```ts
import { validateModule } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'

/** The module the JSON text holds, or the problems that keep it from being one, each with its path. */
export function readModule (text: string): StandardModule | readonly string[] {
  const result = validateModule(JSON.parse(text))
  return result.ok ? result.module : result.errors
}
```

## Run the vectors of a code

```ts
import { createOfficialRegistry, runConformance } from '@orivon/standards'
import type { ConformanceReport } from '@orivon/standards'

type Implementation = Readonly<Record<string, (...args: readonly unknown[]) => Promise<unknown>>>

/** Runs the official vectors of `code` against an implementation, function by function; undefined when Orivon has no such code. */
export async function runVectors (code: string, implementation: Implementation): Promise<ConformanceReport | undefined> {
  const module = createOfficialRegistry().lookup(code)
  if (module === null) return undefined
  return runConformance(module, async (fn, args) => {
    const call = implementation[fn]
    if (call === undefined) throw new Error(`the implementation has no function ${fn}`)
    return call(...args)
  })
}
```

A refusal is an error with a `code` (`'invalid'`, `'denied'`, `'unavailable'`, `'timeout'` or `'limit'`). The
report counts `passed` of `ran`, how many of those `answered` with a value and not a refusal, `skipped`
vectors and each `failed` one with its reason.

## Type an implementation

```ts
import type { Codes } from '@orivon/standards/codes'

type Resolve = Codes['NAMES_0_3']['resolve']

/** What `resolve` of `NAMES_0_3` takes and answers, from the standard itself. */
export const resolve: (...args: Resolve['args']) => Promise<Resolve['result']> = async () => ({
  ownerDefault: null,
  records: [{ type: 'ipv4', value: '93.184.216.34' }],
  provenance: { by: 'example', proven: false }
})
```

The three examples are compiled by `npm run typecheck` and run by `npm test`, from `tests/consumer/`.

## Running from source

Every file, copied or written here, is plain TypeScript that Node's type stripping runs: a Node process (22.18 or newer)
imports the package directly, with no flag, and `npm test` runs it through vitest as well. `erasableSyntaxOnly` is on, so a
copy that needs more (a parameter property, an enum) fails the typecheck. Its own `tsconfig.json` checks
the sources with no Node types, so a Node global in them is an error, and `tsconfig.tests.json` checks the tests with them.

Licence: [MIT](../../LICENSE-MIT). It is a library a developer takes into their own project. The files copied from Orivon are covered by the grant in [`NOTICE`](NOTICE).
