# web3site-next

What `orivon-sdk init` writes in a folder that holds no project yet, when the answer is Next.js: a Web3site that Next.js
writes as a static export. `web3site-next` is the project in TypeScript. `web3site-next-js` is the same project in
JavaScript, which `npm run generate:templates` makes from the first by taking the types out (`.jsx` files, `next.config.js`,
and no `tsconfig.json`): edit `web3site-next`, never the twin, and `npm run check:templates` fails on a twin that is not what
it makes.

## What init writes

| File | What it holds |
|---|---|
| `app/layout.tsx` | The root layout every Next.js project has: the `<html>` and `<body>` around the page, and its title |
| `app/page.tsx` | The page's component, which a developer replaces with their own: a clock whose effect closes, in its cleanup, the timer it opens. It begins with `'use client'`, as every file that imports a Node or Electron module must |
| `next.config.ts` | The three settings a Web3site needs (`output: 'export'`, `images: { unoptimized: true }`, and `generateBuildId` returning the commit), passed through `withOrivon` from `orivon-sdk/next`, which sends a page's Node and Electron imports to the shim under Turbopack and under webpack |
| `tsconfig.json` | Strict TypeScript, with every option Next.js adds on a first run already there, so Next.js leaves the file as written |
| `orivon-env.d.ts` | Names orivon-sdk's types (`orivon-sdk/globals` and `orivon-sdk/types/electron`), so the global `orivon` is typed in every file with nothing imported, and so is `electron`, which a component imports with no Electron installed. Next.js writes `next-env.d.ts` again on each run, so they are named in a file of their own, which `tsconfig.json` includes as it includes every `.ts` file |
| `orivon.json` | `{"framework": "next"}`, the one setting that is not a default |
| `package.json` | Merged into the folder's own: init adds each script and dependency the file lacks, keeps every key it already has, and says what it added; it adds `orivon-sdk` too, at its own version, when no dependency list names it |
| `.gitignore` | `node_modules/`, `.next/`, `out/`, `dist/` and `.orivon/`, added to the folder's own when it has one |

`template.json`, `smoke.test.ts`, `smoke.lock.json`, this README and `LICENSE` stay here. `smoke.lock.json` is the lock
`npm run smoke` installs from, so the CID `template.json` freezes holds: after a change of a version, write it again with
`node scripts/smoke-templates.ts --lock web3site-next`. Init writes nothing over a file the folder holds: it names
each one it would have written and writes nothing at all. Then it runs the install of the package manager the folder already
uses (npm when it shows none).

## The commit

`generateBuildId` reads the commit with `git rev-parse HEAD`, so one commit builds the same bytes every time and the site
keeps its address. A build therefore needs a commit: in a folder with none, `orivon-sdk build` stops and says to run
`git init` and commit once. `orivon-sdk start` needs none, because `next dev` asks for no build id.

## Pinned versions

Every dependency is one exact version, so a project written today installs the same code tomorrow.

| Package | Version | Why |
|---|---|---|
| `next` | 16.5.1 | The current Next.js. Turbopack is its bundler for `next dev` and for `next build`, and its build of one commit writes the same bytes whatever folder the project is in |
| `react`, `react-dom` | 19.3.1 | The current React, which Next.js 16 runs on |
| `typescript` | 5.9.3 | The version `orivon-sdk` reads a project's source with, so `tsc` and the SDK read the code the same way |
| `@types/node` | 24.19.5 | Node 24's types, for the Node modules a component imports: the Node a Web3site's page gets is Node 24's |
| `@types/react` | 19.3.3 | React 19's types |
| `@types/react-dom` | 19.3.0 | React DOM 19's types |

The JavaScript twin has no `typescript`, no `@types/` package and no `tsconfig.json`.

## Licence

The files of this template are under the MIT licence in `LICENSE`.
