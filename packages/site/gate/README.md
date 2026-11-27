# `gate/`: the page a visitor without Orivon sees

A built Web3site carries these files so that a visitor whose browser is not Orivon is told what the site needs and can open it in Orivon, in place of a
page that cannot run. MIT-licensed, like the rest of `@orivon/site`. **Provisional**: it is tested
against a fake page and in Chromium, Firefox and WebKit (section Tests). The wait before "Did Orivon open?" is 2.5 s (`WAIT_MS` in `core.js`) and
`MEASURED`, the rows where the download starts by itself, is empty: no browser and system is measured against a real Orivon yet.
`orivon-sdk build` copies these files into a built site and places the tags and the `noscript.html` text in every page, as the next section says.

| File | What it is |
|---|---|
| `core.js` | The first script. Everything the page decides, with no DOM: what shows, the link, the download address, the states, the words, what a tab remembers |
| `gate.js` | The second script. Reads the page, holds the site, builds the page or the card with `createElement` and `textContent`, and wires it to the browser |
| `gate.css` | The page's stylesheet, linked inside its shadow root: system fonts, light and dark, forced colours, reduced motion, 320 px wide and up |
| `orivon-mark.png` | The Orivon mark shown beside the word "Orivon". A stand-in: a vector mark replaces it under the same name and the same use |
| `noscript.html` | The fragment for a visitor with no JavaScript: plain text and one link to the download |

## Placing the files in a page

Copy the five files into one folder of the site, say `orivon-gate/`, and put two tags in `<head>`: the first script, then the second, which carries the
data attributes. They are classic scripts and must be synchronous: no `async`, no `defer`, no `type="module"`. `orivon-sdk build` does all of this on
every page of a site it builds, with the folder `orivon-gate/` and the attributes of the project file's `gate` key ([the visitor page](../../../docs/visitor-page.md)).

```html
<script src="orivon-gate/core.js"></script>
<script src="orivon-gate/gate.js" data-address="mysite.eth"></script>
```

- **Where:** after `<meta charset>`, `<base>`, `<title>`, the `og:` tags and the icons; before the first other `<script>`, `modulepreload` and stylesheet. The
  gate keeps the parsed title and tags as they are, so link previews are unchanged.
- **`noscript.html`** goes in `<body>`, as it is.
- **`gate.js`** finds `gate.css` and `orivon-mark.png` beside itself, from its own address, so the folder can sit under any path, an IPFS path gateway's
  `/ipfs/<cid>/` included. The site's Content Security Policy must allow its own scripts, styles and images, which any policy that lets the site load its
  own files does. A policy that allows scripts by hash only, or by nonce only, blocks the gate (its two tags carry neither), and the site then opens as if
  the gate were absent.

| `data-*` on the second tag | Values |
|---|---|
| `data-mode` | `page` (the default): outside Orivon the page replaces the site until the visitor continues. `card`: the site runs, with a card in a corner that can be closed for the tab's session. `off`: nothing |
| `data-address` | Where Orivon opens this site when the visitor is on an ordinary domain: a `.eth` name, `ipfs://<name>` or `ipns://<name>`, nothing after the name. Without it, a site on an ordinary domain has no address to hand over (next section) |
| `data-mount` | The path the site is served under on an ordinary host, with no trailing slash (`/repo` on `user.github.io/repo/`). It is left out of the address Orivon opens |

## What the visitor gets

| Where | `page` mode | `card` mode |
|---|---|---|
| Inside Orivon, in a frame, or `off` | Nothing is drawn or held | Nothing is drawn or held |
| Another browser, nothing remembered | The page; the site does not start | The site, and the card |
| After **Continue in this browser** | The site, and the card: it folds to a round chip and never closes | Not offered: the site already runs |
| After the card was closed | The page again: only Continue takes the page away | Nothing |

- **The page** says "You are accessing a Web3site" and has **Open in Orivon**, a link to `orivon:open?u=<address>` drawn as a button, and a text button to
  continue. The states are core.js's: opening, "Orivon is opening <name>. You can close this tab." (with Download Orivon, Try again and Continue), "Did Orivon
  open?" and "Orivon is not installed". Each change is announced through one `role="status"` element. There is no close control and Escape does nothing.
  The page stands in the middle of the window, a little above its middle; where the window is shorter than the page, it starts at the top and scrolls.
- **Without an address to hand over** (an ordinary domain with no `data-address`, or an address the browser would refuse) it offers **Download Orivon** and
  **Copy this address**; where the clipboard is refused, the address is shown selected, from its start, in a read-only field.
- **A phone** (`navigator.userAgentData.mobile`, else `Mobi` in the user agent) goes straight to the download address, which says to open the address on a
  computer; the `orivon:` link is not tried.
- **Continue** records the choice and loads the page again, so the site starts as it would have. Where nothing can remember it (session storage and the
  history marker both refused) the page says so and does not reload into itself.
- **The card** shows "This Web3site works best in Orivon.", **Open in Orivon** and a fold control, at the bottom right whatever the direction of the page. It
  covers at most a third of the height of a short screen and does not take the focus. It goes into the document after `<body>` once it has been read, and
  puts itself back (three times at most) where a page that renders the whole document, or a new `<html>`, takes it out; its own close button is the one
  thing that keeps it out.
- **A held page** shows once its stylesheet has loaded or failed, or after 3 s without either (a slow connection then shows the text unstyled, and
  styled as soon as the sheet arrives); the card always waits for its sheet. It adds a viewport tag when the site has none. Where nothing of it is
  shown once drawn (a style of the visitor's own or of the site's hides the host or its `<html>`, or something took the host out of the document),
  the site starts as after Continue, and the tab records the same choice.
- **A gate that cannot hold the site** shows the card and no page: one loaded after the document was parsed (a `defer` tag), or that the parser did not
  write (an `async` tag, one another script inserted), whose `document.write` changes nothing. A module tag has no `document.currentScript`: the gate
  does nothing.
- **Its links** to Orivon and the download are made from the address the visitor is on when they are pressed, and open where they are, whatever
  `<base target>` the site has. A file loaded a second time does nothing.
- **How the site is held:** the gate writes `<plaintext>`, so the parser reads the rest of the document as text and starts no script; the text is
  hidden at once (the `hidden` attribute, which no policy refuses) and removed when the document is parsed. It counts as held only where the element
  that write makes is there. Browsers still request the site's files ahead of the parse (the preload scanner) and never run them. A site that sets
  `require-trusted-types-for 'script'` gets the write through a Trusted Types policy named `orivon-gate`, which hands out that one constant: a
  `trusted-types` list that omits the name makes the browser refuse it, and the gate then leaves the site running, as if it were absent; without
  the requirement the write is plain and held, and each load reports a violation of the policy. The gate never calls `window.stop()`: Chromium
  draws nothing after it.
- **A crawler that runs scripts** reads the visitor page, not the site, in `page` mode; in `card` mode it reads the site.

## What it stores, and the two addresses

- **Stored:** `sessionStorage['orivon-gate:state:<mount>']` is `continue` or `closed`, where `<mount>` is the path-gateway path of the site (so two sites on
  one gateway origin stay apart) or `data-mount`. Where session storage throws, the same key is kept as a marker in `history.state`, which a reload keeps; an
  object the site put there stays beside it. Nothing else is stored, and no cookie is set.
- **The link:** `orivon:open?u=<the address, encoded once>`. core.js predicts what the browser's parser refuses (an escaped slash, a backslash, a dot
  segment, more than 2048 characters) and gives up one part at a time: the whole address, without the fragment, without the query, the name alone, no link.
- **The download address:** `https://latest.orivonstack.com/#open=<the very value the link carries>`, or the address alone with no link. It is followed in the
  same tab through a link with `rel="noreferrer"` and `referrerpolicy="no-referrer"`, so the download page is not told which site sent the visitor.

## What it never does

It never changes the site's title, `og:` tags or icons, never makes a request to any host but the site's own, and never stores anything but the choice above.
It writes no markup as text, runs no text as code, leaves nothing on `window`, listens for no key and does not count `beforeunload` as a sign that Orivon
opened. An exception (a refused shadow root, a missing first script, a page that cannot be written to) leaves the site loading as if the gate were absent; an
exception after the site was held starts the site through Continue.

## Why two scripts

A site that carries the gate is not rebuilt when Orivon changes, and one file of at most 500 lines cannot hold the decisions and the page. `core.js` waits for
one event on the document, `orivon-gate:core`, and puts its frozen functions in the `detail.core` of the first one; `gate.js` dispatches it, and the
listener removes itself.

## What `core.js` holds

| Function | What it answers |
|---|---|
| `decide(facts)` | Nothing, the page or the card: inside Orivon or not, framed or not, the mode, what the tab remembers |
| `targetOf(place, config)` | The address to hand Orivon: the one the visitor is on when it maps (`.eth.limo`, `.eth.link`, a subdomain or path IPFS or IPNS gateway, a `.eth` host), else `data-address`, with path, query and fragment, without the mount |
| `linkFor(target)`, `downloadFor(link)` | The link, degrading as above, and the download address carrying the same value |
| `reduce`, `createMachine` | The states `idle`, `opening`, `opened`, `not-installed` and `unsure`, and the reducer joined to a timer |
| `WORDS`, `viewOf` | The words (English only) and what each state shows, for a phone and for no link |
| `createMemory` | What a tab remembers, under a key that holds the mount, with the history marker |

## Tests

`packages/site/tests/gate-*.test.ts` run the served files as they are: core.js in a realm that holds a fake document, gate.js in a fake page (`gate-dom.ts`),
`gate-served.test.ts` holds what each served file may not contain, and `gate-parity.test.ts` checks every link the gate emits against the browser's own
link parser from an Orivon checkout (`ORIVON_MVP_ROOT`, else `~/git/orivon-mvp`; without one it is skipped and says so).

`packages/site/tests/browser/` runs them in real Chromium, Firefox and WebKit against a small site served from a loopback port (`site.ts`), driven with
Playwright. The repository does not carry the driver: `ORIVON_GATE_DRIVER` names the folder of a `playwright-core` package (its own
`PLAYWRIGHT_BROWSERS_PATH` holds the engines), and without it every browser test is skipped with a line saying so.

```sh
ORIVON_GATE_DRIVER=<folder of playwright-core> npx vitest run packages/site/tests/browser --maxWorkers=1
```

`ORIVON_GATE_ENGINES=chromium,firefox,webkit` limits the engines (`chromium-full` is the whole browser, which holds a tab behind its own prompt after an
`orivon:` link, so only tests that never press Open in Orivon belong to it), `ORIVON_GATE_SHOTS=<folder>` takes a PNG per state and
`ORIVON_GATE_FACTS=<file>` collects what an engine did where that is a finding, not a pass.
