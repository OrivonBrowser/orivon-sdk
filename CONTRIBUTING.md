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
template's `template.json`; a template that changes on purpose changes its CID, and you freeze the new one there.
Next.js makes one of two sites of the same files on Linux and macOS, and a third on Windows: `smoke.otherCids` freezes those too. A
desktop template (`kind` `desktop`) installs from its `smoke.lock.json`, then `build` and `check`, and compares the
sha256 of the worker's bundle with `smoke.workerSha256`. The lock is written without the plugin `orivon-bare-wasm`:
`ORIVON_BARE_WASM` names its folder, and without it the run ends after the install; `ORIVON_SHIM_ROOT` can name an
orivon-shim to build with. After a dependency changes, write the lock again with
`node scripts/smoke-templates.ts --lock <name>`. A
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
| `check:version` | A package's version differs from the root's, or a page's `Synced from Orivon` line differs from `SOURCE.json` |
| `check:licence-files` | A package would publish without the `LICENSE` its `license` field names, or an MIT one without its `NOTICE` |
| `check:synced` | A copied file differs from `SOURCE.json`, a copy has no record, or the generated files differ from what the copies yield |
| `check:pure` | A copied file imports anything but a sibling in its package or `orivon-contracts` |
| `check:ambient` | The globals of `orivon-contracts` disagree with what the contracts say |
| `check:docs-links` | A link of a page names no file, or a link into Orivon's repository names another commit or a path not synced or allowlisted |
| `check:lock` | An entry of `package-lock.json` lists a dependency, optional dependency or peer that no entry holds, so `npm ci` would refuse the lock; it reads the lock's own entries, not `package.json` or the versions in range, so a pass is not `npm ci` taking the lock |
| `check:publish-workflow` | The copy of the [orivon-publish](https://github.com/OrivonBrowser/orivon-publish) workflow that `release github-ipns` writes was edited by hand, or differs from the template's tag `v1` (read from GitHub, or `--against <checkout>`; with neither it says that it compared nothing). `node scripts/publish-workflow.ts` writes it again, `--from <checkout>` with no network |

One guard needs more than the tree:

- **`check:docs-links`** accepts a link into Orivon's repository only at the commit `SOURCE.json` records, and only to a
  path a copied file comes from or one [`scripts/doc-link-allowlist.json`](scripts/doc-link-allowlist.json) lists with its
  reason. `--against <orivon checkout>` asks that checkout whether each path exists at that commit. A template's README and
  a skill are copied out of this repository, so they link its pages by their address in `main`.

## The display of Linux programs

`packages/site/linux/` (its `README.md` says what is where) is tested by `npm test` where no browser and no compiler are
needed. The other specs run by `npm run test:linux`, which needs Playwright with its Chromium (`npm i --no-save playwright
&& npx playwright install chromium`), and for `keymap` gcc with libxkbcommon's headers (CI runs that one); `tests/orivon/` runs inside a built checkout of Orivon (`tests/orivon/run.mjs`).
The files a build downloads are built by `libs/pack/build.sh`, and `libs/pack/downloads.mjs` writes `downloads.json` from them.

## The pages of the build section

The five pages under `packages/sdk/tests/synced-docs/docs/build/` say what the SDK does, and `packages/sdk/tests/docs-pages-<page>.test.ts`
holds each promise of a page to the code: a command line, an `orivon.json` block, a printed block, a table row. One promise is one
`it`, named `<page>.mdx:<line> <what it says>`. A row the code keeps is written `holds(...)`. A row it does not keep yet is written
`fails(...)`, which runs as `it.fails`: the run stays green while it fails and turns red the moment it passes, and the way out is to
change that call to `holds`. `ORIVON_DOCS_ROWS=live` runs every `fails` row as a plain test, to read why it fails.
`npm run docs:rows` prints how many rows each page has, how many still expect to fail, and which.

## The sync

The SDK copies what it takes from Orivon, never rewrites it, so its answers are the browser's. The versioning page's section
[How the sync works](docs/versioning.md#how-the-sync-works) says why, for a developer. This is how.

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

A GitHub release publishes the packages: publish one for the tag `v<version>` on a commit of `main`, and
[`release.yml`](.github/workflows/release.yml) does the rest. In order, it:

1. checks that the tag names the version of every package and that its commit is on `main`;
2. runs CI on the tag, as a pull request does. Windows and macOS are not part of it: start `ci.yml` by hand with `all_systems` before a release and read what it says;
3. runs the release's own checks: `check:published`, and, for a sync whose commit is recorded as public, that the public Orivon
   holds it and every file a page links to (`check:docs-links --against`);
4. builds the packages that are TypeScript to `dist/` (`npm run build:packages`) and lays all six out with a `package.json` that names
   `dist/` where a package has one (`npm run stage:packages`; `orivon-sdk` is plain JavaScript and has none); the source `package.json` files keep naming `.ts`;
5. installs the packed tarballs alone, as a consumer meets them (`npm run verify:packed`);
6. publishes those tarballs with provenance, in a job that runs nothing else. A version such as `1.2.0-rc.1` goes to the `next` dist-tag.

Started by hand on a tag, it does all but the last step: a way to try a tag before its release. A run that failed is run again from its page
on GitHub (Re-run failed jobs), and passes over what is on npm already.

**No npm token is stored.** npm takes the packages because GitHub vouches for the workflow (npm's trusted publishing): the settings of each of the
six packages on npm name the repository `OrivonBrowser/orivon-sdk`, in that very case, and the file `release.yml`. Renaming the file or the repository
stops publishing until all six are set again, and npm drops a new setting that has published nothing within two days.

**`check:published`** refuses a sync of a commit the public Orivon does not hold, and an entry for one in the compatibility table. While
[`PRE-RELEASE.md`](PRE-RELEASE.md) is in the tree, which says that Orivon has not released integrations yet, both are allowed. Once every synced
commit is public it refuses the page instead, which is then deleted.

[`sync.yml`](.github/workflows/sync.yml), started by hand, syncs from the commits it is given and opens a pull request labelled
`sync`; its header names the optional secrets `SYNC_TOKEN` and `STORE_TOKEN`.

## Code

- TypeScript, run directly by Node 22.18 or newer: relative imports carry the `.ts` extension, and nothing that needs code
  generation (`enum`, `namespace`, parameter properties, decorators) is allowed.
- Comments say why, never what.
- Dependencies: the root has `typescript`, `vitest`, `@types/node` and `@webgpu/types` (the GPU types the display's page
  names), all for development; `packages/sdk` has thirteen runtime
  dependencies (five for `pack`, `tldts` for `check`, `parse5` for fitting pages, `typescript` for reading source, `esbuild-wasm`
  for bundling and `orivon-shim` for the Node and Electron modules a site imports), each with its reason in its README. No native modules.

## Docs, templates and skills

They are published as they are, so they name nothing that is not public. They say what is true now,
never who decided it, and each sentence says which scope it bounds.

## Licence of your contribution

This repository is under the [Business Source License 1.1](LICENSE), and each version becomes AGPL-3.0-only a year after its
release. The packages `orivon-contracts`, `orivon-standards`, `orivon-integration`, `orivon-site` and `orivon-sdk` and the templates are under the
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
