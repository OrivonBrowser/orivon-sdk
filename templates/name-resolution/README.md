# {{name}}

A name resolver for Orivon: it answers `{{codes}}` for the names under `{{namespace}}` from a table you edit, in a hidden
page the browser runs when a site asks for one of those names. The package is `{{package}}`. Plain JavaScript, no build step.

## What to edit

| File | What it holds |
|---|---|
| `site/names.js` | the table: the label before `{{namespace}}`, then the records it points to |
| `site/resolver.js` | the answer: the name check, the `progress` line, the refusal for what is not a name |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name` and `namespaces` |
| `orivon-sdk.json` | the fields of the Store listing only you can write: `listing.git` first, then `description` and the rest |
| `test/resolver.test.ts` | the assertions about your table |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited; `orivon-sdk doctor` says when it is older than the SDK's own. The manifest has no
`package` block yet: it arrives with packages. `{{namespace}}` must not be a name the browser keeps for special use, and `check` refuses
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

`test/resolver.test.ts` adds the assertions about your own table. It runs with vitest and the SDK's test host:
`npm install --save-dev vitest @orivon/integration`, then `npx vitest run`.

## Load it in Orivon

In Orivon, Settings > Developer, turn on "Unpacked integrations" once. Then Settings > Integrations > Unpacked > Add folder... and
choose `site/`. The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints. After an edit, run `orivon-sdk hash`
and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>` (the draft's `reproduce` line checks that tag out). Then `orivon-sdk hash`, `orivon-sdk pack` and
`orivon-sdk listing`, and in the Store's publish page pick the `site/` folder and paste the draft's fields. The SDK's `docs/publishing.md`
(planned) covers the publisher account, the fee and keeping the bundle reachable; `docs/testing.md` (planned) and `docs/getting-started.md`
(planned) cover the rest of this path.

## Another project from this template

`orivon-sdk init <dir> --template name-resolution` asks `package`, `name`, `namespace` and `codes`. Each is also a flag (`--codes NAMES_0_3`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
