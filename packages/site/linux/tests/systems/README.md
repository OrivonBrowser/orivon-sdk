# Linux windows and Node.js sites on every system

`.github/workflows/linux-windows.yml` opens programs written for Linux with a window, and sites of Node.js projects, in a
tab of Orivon on Linux, Windows and macOS: in the package of the browser's newest release, and in a build of its public `main`. It runs weekly, on a pull request that touches `packages/site/linux/` or a template, and by hand.

| File | What it does |
|---|---|
| `sites.mjs` | The sites, what is typed and clicked in each, and what shows that it answered |
| `projects.mjs`, `vkcube/` | foot, xterm and vkcube, each a developer's project built from the released kit and library sets |
| `node.mjs` | The Node.js projects, and where their plugin `orivon-node-wasm` comes from: npm, and while npm has none the address and SHA-256 written there and nowhere else |
| `archives.mjs` | Finds the library archives: the version's release, or its newest pre-release while there is none |
| `make.mjs` | Makes every site with this checkout's `orivon-sdk`; the Linux job runs it and hands the sites on |
| `open.mjs`, `verdict.mjs` | Opens them in Orivon with `../orivon/open.mjs` and judges each |
| `local.mjs` | Lets `preview` serve, on one machine, a site a clone of the SDK made on another |
| `released.mjs` | The same runs in a released package, driven over its DevTools port: the tab's size is emulated |

A site passes where its window is drawn, typing or a click is answered and the console has no error; vkcube also has
the WebGPU question answered and a cube that moves. In a terminal the shell's prompt and its answer are waited for, 20 s
each, and the verdict says how long they took: one that is late passes with its time, one that never comes fails.

A Node.js site (the template `node`, and an Express server that runs `sh`) passes where its server's page is shown and says
what it must. The verdict has what it answered, the seconds from opening the address to that page (the first visit takes the
whole of Node.js and compiles it) and the megabytes the tab's process holds. That page stands in a view of its own, so its
picture is `answer.png` and no other picture has it. In a release the tab is taken to be the largest of the pages' processes.

Pictures are not compared between systems: look at them, in the `opened-<system>` artifact of a run, beside Linux's.

A hosted runner has no graphics card except the Apple silicon Mac's, so Linux and Windows draw with Chromium's
software renderer (the `software` pass). That Mac draws with its own graphics, at scale 1 (`machine`) and 2 (`scale2`).
The hosted Intel Mac is left out: Chromium draws no WebGL2 on it, whatever it is started with (tried in plain Electron with
seven sets of switches), so an Intel Mac is tried by hand.

By hand, on a machine with a browser checkout built by `scripts/build/build-e2e.mjs`:

```bash
node packages/site/linux/tests/systems/make.mjs out/sites [site...]      # on Linux
ORIVON=<browser checkout> node packages/site/linux/tests/systems/open.mjs out/sites out/opened [site...]
# a release: ORIVON_APP=<its program> PLAYWRIGHT_CORE=<folder of playwright-core> in place of ORIVON
```
