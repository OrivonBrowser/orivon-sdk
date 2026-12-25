# Pages and routes of a site

For a developer whose site has a client-side router or several HTML pages: which file Orivon answers for each address of an installed site, and what that asks of your build.

An installed site is one a person accepted in Orivon's install question. Orivon then answers its addresses from the files of its bundle (the files `orivon-sdk hash` declares) and from nothing else. Everything here holds for the Orivon this SDK version is synced to: `orivon-sdk --version`, `orivon-sdk doctor` and the first line `preview` prints name it ([versioning.md](versioning.md#the-orivon-it-is-synced-to)). `orivon-sdk preview` answers with the same code, so it shows you each row below before you publish ([cli-site.md](cli-site.md#preview)).

## What each kind of address gets

<!-- routing-table:begin -->

Answers of Orivon at 0788d9210 (no release), asked of a bundle of `index.html`, `contact.html`, `about/index.html`, `assets/app.js`, `docs/a b.css` and `.well-known/orivon.json`. The folder also holds `.env` and `.git/config`, which a bundle leaves out.

| A request for | Address | A page load gets | A script, a style sheet or `fetch()` gets |
|---|---|---|---|
| The root | `/` | 200, the entry | 200, the entry |
| The root, when the entry is `app/index.html` | `/` | 302 to `/app/index.html` | 302 to `/app/index.html` |
| A hash route | `/#/about` | 200, the entry | 200, the entry |
| A file the site holds | `/assets/app.js` | 200, that file | 200, that file |
| A page that is a file in a folder | `/about/index.html` | 200, that file | 200, that file |
| A file whose name needs an escape | `/docs/a%20b.css` | 200, that file | 200, that file |
| The manifest | `/.well-known/orivon.json` | 200, that file | 200, that file |
| A route no file names | `/inbox/42` | 200, the entry | 404 |
| A route with a dot in its query | `/people?name=jane.doe` | 200, the entry | 404 |
| A route whose last part has a dot | `/people/jane.doe` | 404 | 404 |
| A page file, without its extension | `/contact` | 200, the entry | 404 |
| A folder with an `index.html` | `/about/` | 200, `about/index.html` | 200, `about/index.html` |
| That folder, without its slash | `/about` | 302 to `/about/` | 302 to `/about/` |
| A folder with no `index.html` | `/docs/` | 200, the entry | 404 |
| A file the site does not hold | `/missing.js` | 404 | 404 |
| A name the bundle leaves out | `/.env` | 404 | 404 |

<!-- routing-table:end -->

The table follows the SDK's sync: a test asks that Orivon's decision for each row and fails when this page differs, so the table is written again when the SDK is synced to another Orivon.

- **A page load** is the browser opening an address: typed, followed from a link, or reloaded. Orivon tells it by `Sec-Fetch-Mode: navigate` or, where that header is missing, by `Upgrade-Insecure-Requests: 1` with an `Accept` that names `text/html`. Everything else is the last column: a `<script>`, a style sheet, an image, `import()` or `fetch()`. A plain `curl` is the last column too; ask as a page load with `curl -H 'Sec-Fetch-Mode: navigate' http://127.0.0.1:4781/inbox/42`.
- **A route** is an address whose last part has no `.`. One that no file names is answered with the entry, to a page load only.
- **A file** is answered with itself when its name is the one the bundle holds it under: a name that needs an escape is asked for by it (`/docs/a%20b.css`), and a query is ignored. What the bundle leaves out, a name that starts with a dot apart from `.well-known/`, is no file there: it is answered 404, or as a route (the entry) when its last part has no `.` and the request is a page load.
- **A folder** that pins an `index.html` answers that file, whatever asks, and its address without the closing slash moves to the one with it (302, query kept), so relative addresses are read from the folder; one that pins none is a route. The Orivon this SDK is synced to does this; no release does yet: a link that names the file (`/about/index.html`) is the row "A file" and does not depend on it.
- **The part after `#`** never reaches Orivon, so every hash route is the root.
- **An entry in a folder** (the manifest's `entry`, such as `app/index.html`): the root moves to it, so its relative addresses resolve from its folder.

## A single-page app with a router

A router that writes `/inbox/42` in the address bar (the history API) works when the site's addresses are written from the root (`/assets/app.js`, what Vite, Next.js, Nuxt and Astro write with no setting): a reload, or a link followed from outside, is a page load of a route, so Orivon answers with the entry, the entry finds its files at every depth and your router reads the address. Seen with a Vite project and React Router, routes `/`, `/about` and `/inbox/42`, typed, reloaded and by a click, in `preview` and installed. With relative addresses (`./assets/app.js`) only a route of one part works ([below](#addresses-of-scripts-and-style-sheets)). A route of two parts was not run with another framework's build, nor through `dev`. Three things to know:

- Your own request for the same address is not a page load: `fetch('/inbox/42')` is answered 404.
- A route whose last part has a dot (`/people/jane.doe`, `/v1.2`) is read as a file name and answered 404 to a page load. Put the value in the query (`/people?name=jane.doe`) or after the `#`.
- The entry is `index.html` unless the manifest's `entry` names another ([cli-site.md](cli-site.md#build)). It is what every route starts, so it must load the whole app. At an address of more than one part `preview` says once, when it answers 404 for a file the site holds nearer the root, that a page asked for its relative files below that address, and `build` writes its addresses in the form of the page's own files ([below](#addresses-of-scripts-and-style-sheets)).

A hash router (`/#/inbox/42`) needs none of this: what follows the `#` never reaches a server, so the root is answered and your router reads it, with either kind of address.

## A site of several HTML pages

Each page is a file of the bundle and is answered at the name it has: `contact.html` at `/contact.html`, `about/index.html` at `/about/index.html`, and at `/about/`.

- **`/contact` is not `contact.html`.** It is a route, so a page load gets the entry. Link with the extension, or let a client-side router take the click.
- **`/about/` follows the folder row,** in no release yet: link to `about/index.html`.
- **What a framework writes,** `about.html` or `about/index.html` by its settings, is in [site-folder-pages.md](site-folder-pages.md), with what Orivon answers for each. The next section says why that matters.

## Addresses of scripts and style sheets

A built page names its scripts and style sheets by address. One that starts with `/` (`/assets/app.js`) is read from the root of the place that serves the site. One that does not (`./assets/app.js`, `assets/app.js`) is read beside the page.

- **From the root** finds its files at every depth where the site is served at the root of an address: Orivon, `preview`, `dev`, a name and a subdomain gateway. An address with no file is answered with the entry, and the entry asks for `/assets/app.js`, which is a file. Seen at `/inbox/42`, typed, reloaded and by a click, in `preview` and installed, with Vite and React Router.
- **Relative** finds its files for the entry at the root and for a route of one part. At `/inbox/42` the address `./assets/app.js` is read as `/inbox/assets/app.js`, a file the site lacks and answered 404 to a script, so the page is blank, typed or reloaded, in `preview` and installed; a click from `/` shows it, since its scripts are loaded. No message says why: the only trace is the 404s of the browser's network panel, and `check` hints at it for a project with a `build` ([site-checking.md](site-checking.md#the-other-findings)).
- **Under a path** such as a gateway's `/ipfs/<cid>/`, or the `gate.mount` you name, such as `/repo`, where a visitor in another browser who continues on [the visitor page](visitor-page.md) opens the site, an address from the root leaves the site: the file is not found and the page stays blank. Relative addresses find their files there, and a history router showed no route with either kind of address (seen with Kubo 0.43.2, Vite and React Router: the router has none for `/ipfs/<cid>/`). A hash router under a path was not run. `preview` serves the root of an address, so it cannot show any of this.

The addresses `build` adds to a page ([which](visitor-page.md#what-build-writes)) follow the scripts the page runs, else its style sheets. A page with no file of its own gets them relative, lost at `/inbox/42`: `check` hints at it, and `<base href="/">` first in `<head>`, which says the site stands at the root of its address, makes `build` write them from the root.

A build that opens under a path is what the settings below make. [site-frameworks.md](site-frameworks.md#opening-under-a-path) says what each costs, and [site-publishing.md](site-publishing.md#deep-links-in-another-browser) what a gateway answers for a deep link.

| Framework | Setting that makes asset addresses relative |
|---|---|
| Next.js | `assetPrefix: '.'` in `next.config.*`, for the production build only |
| Nuxt | none that opens it under a path: `NUXT_APP_BASE_URL=./` in the environment of the build writes relative addresses and the site works at the root of an origin only |
| SvelteKit | `paths.relative` left at its default, `true` |
| Astro | `build: { assetsPrefix: '.' }` in `astro.config.*` |
| React Router | `base: './'` in `vite.config.ts` |
| Gatsby | none: Gatsby documents `pathPrefix` for a sub-path only (not confirmed) |
| Angular | `<base href="./">` in `src/index.html` (not confirmed) |
| Create React App | `"homepage": "."` in `package.json` |
| Parcel | `--public-url ./` passed in the build command |
| Vite | `base: './'` in `vite.config.*` |
| plain HTML | every address written without a leading slash |

The rows of Gatsby and Angular are not confirmed against the framework's current documentation. What was built and opened in Orivon:

- **Next.js with no `assetPrefix`**, and **Astro with no setting**, work at the root of an origin (a name) and not under a path.
- **Nuxt works at the root of an origin only.** With `NUXT_APP_BASE_URL=./` the site works at the root of an origin; under a path the router replaces the address, so a later chunk and a reload answer 404 and the site does not work there.
- **A page in a folder is blank with a relative prefix.** With the settings above, a page at the root of the site, or a page that is a file beside the asset folder (`about.html` beside `_next/`), finds its files at the root of an origin and under a path. A page at `about/index.html` names `./_next/...` or `./_astro/...`, which is read as `/about/_next/...`, a file the site lacks. So set `trailingSlash: false` in Next.js (`withOrivon` sets `true` where the config sets none), and give Astro `build.format: 'file'`.
- **A `public/` file named in a component** (`/next.svg` in Next.js, `/favicon.svg` in Astro) stays root-absolute with the setting, so under a path it is not found.
- **Not measured** (provisional): a page in a folder for any other row. Build a site of two pages with it, run `preview`, and open each page in Orivon.

## Seeing it before you publish

`orivon-sdk preview` serves your site folder on 127.0.0.1 and answers each address with the table's decision. Open the address it prints in Orivon, which asks once, and walk through the site. Each request is a line:

```
GET /inbox/42  200  index.html (the entry: no file at this path)
GET /missing.js  404
```

A 404 on a script or a style sheet is a file the site lacks or an address that left the folder; on a page load, an address whose last part has a dot and names no file (a route with a dot, a page you did not build, a name the bundle leaves out). `preview` reads the folder once, when it starts: start it again after a build ([cli-site.md](cli-site.md#preview)). While you edit, `orivon-sdk dev` passes every address but the manifest through to your dev server, which answers routes as your framework does, so only `preview` answers as the table does ([site-dev.md](site-dev.md)).

---

[All docs](../README.md#documentation)
