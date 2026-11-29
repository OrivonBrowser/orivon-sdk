# Pages in folders

For a developer whose framework writes a second page as `about/index.html` or as `about.html`, and who wants to know what Orivon answers for each address of it.

Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)), which answers a folder of an installed site with its own `index.html`; no release of Orivon does yet. It holds for what was measured: seven builds, one scaffold of each, with a first page and a second, built on Linux with Node 24.22.3 and opened in Orivon on Linux, through `orivon-sdk preview` and as an installed site. [site-routing.md](site-routing.md) is the table of answers; [site-frameworks.md](site-frameworks.md) says how each framework is built.

## What a page built as a folder shows

Five builds wrote the second page as `about/index.html`:

| Build | Writes |
|---|---|
| No framework, a project that links `about/` and `../` | `about/index.html` |
| Astro 7.4.13, its default `build.format: 'directory'` | `about/index.html` |
| Nuxt 4.7.0, the default `nuxt generate` | `about/index.html`, `200.html`, `404.html` |
| Next.js 16.4.6 with `trailingSlash: true` beside `output: "export"` in `next.config.ts` | `about/index.html`, `404/index.html`, `_not-found/index.html` |
| SvelteKit 3.4.1 with `export const trailingSlash = 'always';` in `src/routes/+layout.ts` | `about/index.html` |

In each of the five Orivon answered as below, in `preview` and in the installed site, to an address typed in the address bar and to a reload there, and the page that showed had its script run and its style applied:

| Address | Orivon answers |
|---|---|
| `/about/`, and `/about/?x=1` | `about/index.html` |
| `/about` | a move to `/about/` (302), and the page ends at `/about/` |
| `/about/index.html` | the same file |
| `/about.html` | 404: no such file was built |

A link to the page, back, and the link again worked in all five: Astro's plain anchors to `/about` and to `/about/` are carried to `/about/`, and the links of Nuxt, Next.js and SvelteKit are their routers', which move the page with no request. A relative `about/` from the first page already ends in the slash; a plain link to `/about` works at the cost of one move, and a script that fetches it should ask for `/about/` (below).

`check` warns of a page in a folder in each of the five; at this Orivon every one of those pages showed, and what the warning says of a release was not run.

## A page built as a file

Next.js by default and SvelteKit by default write the second page as `about.html`. At this Orivon, in both, typed and reloaded:

| Address | Orivon answers |
|---|---|
| `/about`, `/about/` and `/about/?x=1` | the entry: the first page shows at the address |
| `/about/index.html` | 404 |
| `/about.html` | the page, with its script and style |

A click on the router's link to `/about` shows the page, and back and a second click worked; a reload there shows the first page at `/about`. A link written with the closing slash shows the first page too, and in SvelteKit's build with no script and no style: its entry names its files by relative addresses (`./_app/...`), which at `/about/` lead into `/about/_app/...` and answer 404, where Next.js's entry names them from the root and shows both. `check` says nothing of either build (`0 problems, 0 warnings`).

Link `/about.html`, let the router take the click, or build the folder: `trailingSlash: 'always'` for SvelteKit, `trailingSlash: true` for Next.js, where a page in a folder is blank once a site is built to open under a path ([Opening under a path](site-frameworks.md#opening-under-a-path)).

## What `fetch` reads

A page asked for six addresses of an Astro build (a folder) and of a SvelteKit default build (a file), through `preview` and installed. The folder rows read the same body, the second page's, followed from `/about` to `/about/`:

| `fetch` of | Folder, `preview` | Folder, installed | File, both |
|---|---|---|---|
| `/about/` | 200, the page | 200, the page | 404 |
| `/about` and `/about?x=1` | 200, the page | 302, the page | 404 |
| `/about/index.html` | 200 | 200 | 404 |
| `/about.html` | 404 | 404 | 200 |
| `/inbox/42` | 404 | 404 | 404 |

The move was followed in both (the response was marked as redirected, to `/about/` or, with the query kept, to `/about/?x=1`), and the body was the page's. What differs is the status the page reads: `preview` reports 200, the final answer, and an installed site reports 302, since the browser hands a page the redirect's status with the final body. `response.ok` is true for 200 and false for 302, so a branch that tests it is taken only installed (the page's `ok` was not read separately).

Ask for a folder with its closing slash, which reads 200 in both, and write a link a script follows by `fetch` the same way. A file build answers 404 to `fetch('/about')` and to `fetch('/about/')`; the second body reads `Orivon: not a valid canonical asset path`.

## Nuxt's router

Nuxt's router rewrites a typed `/about/index.html` to `/about` and shows the page (in `preview` and installed). A reload at `/about`, there or after a click on Nuxt's link, goes to `/about/` and shows the page. Built with `NUXT_APP_BASE_URL=./`, `crawlLinks: false` and the route `/about`, which writes `about.html` ([site-frameworks.md](site-frameworks.md#opening-under-a-path)), a reload at `/about` ends on the first page at `/`: Orivon answered the entry and the router put the first page at `/`.

## What was not measured

- A release of Orivon: none answers a folder with its own `index.html`. Only the Orivon this SDK is synced to was run.
- Windows and macOS: every browser run was on Linux.
- Nuxt with `ssr: false`, and with `router.options.hashMode: true`.
- Astro with `build.format: 'file'`, which writes `about.html`.
- A page in a folder built with a path setting (`assetPrefix`, `NUXT_APP_BASE_URL`): [site-routing.md](site-routing.md#addresses-of-scripts-and-style-sheets) says what it costs.
- A route whose last part has a dot, in a build with a folder page.
- Opening the site by `ipfs://` or a name.
- A typed `/about?x=1`: the move that keeps the query was seen by `fetch('/about?x=1')` only.
- Another version of a framework, another scaffold, and a framework not named above.

---

[All docs](../README.md#documentation) · See also: [Pages and routes of a site](site-routing.md), [Frameworks for a site](site-frameworks.md)
