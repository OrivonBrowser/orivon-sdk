# Builds that repeat

For a developer whose framework may print another `Bundle` line at each build of the same source, and who wants to know which and what stops it.

Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)), and for what was measured: one scaffold of each framework below, with one or two pages, built on Linux with Node 24.22.3. [site-frameworks.md](site-frameworks.md) says how each is built; this page says whether its build repeats.

## What the line is for

`orivon-sdk build` ends with the line `Bundle sha256:<64 hex> · N files · N bytes`: the bundle hash, which is also the `site` field of `.orivon/build.json`. It identifies that version of the site: `pack`'s CID follows it, a Web3 Score verdict is filed under it ([getting-judged.md](getting-judged.md)), and whoever rebuilds your source compares their line with yours. A line that moves with no change of yours gives the same source another bundle hash and another CID. What a person who installed the old build is shown is not described ([site-publishing.md](site-publishing.md#an-update)).

## See it in your project

Build, write down the `Bundle` line, and build again, three ways:

1. **Again:** `orivon-sdk build` once more in the same folder, with the framework's caches as it left them.
2. **Clean:** remove `dist/` and `.orivon/`, the framework's output folder (`build.output` of `orivon.json`) and its own build and cache folders (the measurement removed `.svelte-kit`, `.next`, `.nuxt`, `.output`, `node_modules/.cache` and `node_modules/.vite`, where a framework has them), then build.
3. **Moved:** copy the clean project to a folder with another name, two folders deeper, remove the same folders there, and build.

Three equal lines mean the build repeats. Then change the text of one page and build: the line must change, and it did in every run measured. To see what moved, keep `<out>` and the framework's output folder of each build and compare each pair, the framework's folder first: `build` makes the script files named by their content, the asset list, `.well-known/orivon-ddoc.json` and `build.json` from it, and they move only after it. A project with no framework printed one line at every build, so `build` writes no time and no machine path of its own.

## Frameworks that repeat as they come

Nothing moved in any of the three comparisons, so these need no setting and `init` prints nothing about them:

| Framework, as measured | Lines of four builds |
|---|---|
| Vite 8.4.0, with React 19.3.1 and with Vue 3.5.46 | the same |
| Angular, `@angular/cli` 22.3.0 | the same |
| Astro 7.4.13 | the same |
| No framework | the same |

React Router, Gatsby, Create React App and Parcel were not built. For the three below `init` prints a line that starts `Repeatable builds`, and names this page.

## SvelteKit

Measured with `@sveltejs/kit` 3.4.1 and svelte 5.59.2: every build printed another line. In each pair of 22 files, 4 differed, 1 appeared and 1 vanished, and no size changed. The cause is a time: `_app/version.json` holds `{"version":"1795827971073"}`, the build's time in milliseconds, and `index.html` holds it again with a global name made from it (`__sveltekit_krkhfd`). `build` moves the inline script of `index.html` into a file named by its content, so that name, the script address, the asset list and the ddoc moved after it.

`version: { name: ... }` in the options `sveltekit()` takes in `vite.config.ts` stops it. With the commit:

```ts
// at the top of vite.config.ts
import { execSync } from 'node:child_process';

// in the object sveltekit({ ... }) takes, beside adapter: adapter()
version: { name: execSync('git rev-parse HEAD').toString().trim() }
```

With that, and with `version: { name: '1.0.0' }`, the line was the same at all four builds, and a changed page text still gave another. The project was a git repository, and its moved copy carried `.git`, as a clone has the same commit. Use the commit, or a version you raise at each release, never a literal that does not change: SvelteKit's browser app compares this version to detect a new deployment. SvelteKit 2 takes it as `kit: { version: { name } }` in `svelte.config.js`, which was not run.

## Next.js

Measured with next 16.4.6: every build printed another line. In each pair of 66 files, 18 differed, 7 appeared and 7 vanished, and no size changed. The cause is the build id, 21 characters drawn at random (`gmRH_xSAqQLVoOQ03tcHr`, then `a4zJ8XPd0szjjJYnTlB_h`): it names the folder `_next/static/<id>/` (three files), stands as `"b":"<id>"` in every payload file (`index.txt`, `__next.__PAGE__.txt` and the others), and is in the flight data of each page, which `build` moves out of the `.html` into a file named by its content.

`generateBuildId` in `next.config.ts` stops it: Next uses the string it returns and draws a random id otherwise. With the commit:

```ts
import { execSync } from "node:child_process";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  generateBuildId: async () => execSync("git rev-parse HEAD").toString().trim(),
};

export default nextConfig;
```

`generateBuildId: async () => "my-build-id"` gave the same result: one line at all four builds, another for a changed page. Built with the `assetPrefix` of [Opening under a path](site-frameworks.md#opening-under-a-path) Next moved the same and the same setting stopped it; in that function form the line goes beside `output: "export"`. An id that never changes also fixes Next's own cache paths for `_next/static/<id>/`, so use the commit, or a version you raise at each release.

## Nuxt

Measured with nuxt 4.7.0: every build printed another line, for three reasons. In each pair of 25 files, 7 differed, 4 appeared and 4 vanished.

1. **The build id,** a random UUID, is in `index.html`, `200.html`, `404.html`, `_payload.json` (and the `_payload.json?_b=<id>` address), `_nuxt/builds/latest.json`, the name and body of `_nuxt/builds/meta/<id>.json`, and the three inline config scripts, which `build` moves into files named by their content. `buildId: 'my-build-id'` at the top level of `nuxt.config.ts` fixes it: `buildId`, not `app.buildId`. Alone it is not enough.
2. **A time** in `_nuxt/builds/latest.json` and `_nuxt/builds/meta/<id>.json`, `"timestamp":1795867049499`. `experimental: { appManifest: false }` stops it by not writing the app manifest, which Nuxt's client reads (its check for an outdated build and its route rules). Not run in a browser.
3. **`prerenderedAt`,** a 13-digit time Nuxt writes into every prerendered page (`__NUXT_DATA__` of `index.html`, `200.html`, `404.html`, and `_payload.json`), with no condition and no option. No setting of Nuxt was found for `prerenderedAt`. Each of these still printed another line in the three comparisons: `buildId` as a literal; `buildId` from the commit; those with `appManifest: false` (`_payload.json`, `index.html`, `200.html` and `404.html` still moved); those with `experimental: { payloadExtraction: false }` as well (`index.html`, `200.html`, `404.html`).

Built with `NUXT_APP_BASE_URL=./` ([Opening under a path](site-frameworks.md#opening-under-a-path)), Nuxt moved the same, and the hook below with its two settings stopped it.

### A workaround, provisional

What stopped the third cause is a Nitro hook of your own, a workaround and not a setting of Nuxt for it (`prerender:generate` is Nitro's documented hook, and `route.contents` the file's text). With it, `buildId` and `appManifest: false`, the line was the same in the three comparisons, with and without that variable, and a changed page text gave another:

```ts
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  buildId: 'my-build-id',
  experimental: { entryImportMap: false, appManifest: false },
  nitro: {
    hooks: {
      'prerender:generate' (route) {
        if (typeof route.contents === 'string') route.contents = route.contents.replace(/\b1\d{12}\b/g, '1700000000000')
      }
    }
  }
})
```

The hook rewrites every 13-digit number that starts with 1 in every prerendered file, your own content included: narrow the pattern to your site before you use it. Nuxt's router and payload code read `prerenderedAt` as a true value, and the fixed value stays true. Provisional: no browser opened a site built with the hook or with `appManifest: false`. Opening one in Orivon and finding it behave as a build without them would settle it, and a setting of Nuxt for `prerenderedAt` would make the hook unnecessary.

## What was not measured

- Windows and macOS: every build ran on Linux with Node 24.22.3.
- A fresh `npm ci`, another machine, CPU or Node: the moved copy used the same installed `node_modules`.
- Builds a day apart or in the same second: each pair was built tens of seconds apart, so an id that holds the date would not show.
- The environment (`CI`, `NODE_ENV`, the locale), left as the machine had it.
- What a deployed site does with `appManifest: false`, the hook, or a fixed id: nothing was served and no browser was started.
- SvelteKit 2's form, `next.config.mjs`, and React Router, Gatsby, Create React App and Parcel.
- A larger site: a page that prints a date it computes at build time moves its own file, as any program would.

---

[All docs](../README.md#documentation) · See also: [Frameworks for a site](site-frameworks.md), [The commands of a site](cli-site.md)
