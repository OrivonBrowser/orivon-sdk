# web3site-svelte

What `orivon-sdk init` writes in a folder that holds no project yet, when the answer is Svelte: a Web3site on Vite.
`web3site-svelte` is the project in TypeScript. `web3site-svelte-js` is the same project in JavaScript, which `npm run
generate:templates` makes from the first by taking the types out (the `.ts` files become `.js` files, each `<script lang="ts">`
block a `<script>` block, and there is no `tsconfig.json`): edit `web3site-svelte`, never the twin, and `npm run
check:templates` fails on a twin that is not what it makes.

## What init writes

| File | What it holds |
|---|---|
| `index.html` | The one page, which loads `src/main.ts` |
| `src/main.ts` | Mounts `App.svelte` |
| `src/App.svelte` | The page's component, which a developer replaces with their own: a clock whose timer `onMount` opens and closes in the function it returns |
| `vite.config.ts` | Vite with the Svelte plugin, and no other setting |
| `tsconfig.json` | Strict TypeScript for the page, with Node's types (a component may import `node:http`), Vite's and Svelte's |
| `orivon.json` | `{"framework": "svelte"}`, the one setting that is not a default |
| `package.json` | Merged into the folder's own: init adds each script and dependency the file lacks, keeps every key it already has, and says what it added; it adds `orivon-sdk` too, at its own version, when no dependency list names it |
| `.gitignore` | `node_modules/`, `dist/` and `.orivon/`, added to the folder's own when it has one |

Svelte has no router of its own: a project that wants routes adds one that keeps them after the `#`. `template.json`,
`smoke.test.ts`, `smoke.lock.json`, this README and `LICENSE` stay here. `smoke.lock.json` is the lock `npm run smoke`
installs from, so the CID `template.json` freezes holds: after a change of a version, write it again with
`node scripts/smoke-templates.ts --lock web3site-svelte`. Init writes nothing over a file the folder holds: it names
each one it would have written and writes nothing at all. Then it runs the install of the package manager the folder already
uses (npm when it shows none).

## Pinned versions

Every dependency is one exact version, so a project written today installs the same code tomorrow. Svelte compiles each
component into the page, so every package is a development dependency.

| Package | Version | Why |
|---|---|---|
| `svelte` | 5.60.2 | The current Svelte, with runes (`$state`) |
| `vite` | 8.4.2 | The current Vite, on Rolldown, which bundles a page's own `require()` with nothing set |
| `@sveltejs/vite-plugin-svelte` | 7.3.3 | The Svelte plugin for Vite 8: `.svelte` files, and hot reload while you edit |
| `typescript` | 5.9.3 | The version `orivon-sdk` reads a project's source with, so the type check and the SDK read the code the same way |
| `svelte-check` | 4.7.9 | The type check of `.svelte` files (`npx svelte-check`), which `tsc` alone does not read |
| `@types/node` | 24.19.5 | Node 24's types, for the Node modules a component imports: the Node a Web3site's page gets is Node 24's |

The JavaScript twin has no `typescript`, no `svelte-check`, no `@types/` package and no `tsconfig.json`.

## Licence

The files of this template are under the MIT licence in `LICENSE`.
