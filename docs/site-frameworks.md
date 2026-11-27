# Frameworks for a site

For a developer whose site is built by Vite, Next.js, Nuxt, SvelteKit, Astro, Angular or another framework `orivon-sdk init` knows: how each is detected, what it needs to write a static site, and what was built and opened in Orivon with it.

Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)). [site-getting-started.md](site-getting-started.md) is the start. A site opened at the root of an address needs no setting for relative addresses; [Opening under a path](#opening-under-a-path) says when one is worth its cost.

## The rows

`init` tries the rows in this order and takes the first that matches, so a framework built on another comes first. It writes the row's `build` and `dev` into `orivon-sdk.json`, or, where a script of your `package.json` runs that command, the script's run (`npm run build`) and its name in the line it prints. It edits no file of the framework: the settings a row needs are printed for you to apply.

<!-- frameworks-table:begin -->
| Framework | Detected by | `build` runs, and writes | `dev` runs, and answers at | Seen | Confirmed |
|---|---|---|---|---|---|
| Next.js | dependency `next`; file `next.config.*` | `next build`, `out` | `next dev`, `http://localhost:3000` | yes | yes |
| Nuxt | dependency `nuxt`; file `nuxt.config.*` | `nuxt generate`, `.output/public` | `nuxt dev`, `http://localhost:3000` | yes | yes |
| SvelteKit | dependency `@sveltejs/kit` | `vite build`, `build` | `vite dev`, `http://localhost:5173` | yes | yes |
| Astro | dependency `astro`; file `astro.config.*` | `astro build`, `dist` | `astro dev`, `http://localhost:4321` | yes | yes |
| React Router | dependency `@react-router/dev`; file `react-router.config.*` | `react-router build`, `build/client` | `react-router dev`, `http://localhost:5173` | no | yes |
| Gatsby | dependency `gatsby`; file `gatsby-config.*` | `gatsby build`, `public` | `gatsby develop`, `http://localhost:8000` | no | no |
| Angular | dependency `@angular/core`; file `angular.json` | `ng build`, `dist/<project>/browser` | `ng serve`, `http://localhost:4200` | yes | no |
| Create React App | dependency `react-scripts` | `react-scripts build`, `build` | `react-scripts start`, `http://localhost:3000` | no | yes |
| Parcel | dependency `parcel` | `parcel build <entry> --public-url ./`, `dist` | `parcel serve {entry}`, `http://localhost:1234` | no | yes |
| Vite | dependency `vite`; file `vite.config.*` | `vite build`, `dist` | `vite`, `http://localhost:5173` | React and Vue | yes |
| plain HTML | file `index.html`, `site/index.html`, `public/index.html`, `www/index.html`, `docs/index.html`; no `build` script | none: the pages are files | none | no build | yes |
<!-- frameworks-table:end -->

*Seen* means a project made by the framework's own tool was taken through `init`, `build`, `check` and `preview`, and the address `preview` printed was opened in Orivon, where the page's own script ran after the site was accepted. Each was built with the setting for relative addresses its row prints, unless its section says it was not. React Router, Gatsby, Create React App and Parcel were not built: their rows are the framework's documentation as `init` prints it.

## Vite

Vite writes a static site with no setting. Seen with vite 8.4.0, a React 19 and a Vue 3 project from `create-vite`: `build` fitted one page and moved nothing; `preview` answered every request 200; the bundle hash was the same on every build. The React project's own `build` script is `tsc -b && vite build`, so `init` writes `npm run build` and the type check runs before `build` copies. `dev` updated the open page in place on a source change, in both. A React Router project built with no `base` showed `/`, `/about` and `/inbox/42`, typed, reloaded and by a click, in `preview` and installed.

## Next.js

The scaffold of `create-next-app` 16.4.6 sets `cacheComponents` and `partialPrefetching`: remove both, or the build fails. Set `output: "export"` in `next.config.*`, and `next build` writes the site to `out`, so the SDK writes `orivon-out` beside it.

Seen with next 16.4.6, two pages, built with the `assetPrefix` below: `build` fitted four pages and moved 12 inline scripts into files, three a page. Two builds of the same source gave two bundle hashes, because Next writes a build id into every page.

## Nuxt

Build with `nuxt generate` (`init` writes it, or `npm run generate`). Then `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  experimental: { entryImportMap: false }
})
```

The default page holds an inline import map, which Orivon refuses once the site holds a grant, so the root renders and a lazy component does not. `build` warns of it on each page and `check` stops with a problem.

Seen with nuxt 4.7.0: with the base setting below, one page and a lazy component, `build` fitted three pages and moved three inline scripts; with none, a project of two pages built four, the second as `about/index.html`, and a click to it, back and a click again worked in `preview` and installed. **A Nuxt site is opened by a name or by a gateway that gives each site an origin of its own, never under a path such as `/ipfs/<cid>/`**: there the router replaces the address, so a later chunk and a reload answer 404. `/_payload.json?_b=<id>` carries a build id, so the bundle hash changes on every build.

## SvelteKit

Three steps. In the project: `npm install -D @sveltejs/adapter-static`. In `vite.config.ts` (`svelte.config.js` before SvelteKit 3, `.js` in a JavaScript project), import the adapter from `@sveltejs/adapter-static` in place of `@sveltejs/adapter-auto`. And create `src/routes/+layout.ts` (`.js` in a JavaScript project) with one line:

```ts
export const prerender = true;
```

Without it the adapter stops the build with "all routes must be fully prerenderable". Seen with kit 3.4.1 and svelte 5.59.2: `build` fitted one page and moved SvelteKit's bootstrap script into a file; a second page, `src/routes/about/+page.svelte`, builds as `about.html` beside `_app/`; `dev` updated the open page in place. `_app/version.json` holds the build time, so every build has another bundle hash. Provisional: `kit.version.name` in the SvelteKit config is documented to fix the version and was not tried here; two builds with it set and one hash would settle it.

## Astro

Astro writes a static site with no setting. Seen with astro 7.4.13, two pages, built with the settings below: `build` fitted both and moved their two inline scripts; the bundle hash was the same on every build. `dev` reloads the whole page on a source change: Astro's behaviour, not the proxy's.

## Angular

`ng build` writes `dist/<project>/browser`. The router uses the history API unless `provideRouter(...)` in `src/app/app.config.ts` gets `withHashLocation()`. Seen with @angular/cli 22.3.0, one page, built with the base below: nothing to move, the same bundle hash on every build, and both lines of the row held as `init` prints them. The router was not exercised (one route), and the row stays unconfirmed. `dev` updated the open page in place.

## Opening under a path

Orivon, `preview`, `dev`, a name and a subdomain gateway serve a site at the root of an address, where no setting for relative addresses is needed. Only a path such as a gateway's `/ipfs/<cid>/` needs one ([site-routing.md](site-routing.md#addresses-of-scripts-and-style-sheets)), and it costs: a relative address is read beside the page, so `./assets/app.js` at `/inbox/42` is asked for as `/inbox/assets/app.js`, a file the site lacks. A route of two parts does not load, and for Next.js and Astro neither does a page in a folder. Apply a setting below only for a site that must open under a path and has neither. `init` prints yours in the line that starts `For relative asset addresses`.

**Vite.** `base: './'` in `vite.config.*`, in the object `defineConfig` takes. The template's icon address (`/icons.svg`) stays root-absolute: found at the root of an origin, a 404 under a path. Cost seen: a React Router project built with it showed `/` and `/about` and a blank page at `/inbox/42`, typed or reloaded, in `preview` and installed; a click from `/` to `/inbox/42` showed it.

**Next.js.** `assetPrefix: "."` for the production build only, a function of the phase, in `next.config.ts`:

```ts
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

export default (phase: string): NextConfig => ({
  output: "export",
  assetPrefix: phase === PHASE_PRODUCTION_BUILD ? "." : undefined,
});
```

`next.config.mjs`, with no types and the name from `next/constants.js`:

```js
import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

export default (phase) => ({
  output: "export",
  assetPrefix: phase === PHASE_PRODUCTION_BUILD ? "." : undefined,
});
```

Three traps, each seen: `(phase)` with no type fails the type check of `next build` in a `.ts` file; `next/constants` with no `.js` is not found in an `.mjs`; and `assetPrefix: '.'` in every phase, or set from `process.env.NODE_ENV`, leaves the page `next dev` serves unhydrated (the second only in a shell that exports `NODE_ENV=production`). Cost: a page in a folder is blank, so leave `trailingSlash` at `false`: the second page is the file `about.html`, and `about/index.html` is blank with this prefix. Addresses of `public/` files written in components (`/next.svg`) stay root-absolute. A route of two parts was not run.

**Nuxt.** Build with `NUXT_APP_BASE_URL=./` in the environment, which writes the entry and the chunks as `./_nuxt/...`. `orivon-sdk build` runs `build.command` as written, so put the variable in front of it in `orivon-sdk.json`, as the project seen did on Linux: `"command": "NUXT_APP_BASE_URL=./ nuxt generate"`. It does not open Nuxt under a path (section Nuxt), and it costs the second page: `nuxt generate` stopped on `/./about (404)`, since Nuxt writes the link as `./about` and its crawler asks for `/./about`; with `crawlLinks: false` and the routes named it built the flat file `about.html`, and a tab opened at `/about.html` showed the page at `/about`: Nuxt's router replaced the address, with no new document. A reload at `/about` showed the home page, in `preview` and installed.

**SvelteKit.** `paths.relative` is `true` by default and writes `./_app/...` (a fallback page always writes absolute ones). Cost seen: a route of two parts built as `inbox/42.html` showed its page when typed as `/inbox/42.html`; typed as `/inbox/42` it showed the home page's markup with no script run, its `./_app/...` files asked for as `/inbox/_app/...` and answered 404. `paths.relative: false` was not built here.

**Astro.** `astro.config.mjs`:

```js
export default defineConfig({
  build: { assetsPrefix: '.', format: 'file' }
})
```

`assetsPrefix: '.'` writes `./_astro/...`, right for a page at the root of the site and for one that is a file beside `_astro/`, and blank for a page in a folder; `format: 'file'` writes `about.html` where the default writes `about/index.html`. `base: './'` writes `/./_astro/`, which the browser reads as `/_astro/`. An address the page writes itself (`/favicon.svg`) stays root-absolute. A route of two parts was not run.

**Angular.** `<base href="./">` in `src/index.html` (`ng build --base-href ./` is the flag). A route of two parts was not run.

## What `dev` showed

Through `orivon-sdk dev`, a Vite React and a SvelteKit project were opened in Orivon: the page ran as a registered site's, and a source change reached it in place in about a second, with the document kept. Behind a proxy of the same kind that passes the hot-reload socket through, five more dev servers rendered their page after the question was answered, with no refusal: in place for Vue, Angular and Nuxt, by Fast Refresh for Next, by a whole reload for Astro. A dev server opened at its own address, with no proxy, is not fitted: Vue ran and React's page stayed blank, since the React plugin writes an inline script; the pages of the others carry inline scripts too, from reading them, not from a run.

---

[All docs](../README.md#documentation) · See also: [Getting started with a site](site-getting-started.md)
