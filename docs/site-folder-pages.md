# Pages in folders, and a library that swaps pages

For a developer whose framework writes a second page as `about/index.html` or as `about.html`, and who wants to know what Orivon answers for each address of it and what a library that swaps or morphs pages does to a moved `on...=` handler.

Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)), which answers a folder of an installed site with its own `index.html`; no release of Orivon does yet. It holds for what was measured: seven builds, one scaffold of each, with a first page and a second, built on Linux with Node 24.22.3 and opened in Orivon on Linux, through `orivon-sdk preview` and as an installed site. [site-routing.md](site-routing.md) is the table of answers; [site-frameworks.md](site-frameworks.md) says how each framework is built. [A library that swaps or morphs pages](#a-library-that-swaps-or-morphs-pages) was measured otherwise, as it says.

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

Next.js with `trailingSlash: false` and SvelteKit by default write the second page as `about.html`. At this Orivon, in both, typed and reloaded:

| Address | Orivon answers |
|---|---|
| `/about`, `/about/` and `/about/?x=1` | the entry: the first page shows at the address |
| `/about/index.html` | 404 |
| `/about.html` | the page, with its script and style |

A click on the router's link to `/about` shows the page, and back and a second click worked; a reload there shows the first page at `/about`. A link written with the closing slash shows the first page too, and in SvelteKit's build with no script and no style: its entry names its files by relative addresses (`./_app/...`), which at `/about/` lead into `/about/_app/...` and answer 404, where Next.js's entry names them from the root and shows both. `check` says nothing of either build (`0 problems, 0 warnings`).

Link `/about.html`, let the router take the click, or build the folder: `trailingSlash: 'always'` for SvelteKit, `trailingSlash: true` for Next.js, which `withOrivon` sets where the config sets none, where a page in a folder is blank once a site is built to open under a path ([Opening under a path](site-frameworks.md#opening-under-a-path)).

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

## A library that swaps or morphs pages

For a site that goes from page to page with no load, with a library that swaps a body in, one that morphs the page (idiomorph, morphdom, Turbo's morph, htmx's, Alpine's) or an include of another page's markup, and that writes `on...=` attributes. Each line below was opened in Chromium, Firefox and WebKit, the same in all three unless it says, but for the one of what is not closed that says otherwise; the morphs three rounds each, on pages fitted by `build` whose script changes an element's attributes as a morph does.

Markup of another page put in this one (an include, a swap of the body, a morph): its handler runs where this page holds the very same row, and another page's row runs nothing here, unless that page's early file was loaded (a library that merges the next page's head loads it).

An element a library morphs stays in the page and takes the next page's attributes; in a built page its handlers are one attribute, `onorivon`. Each event is set as the attributes as written would leave it:

| The event is named by | Its handler becomes |
|---|---|
| The old page only | None, whatever holds it, a function a script set there included |
| The new page only, or both with other code | The new page's code, whatever held the property |
| Both, with the same code | As it is: one that took itself off, or that a script replaced, stays so |

The change takes effect before the next event, and at the latest when the script that morphed ends.

The next page's early file may load after the morph (head scripts appended and not awaited). Until it has, the element keeps none of the old page's handlers and has none of the next page's; then each is set where the property is as it was when the script that morphed ended, and what a script set since stays. A morph to a page whose early file never loads takes the old handlers off and sets none, where the page as written runs the next page's.

A function the script that morphs sets on the element after the morph, for an event the next page's attribute names, is replaced by the attribute's when that script ends, or when the next page's early file loads if that is later. Set it in a callback that runs once that script has ended, and it stays.

A `<body>` swapped in sets no handler of the window (`onresize`) in the three engines; its attribute as written sets none in Chromium and WebKit and sets the window's handler in Firefox. A body that is morphed follows the rule of an element, on the window.

Not closed: a handler the file added as a listener, as it does when the element's property of that name is a form's control, comes behind the page's own listeners after a change; `document.open()`, a write and `close()` in one script lose the window's rows of the body that was written; an `onorivon` attribute removed from an element in a subtree that was out of the page is not met until an event passes the element, whose handler is then taken off in time for that event (shown by the SDK's tests, opened in no browser); Firefox keeps a function a script set on the window when the body's attribute is removed, and the file takes it off as Chromium and WebKit do; what an element held at a change to a marker whose file has not loaded is compared by value, so a function a script set and took off, or took off and set again (the same function), before the file comes reads as untouched and the next page's code is set; and when the next page's file comes after the change, an event both pages name with the same code is set again where the page as written leaves it alone, so a handler that took itself off (`onclick = null`) comes back and a function a script had set before the morph is replaced. A function a script sets on an element after a library changed its attributes while the element was out of the page or in a shadow tree is replaced by the next page's code, or taken off where that page does not name the event, when the element is put back or an event passes it: set it once the element is back in the page, or with `addEventListener`.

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
- A library itself, and Orivon, for [a library that swaps or morphs pages](#a-library-that-swaps-or-morphs-pages): its pages were opened in Chromium, Firefox and WebKit, and change an element's attributes with a script, as a morph does.

---

[All docs](../README.md#documentation) · See also: [Pages and routes of a site](site-routing.md), [Frameworks for a site](site-frameworks.md)
