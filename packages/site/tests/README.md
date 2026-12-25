# The gate's scripts and their tests

What stands behind the seven files of [`gate/`](../gate/README.md): why there are two scripts, what `core.js` holds, how the files are tested and the tests
run, and what no test measures yet. The contract for whoever places the files is `gate/README.md`; what a test holds is in the test.

## Why two scripts

A site that carries the gate is not rebuilt when Orivon changes, and one file of at most 500 lines cannot hold the decisions and the page. `core.js` holds the
decisions as functions with no DOM and `gate.js` the page; the event that joins them, and what it leaves in reach of the site's own scripts, are in the contract.

## What `core.js` holds

| Function | What it answers |
|---|---|
| `decide(facts)` | Nothing, the page or the card, from: inside Orivon or not, framed or not, the mode and what the tab remembers; inside Orivon, `wait` (the page that waits for the grant) where the tag carries `data-wait="grant"` and the page has no Node `process` |
| `targetOf(place, config)` | The address to hand Orivon: the address the visitor is on when it maps (`<name>.eth.limo`, `.eth.link`, a subdomain or path IPFS or IPNS gateway, an IPNS name that is a `.eth` name as that name, a `.eth` host), else `data-address`, with the path, query and fragment, and without the mount |
| `linkFor(target)`, `downloadFor(link)` | The link, degrading as the contract says, and the download address (its name and path) |
| `systemOf(device)`, `installerFor(system, arch)` | The system the browser says it is (a phone, Windows, a Mac, Linux, or none it knows) and its newest installer |
| `reduce`, `createMachine` | The states `idle`, `opening`, `opened`, `not-installed`, `unsure` and `downloading`, and the reducer joined to a timer. `not-installed`, where the download starts by itself, needs a measured row; none is measured yet, so every page asks instead |
| `isLocal(place)` | Whether the page is served from this computer (a loopback host, or a `.eth` name over plain http), where Orivon asks again at the next load of a site the person declined; the page that waits says to reload there, and elsewhere where Orivon's settings ask again |
| `WORDS`, `viewOf` | The words, one table, English only, and what each state shows, for a phone, for no link and for the page that waits |
| `createMemory` | What a tab remembers, under a key that holds the mount, with the history marker |

## Tests

`packages/site/tests/gate-*.test.ts` run the served files as they are. core.js runs in a realm that holds a fake document; gate.js runs in a fake page
(`gate-dom.ts`: a document, a window and shadow roots with just what the script touches). `gate-served.test.ts` holds what each served file may not contain.
`gate-invite.test.ts` holds the markup a look is written against, class by class, and what the tag's title, description and pictures put in it.
`gate-parity.test.ts` imports the browser's own link parser from an Orivon checkout (`ORIVON_MVP_ROOT`, else `~/git/orivon-mvp`) and checks every link the gate
emits against it; without a checkout it is skipped and says so. `gate-choice.test.ts` follows a tab over loads of one site (`Tab`: what its storage and its
history entry keep from one load to the next, and whether the last load asked for a reload) for every place a choice can go and for each way a browser can say how a load came (its navigation entry, the older `performance.navigation`, neither), and counts
the reloads: one at most, whatever the storage does, and none where the browser cannot say. `gate-wait.test.ts` takes each case of inside Orivon or not, `data-wait` or
not, and `process` or not, and holds that the page that waits releases nothing and has decided whether to write before a script after it (an Electron
app's boot, which makes `document.readyState` its own) runs.

`packages/site/tests/browser/` runs the served files in real Chromium, Firefox and WebKit. Each test serves a small site from a loopback port (`site.ts`:
`index.html` with the two tags, the seven files unchanged, a script that sets a marker) and drives it with Playwright. The repository does not carry the
driver: `ORIVON_GATE_DRIVER` names the folder of a `playwright-core` package (its own `PLAYWRIGHT_BROWSERS_PATH` holds the engines), and without it every
browser test is skipped with a line saying so.
`browser/choice.test.ts` puts the same failures into the engine's own storage, history and navigation entry by a script that runs ahead of the page, and sets the user agent and touch points of a tablet and of computers.
`browser/deep.test.ts` serves an entry at a route of two and of four parts, with the tags written from the root and relative to the page, and again where the host answers the entry
for every path with no file (`rewrite` in `site.ts`, as a gateway that rewrites does): the tags from the root hold the site there, the relative ones do not. Its entries are the pages
`build` writes (`built-entry.html`, `built-entry-relative.html`), kept by `packages/sdk/tests/site-browser-entry.test.ts`, since this server holds no SDK source: when `build` changes the
form it chooses, that test fails until the files are written again (`ORIVON_WRITE_BROWSER_ENTRY=1`), and the browser run then shows what the change does at a route.

```sh
ORIVON_GATE_DRIVER=<folder of playwright-core> npx vitest run packages/site/tests/browser --maxWorkers=1
```

`ORIVON_GATE_ENGINES=chromium,firefox,webkit` limits the engines (`chromium` is the headless shell; `chromium-full` is the whole browser, which holds a
tab behind its own prompt after an `orivon:` link, so only the tests that never press Open in Orivon belong to it). `ORIVON_GATE_SHOTS=<folder>` takes a PNG
per state, `<engine>-<state>-<width>-<scheme>.png`, and `ORIVON_GATE_FACTS=<file>` collects what an engine did where that is a finding, not a pass. A
test that waits for a real timer (the 2.5 s of "Did Orivon open?", the 3 s of a slow stylesheet) reads what the page recorded or what the site server sent,
not what the browser can be asked from outside, so a busy machine does not fail it.

### How a test holds a state

The browser tests run on a server that is often busy, so a test never counts on a clock to keep a state: it holds the state itself and then waits for the page
to show it.

- **The site server holds it.** `delays: { '/path': 'held' }` keeps a response back, and `stall: { after }` keeps the rest of the page back, until the test calls
  `site.release(name)` (`'stall'` for the page); closing the site ends them too. A number in `delays` is for a test that waits for the document or the file
  through the browser (`open` returns when the document is read), never one that looks at the page meanwhile.
- **The page holds it.** A timer of the gate's own, which the server cannot reach, is kept from firing by an init script (`HOLD_LONG_TIMERS` in
  `hold-true.test.ts`), and a state is checked where the page is in it (`GATE_STARTS` records the document's `readyState` when the gate starts), not by
  timing a press against a delay. Where an engine cannot reach the state, the test says so and records what the engine did: Firefox and WebKit keep an
  `async` script until the parser is free, so an async gate tag never starts there with the document still being read.
- **A wait on a document the test holds polls on a timer.** `waitForFunction` polls on animation frames by default, and an engine may run none for a page
  whose document a script, a stall or a stylesheet keeps unfinished (seen in Chromium behind a held script, and in WebKit behind a stall and behind a held stylesheet
  while a card waits for it): such a wait passes `polling: 100`. A locator wait for a gate that is drawn does not need it.
- **A press is a press.** `press` clicks and returns: it does not wait for what the browser does with a link afterwards (no program handles `orivon:`, so
  that navigation never commits). The test waits for the state it names: a line, a `data-state`, a marker, an address.
- **A pause is for "nothing happens".** `pause` belongs where the test is about nothing happening for that long (no reload, no card, no script). It never
  bounds a state that a delay, a stall or a timer of the page can end, and it is never the way to wait for something that will happen.
- **A wait for something that will happen has a state to wait for.** Its timeout is a limit for a loaded machine, not the length of the state: `drawn` and
  `press` give a page 30 s to show a control, and a test that holds a state waits for the page to show it, then releases.

`site-server.test.ts` needs no browser and holds what `site.ts` promises about a held response.

## How the site is held

What the gate does to the site it holds in `page` mode, for whoever reads `gate.js` or debugs a site that did not hold ([the contract](../gate/README.md#what-the-visitor-gets) says what a visitor gets):

The gate writes `<plaintext>`, so the parser reads the rest of the document as text and starts no script; the text is
hidden at once (the `hidden` attribute, which no policy refuses) and removed when the document is parsed. It counts as held only where the element
that write makes is there. Browsers still request the site's files ahead of the parse (the preload scanner) and never run them. A site that sets
`require-trusted-types-for 'script'` gets the write through a Trusted Types policy named `orivon-gate`, which hands out that one constant: a
`trusted-types` list that omits the name makes the browser refuse it, and the gate then leaves the site running, as if it were absent; without
the requirement the write is plain and held, and each load reports a violation of the policy. The gate never calls `window.stop()`: it would keep the site
away in Firefox and WebKit, but Chromium draws nothing in a document that was stopped inside a script of its head.

## The look

The page stands in the middle of the window, a little above its middle; where the window is shorter than the page, it starts at the top and scrolls
(`browser/page.test.ts` reads where its content stands). The look is provisional, and a built site keeps the one it was built with.

## Not measured

*Provisional*, each with what would settle it:

- **Which browsers tell a page that nothing took the `orivon:` link, on which systems.** `MEASURED` in `core.js` is empty, so no page starts the download by itself (the state "Orivon is not installed. Starting the download..." is never reached), and every page asks "Did Orivon open?" after 2.5 seconds, a wait that is a guess. A run in real browsers on Windows and macOS with Orivon installed and not would settle both.
- **Engines.** Chromium, Firefox and WebKit as Linux builds (Playwright's WebKit, not Safari), in a headless driver. Full Chromium holds a tab behind its own prompt after an `orivon:` link, so the press of Open is not run in it. Safari, Windows and macOS engines and a real phone are not run. A visitor's own style sheet that hides the visitor page is not run: the tests use the site's. A hiding that `checkVisibility` does not report (a clip, a scale of zero, an element on top) is not detected and no test hides the host that way. A real tablet is not run: its tests set the user agent and the touch points a tablet reports, and an Android browser that asks for the desktop site reports a Linux computer, which the gate takes it for, and offers the Debian package. A browser with no navigation entry is modelled by the fake page only: no engine of the driver lacks it.
- **The download page and the installers.** That `https://latest.orivonstack.com/` reads `#open=`, and that `https://latest.orivonstack.eth.limo/` serves each
  installer as a download, are not held by a test of this repository: the browser tests answer both addresses themselves.
- **Whether Orivon reads the link to the manifest while the page waits for the grant.** `build` writes the link ahead of the tags, since a held page reads nothing after them; that Orivon's watcher finds it there, that the grant reloads the tab and that the tab then has `process` take a run in Orivon. Whether a reload after a refusal asks again is Orivon's.
