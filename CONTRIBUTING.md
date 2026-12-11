# Contributing

A contribution to this repository is one of four things:

| Kind | Where | Also run |
|---|---|---|
| A **template**, the starter for one integration type | `templates/<name>/` | `npm run smoke` |
| A **change to the command line** | `packages/sdk/` | `npm run smoke` |
| A **guard**, a `check:*` script with its test | `scripts/` | its test, failing first |
| A **doc fix** | `docs/`, the READMEs, `skills/` | `npm run check:docs-links` |

`npm run smoke` takes every template through the path a developer takes: `init` with the default answers, then `check`,
`test`, `hash --check`, `pack` and `listing`, then the project's own test. It compares the packed CID with `smoke.cid` in the
template's `template.json`; a template that changes on purpose changes its CID, and you freeze the new one there. A
template that holds a desktop shell is then built again after `init --desktop`, with a row of its own. No Electron is
started for it, and no CID is frozen: that site holds the shim's runtime, which changes with the shim.

## Making a change

```bash
git clone <this repository>
cd orivon-sdk
npm ci
```

`npm ci` installs exactly what `package-lock.json` holds, as CI does. A change to a dependency is `npm install <name>`, which
writes the lock, and `npm run check:lock` reads it. npm 11.6.1 and 11.6.2 write the lock without the entries `@emnapi/core`
and `@emnapi/runtime`, which an optional package of another system lists, and the other versions refuse such a lock: under those
two, do not commit a lock that `npm install` rewrote (`git checkout package-lock.json`), or update npm.

Before you open a pull request:

```bash
npm run typecheck && npm test && npm run check && npm run smoke
```

Say in the pull request what you ran and what you saw. A change to a guard says which violation its new test shows
failing.

## The checks

`npm run check` runs every guard in turn and stops at the first failure. Each has a test that shows it failing.

| Guard | Fails when |
|---|---|
| `check:size` | A source file passes 500 lines (800 for a test), or a page a developer reads passes 12 KB |
| `check:comments` | A file opens with more than 25 lines of comment before its first line of code |
| `check:no-secrets` | A file, ignored ones included, holds a provider token, a private key or a seed phrase |
| `check:public-words` | A tracked file holds a word of the private list (below) |
| `check:version` | A package's version differs from the root's, or a page's `Synced from Orivon` line differs from `SOURCE.json` |
| `check:licence-files` | A package would publish without the `LICENSE` its `license` field names, or an MIT one without its `NOTICE` |
| `check:synced` | A copied file differs from `SOURCE.json`, a copy has no record, or the generated files differ from what the copies yield |
| `check:pure` | A copied file imports anything but a sibling in its package or `@orivon/contracts` |
| `check:ambient` | The globals of `@orivon/contracts` disagree with what the contracts say |
| `check:docs-links` | A link of a page names no file, or a link into Orivon's repository names another commit or a path not synced or allowlisted |
| `check:lock` | An entry of `package-lock.json` lists a dependency, optional dependency or peer that no entry holds, so `npm ci` would refuse the lock; it reads the lock's own entries, not `package.json` or the versions in range, so a pass is not `npm ci` taking the lock |

Two guards need more than the tree:

- **`check:public-words`** reads the private list from `.private-words.json` at the root (ignored by git) or the file
  `ORIVON_SDK_PRIVATE_WORDS` names, and fails when there is none: the list would name what it keeps out, so it is never in
  the tree. CI writes it from the repository secret `PRIVATE_WORDS`. A hit in a file copied from Orivon is a warning, since
  only Orivon can fix it, and fails with `--strict`, which the release runs.
- **`check:docs-links`** accepts a link into Orivon's repository only at the commit `SOURCE.json` records, and only to a
  path a copied file comes from or one [`scripts/doc-link-allowlist.json`](scripts/doc-link-allowlist.json) lists with its
  reason. `--against <orivon checkout>` asks that checkout whether each path exists at that commit. A template's README and
  a skill are copied out of this repository, so they link its pages by their address in `main`.

## The pages of the build section

The five pages under `packages/sdk/tests/synced-docs/docs/build/` say what the SDK does, and `packages/sdk/tests/docs-pages-<page>.test.ts`
holds each promise of a page to the code: a command line, an `orivon.json` block, a printed block, a table row. One promise is one
`it`, named `<page>.mdx:<line> <what it says>`. A row the code keeps is written `holds(...)`. A row it does not keep yet is written
`fails(...)`, which runs as `it.fails`: the run stays green while it fails and turns red the moment it passes, and the way out is to
change that call to `holds`. `ORIVON_DOCS_ROWS=live` runs every `fails` row as a plain test, to read why it fails.
`npm run docs:rows` prints how many rows each page has, how many still expect to fail, and which.

## The sync

The SDK copies what it takes from Orivon, never rewrites it, so its answers are the browser's. The README's section
[Where the rules come from](README.md#where-the-rules-come-from-the-sync) says why, for a developer. This is how.

```bash
npm run sync -- <orivon checkout> --commit <sha>
```

1. It copies the files [`scripts/sync/manifest.ts`](scripts/sync/manifest.ts) lists from that commit, and records each with
   its hash in [`SOURCE.json`](SOURCE.json). The commit is a sha, never a branch.
2. It writes two files from the copies, in `packages/standards/generated/`: a TypeScript type for every official code, and
   the compatibility table, which says what each synced Orivon runs.
3. It writes the commit into the `Synced from Orivon` line of the READMEs and into every link to Orivon's repository.

| Option | What it does |
|---|---|
| `--store <store checkout> --store-commit <sha>` | Also copies the Store site's listing reader into `packages/sdk/src/synced-store/`, recorded under `store` |
| `--docs <docs checkout> --docs-commit <sha>` | Also copies the pages of the build section of the documentation, their examples and the support table into `packages/sdk/tests/synced-docs/`, recorded under `docs`; the conformance tests of `packages/sdk/tests/docs-pages-*.test.ts` read them |
| `--allow-unpublished` | Copies a commit the public Orivon main does not hold, for development; `SOURCE.json` then says `published: false` |
| `--public-remote <name>` | The remote that holds the public Orivon main, `origin` by default |

**A copied file is never edited by hand.** If Orivon's file is wrong, the fix is in Orivon: say what is wrong in the pull
request or an issue. A hand edit lasts until the next sync, and `check:synced` fails on it at once.

**The version.** The Orivon version recorded is that of the `v<semver>` tag on exactly the synced commit. A commit no tag
names is shown as `Orivon at <short sha> (no release)`. The answer depends on the tags the checkout has fetched.

**Checking a sync.** `node scripts/check-synced.ts --against <orivon checkout>` rebuilds every copy from the recorded commit
and compares each byte; `--against-store <store checkout>` does the same for the Store's reader and `--against-docs <docs checkout>` for the documentation pages.

## Releasing

[`release.yml`](.github/workflows/release.yml) is started by hand with a tag (`v<version>`) and a `publish` switch, off by
default. In order, it:

1. runs CI's checks and the release's own: `check:published` (the synced commits are public, the compatibility table holds
   no unpublished entry, and `PRE-RELEASE.md` is gone), `check:public-words --strict`, and `check:docs-links --against` the
   public Orivon;
2. builds the packages that are TypeScript to `dist/` (`npm run build:packages`) and lays all six out with a `package.json` that names
   `dist/` where a package has one (`npm run stage:packages`; `orivon-sdk` is plain JavaScript and has none); the source `package.json` files keep naming `.ts`;
3. installs the packed tarballs alone, as a consumer meets them (`npm run verify:packed`);
4. with `publish` on, runs `npm publish --provenance --access public`, which needs the secret `NPM_TOKEN`.

[`sync.yml`](.github/workflows/sync.yml), also by hand, syncs from the commits it is given and opens a pull request labelled
`sync`; its header names the optional secrets `SYNC_TOKEN` and `STORE_TOKEN`.

## Code

- TypeScript, run directly by Node 22.18 or newer: relative imports carry the `.ts` extension, and nothing that needs code
  generation (`enum`, `namespace`, parameter properties, decorators) is allowed.
- Comments say why, never what.
- Dependencies: the root has `typescript`, `vitest` and `@types/node`, all for development; `packages/sdk` has ten runtime
  dependencies (five for `pack`, `tldts` for `check`, `parse5` for fitting pages, `typescript` for reading source, `esbuild-wasm`
  for bundling and `@orivon/shim` for the Node and Electron modules a site imports), each with its reason in its README. No native modules.

## Docs, templates and skills

They are published as they are, so they name nothing that is not public (`check:public-words`). They say what is true now,
never who decided it, and each sentence says which scope it bounds.

## Licence of your contribution

This repository is under the [Business Source License 1.1](LICENSE), and each version becomes AGPL-3.0-only a year after its
release. The packages `@orivon/contracts`, `@orivon/standards`, `@orivon/integration`, `@orivon/site` and `orivon-sdk` and the templates are under the
[MIT licence](LICENSE-MIT). The licence also lets the Licensor offer other terms. For all of that to stay possible, opening a
pull request means that you confirm you wrote the contribution, or otherwise have the right to submit it, and that you
license it as follows:

- A contribution to an MIT package or to a template is licensed under the MIT licence, the same as the code it joins.
- Any other contribution is licensed to the Licensor, Davide Martinico, under a perpetual, worldwide, non-exclusive,
  royalty-free and irrevocable licence to use, change and distribute it, on its own or as part of the Orivon SDK, under any
  terms, the Business Source License 1.1 and AGPL-3.0-only included.

Code someone else wrote keeps its own licence, stated beside it.

## Security

Please do not open a public issue for a vulnerability: [`SECURITY.md`](SECURITY.md).
