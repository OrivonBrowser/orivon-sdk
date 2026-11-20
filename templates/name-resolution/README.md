# {{name}}

A name resolver for Orivon: it answers `{{codes}}` for the names under `{{namespace}}` from a table you edit, in a hidden
page the browser runs when a site asks for one of those names. The package is `{{package}}`. Plain JavaScript, no build step.

## What to edit

| File | What it holds |
|---|---|
| `site/names.js` | the table: the label before `{{namespace}}`, then the records it points to |
| `site/resolver.js` | the answer: the name check, the `progress` line, the refusal for what is not a name |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `namespaces` and `onTheFly` |
| `orivon-sdk.json` | the fields of the Store listing only you can write: `listing.git` first, then `description` and the rest |
| `test/resolver.test.ts` | the assertions about your table |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited; `orivon-sdk doctor` says when it is older than the SDK's own. The manifest's optional `package` block is a field the next Orivon reads: the Orivon this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target reads it. `{{namespace}}` must not be a name the browser keeps for special use, and `check` refuses
those.

## The commands

```
orivon-sdk check      # the manifest as the browser reads it
orivon-sdk test       # the official vectors of {{codes}}, run through the browser's own host
orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
orivon-sdk hash       # after an edit to anything under site/
orivon-sdk pack       # out/{{package}}-<version>.car, the CID and the pkg-hash
orivon-sdk listing    # out/listing.draft.json, judged by the Store's own reader
```

`test/resolver.test.ts` adds the assertions about your own table, and runs with vitest and the SDK's test host. Set it up in this order:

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
and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>` (the draft's `reproduce` line checks that tag out). Then `orivon-sdk hash`, `orivon-sdk pack` and
`orivon-sdk listing`, and in the Store's publish page pick the `site/` folder and paste the draft's fields. [Testing](https://github.com/Sp3rick/orivon-sdk/blob/main/docs/testing.md) and [getting started](https://github.com/Sp3rick/orivon-sdk/blob/main/docs/getting-started.md) cover the rest of this path.

Besides the draft, the Store's publish page asks three things of you, and [the publishing page](https://github.com/Sp3rick/orivon-sdk/blob/main/docs/publishing.md) explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template name-resolution` asks `package`, `name`, `namespace` and `codes`. Each is also a flag (`--codes NAMES_0_3`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
