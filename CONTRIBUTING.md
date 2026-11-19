# Contributing

A contribution to this repository is one of four things: a **template** (a starter for one
integration type), a **doc fix**, a **guard** (a `check:*` script under `scripts/` with its test),
or a **change to the command line**. A change to a template or to the command line is also taken
through `npm run smoke`, which runs every template through the path a developer takes.

## Making a change

```bash
git clone <this repository>
cd orivon-sdk
npm install
```

Then make the change, and before you open a pull request:

```bash
npm run typecheck && npm test && npm run check && npm run smoke
```

Say in the pull request what you ran and what you saw. A change to a guard says which violation its
new test shows failing.

## Code

- TypeScript, run directly by Node 22.18 or newer: there is no build step, so relative imports
  carry the `.ts` extension and nothing that needs code generation (`enum`, `namespace`,
  decorators) is allowed.
- No file over 500 lines, 800 for tests. A file's header holds at most 25 lines of comment.
- Comments say why, never what.
- Dependencies: the root has `typescript`, `vitest` and `@types/node`, all for development; `packages/sdk` has five
  runtime dependencies for `pack`, each with its reason in its README. No native modules.
- A file `SOURCE.json` lists is synced from Orivon and never edited by hand: refresh it with
  `npm run sync -- <orivon checkout> --commit <sha>`. When Orivon's file is wrong, the fix is a
  change on the Orivon side; say what is wrong in the pull request or an issue.

## Docs, templates and skills

They are published as they are, so they name nothing that is not public:
`npm run check:public-words` fails on a word of a list the maintainers keep outside the repository
(`.private-words.json`, or the file `ORIVON_SDK_PRIVATE_WORDS` names), so a fork without that list
cannot run it: the maintainers do. They say what is true now and never who decided it, and each
sentence says which scope it bounds.

## Licence of your contribution

This repository is under the [Business Source License 1.1](LICENSE), and each version becomes
AGPL-3.0-only a year after its release. The packages `@orivon/contracts`, `@orivon/standards` and
`@orivon/integration` and the templates are under the [MIT licence](LICENSE-MIT). The licence also
lets the Licensor offer other terms. For all of that to stay possible, opening a pull request
means that you confirm you wrote the contribution, or otherwise have the right to submit it, and
that you license it as follows:

- A contribution to an MIT package or to a template is licensed under the MIT licence, the same
  as the code it joins.
- Any other contribution is licensed to the Licensor, Davide Martinico, under a perpetual,
  worldwide, non-exclusive, royalty-free and irrevocable licence to use, change and distribute it,
  on its own or as part of the Orivon SDK, under any terms, the Business Source License 1.1 and
  AGPL-3.0-only included.

Code someone else wrote keeps its own licence, stated beside it.

## Security

Please do not open a public issue for a vulnerability: [`SECURITY.md`](SECURITY.md).
