# orivon-sdk: agent operating instructions

**Read [`README.md`](README.md) first.** This file adds only what is specific to working here as an
agent.

| Read | Before |
|---|---|
| `README.md` | anything: what this repository is, what is built today and what is planned |
| `CONTRIBUTING.md` | changing a template, a doc, a guard or the command line |
| `scripts/lib.ts` and the `scripts/check-*.ts` beside it | adding or changing a guard |
| `scripts/sync/manifest.ts` | what is synced and from where: changing a copied file's source, or adding one |
| `packages/standards/README.md` | the official codes, the conformance runner and the two generated files (`generated/codes.ts`, `generated/compat.json`) |
| `packages/integration/README.md` | the page runtime, its types and the Node test host |
| `packages/orivon-sdk/README.md` | the package a developer installs: its specifiers, and the files `npm run generate:orivon-sdk` writes and `npm run check:orivon-sdk` holds |
| `packages/sdk/README.md` | the command line: its commands, the project file `orivon.json`, the exit codes and where each rule lives |
| `templates/<name>/template.json` | changing a template: its questions, the files that hold placeholders, the vendored runtime and the frozen CID |
| `scripts/docs.test.ts` and `scripts/check-docs-links.ts` | changing a page of `docs/` or `skills/`: what each page is held to, in the code it describes |
| `SECURITY.md` | touching anything that reads a file, runs a process or handles an address |

This repository is the developer half of Orivon's integrations. The browser, the capability API
(`orivon.*`) and the contracts are written in the Orivon repository; the SDK is a consumer of them,
never a second copy.

## The load-bearing rule

**A synced directory is never edited by hand, and neither is a generated file.** Where this
repository carries a file taken from Orivon, `SOURCE.json` lists it and `scripts/sync/manifest.ts`
says where it comes from; the only change is `npm run sync -- <orivon checkout> --commit <sha>`, and
the commit is a sha, never a branch name. The sync then writes `packages/standards/generated/codes.ts`
and `compat.json` from the copies (`scripts/sync/gen-code-types.ts`, `gen-compat.ts`), and
`check:synced` rebuilds both and fails on a difference. The generators read Orivon's TypeScript with
the compiler's parser and stop the sync, naming what changed, when a shape they rely on has moved. If Orivon's file is wrong, the fix belongs in Orivon: write the owner a prompt for the
Orivon side saying what is wrong and why, and leave the synced file as it is. A hand edit survives
until the next sync and then silently disappears, and `npm run check:synced` fails on it at once.
The Store site's listing reader (`packages/sdk/src/synced-store/`) is a second source, synced with
`--store <store checkout> --store-commit <sha>` and recorded under `store` in `SOURCE.json`; the same rule holds.
`SOURCE.json` also records whether that commit is reachable from the public Orivon repository
(`published`); `--allow-unpublished` copies one that is not, for development, and `check:published`
refuses such a record at release time. The compatibility line (`Synced from Orivon <version>
(<short sha>)` for a commit a release tag names, `Synced from Orivon at <short sha> (no release)`
otherwise) is written by the sync on the pages `COMPAT_PAGES` in `scripts/sync/readme-line.ts`
names: `README.md`, `packages/contracts/README.md` and `packages/standards/README.md`;
`check:version` fails when it and `SOURCE.json` disagree.

## Rules

1. **Nothing private in any file this repository tracks.** It is published as it is.
2. **Pages say what is true now**, never who decided it or how it got there; change history is
   git's job.
3. **Say which scope a sentence bounds**: this repository, this step, or the SDK as planned. A
   reader cannot recover which you meant from context.
4. **Comments earn their place**, no source file over 500 lines (800 for tests), one home per
   fact, one implementation per idea. `npm run check:size`, `npm run check:comments`.
5. **No secrets, ever.** `npm run check:no-secrets`.
6. **One version.** The six packages carry the root's version. `npm run check:version`.
7. **No native modules, ever, and no dependency without a written reason.** The root holds development
   dependencies only (`typescript`, `vitest`, `@types/node` and `@webgpu/types`); `packages/sdk` has fourteen runtime
   dependencies from outside this repository, five for `pack`, `tldts` for `check`'s namespace warning and its refusal of a `*.` host over a public suffix, `parse5` for fitting
   pages, `orivon-buffer` for a project that has another `buffer` installed, three `xterm` packages for the terminal a
   program runs in, `typescript` for reading a project's source, `esbuild-wasm` for the SDK's own bundler and `orivon-shim` for the
   Node and Electron modules a site imports, each pure JavaScript (WebAssembly counts) with its reason in `packages/sdk/README.md`.
8. **A template is a project a developer edits: plain JavaScript, no build, MIT, nothing hardcoded that `init` fills.**
   Every value `init` asks for is a `{{placeholder}}` in a file `template.json` lists, with a default that meets its own
   pattern; `npm run smoke` and `packages/sdk/tests/scaffold.test.ts` fail on a placeholder no prompt answers or a file
   not listed. The one exception to plain JavaScript and no build is `templates/component-rust/`: Rust, built into a WebAssembly
   component by the developer's own toolchain, as its README says; `npm run smoke` skips that build. The second is the framework
   templates (`template.json` kind `web3site`, `templates/web3site-<framework>/`): a Web3site is built by its framework, so each is
   that framework's project in TypeScript, with its build and its dependencies, each pinned to one exact version with its reason in
   the template's README, so a project written today installs the same code tomorrow. Its JavaScript twin (`-js`) is generated
   from it by `npm run generate:templates` and held by `npm run check:templates`, never edited. `init` writes one in a folder that
   holds no project and runs the folder's package manager to install it: a new project needs its framework installed before
   `start`, and this install is the one thing `init` fetches from the network.
9. **A page says what the code does, and a test holds it.** A table or a number in `docs/` that a file of this repository
   defines is checked against that file (`scripts/docs.test.ts`); a link into Orivon's repository names a path the sync
   knows or one `scripts/doc-link-allowlist.json` explains (`npm run check:docs-links`); every page says which Orivon it
   holds for, and a page that cannot be checked says *provisional*.

## This repository has no build step

Node 22.18 or newer runs the TypeScript directly by stripping its types. Two consequences:

- **Relative imports carry the `.ts` extension**: `import { walk } from './lib.ts'`.
- **No TypeScript that needs code generation**: no `enum`, no `namespace`, no parameter
  properties, no decorators. Use string-literal unions and plain assignment; `tsc` refuses the
  rest (`erasableSyntaxOnly`). The files synced from Orivon follow the rule too, so every package's
  `tsconfig.json` keeps it on and Node runs the command line with no flag.

- **One JavaScript file**: `packages/integration/src/index.js` is plain JavaScript with no imports, because a developer
  copies it into their site. Its types are `index.d.ts` beside it, written by hand, and `tests/exports.test.ts` keeps
  the two lists of exports equal. `packages/integration` has its own `tsconfig.json` (`checkJs` on) and is left out of
  the root one, because its test host imports `orivon-standards`.

The packages are emitted to plain JavaScript only when a release is cut, never in a normal change: `npm run build:packages`
writes `dist/` (the compiler leaves `.ts` specifiers in declaration files, so the build rewrites them), `npm run stage:packages`
lays each package out in `out/release/` with a `package.json` that names `dist/` and `templates/` copied into `orivon-cli`,
and `npm run verify:packed` uses the tarballs alone. The `package.json` files in `packages/` are never switched to `dist/`,
and `bin/orivon-sdk.js` loads `dist/` when it is there and `src/cli.ts` from a clone.

## Verifying

```bash
npm run typecheck && npm test && npm run check && npm run smoke
```

`npm run smoke` runs every template under `templates/` through the path a developer takes (`init` with the default
answers, then `check`, `test`, `hash --check`, `pack` and `listing`, then the project's own vitest file) and compares the
packed CID with `smoke.cid` in the template's `template.json`. A template or the page runtime that changes on purpose
changes that CID: freeze the new one there. A template's own `smoke.test.ts` runs the same path, so a lone `vitest` run
covers it. A framework template takes the path of the Web3sites page instead (`scripts/smoke-web3site.ts`): `init` installs
its dependencies from npm, or npm's cache, at the versions of its `smoke.lock.json`, then `build`, `check` and `pack` give the
CID, and the page's first example is type-checked, built and detected; after a version changes, write the lock again with
`node scripts/smoke-templates.ts --lock <name>`. `scripts/verify-packed.test.ts` runs `npm run verify:packed` (which needs `tar` and `npm`, and no network) under `npm test`.

**A gate that has never failed is not a gate.** When you add a guard, write its test with a
fixture that passes and one that fails, and watch it fail before you commit it. Never change a
guard, a limit or a fixture to make a change pass: fix the change.

## When the work is done

**Merge it into `main` yourself, without waiting to be asked.** Work is not done while it sits on a branch or in a
worktree outside `main`. Once the four commands above pass on your branch, merge it into `main` (a fast-forward when it
can be one), run them again on `main`, and fix there whatever fails. Merge only your own work: changes another agent has
not committed stay as they are in its checkout.

**`main` is never pushed to the `public` remote.** The public repository's history is a rewrite of this one that leaves
out the first commit's `scripts/private-words.json`. `main` holds both histories, so a push there would publish what the
rewrite removed.
