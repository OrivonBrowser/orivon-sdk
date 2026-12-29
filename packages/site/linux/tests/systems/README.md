# Linux windows on every system

`.github/workflows/linux-windows.yml` opens programs written for Linux with a window in a tab of Orivon on Linux,
Windows and macOS. It runs weekly, on a pull request that touches `packages/site/linux/` or a template, and by hand.

| File | What it does |
|---|---|
| `sites.mjs` | The sites, what is typed and clicked in each, and what shows that it answered |
| `projects.mjs`, `vkcube/` | foot, xterm and vkcube, each a developer's project built from the released kit and library sets |
| `make.mjs` | Makes every site with this checkout's `orivon-sdk`; the Linux job runs it and hands the sites on |
| `open.mjs`, `verdict.mjs` | Opens them in Orivon with `../orivon/open.mjs` and judges each |

A site passes where its window is drawn, typing or a click is answered and the console has no error; vkcube also has
the WebGPU question answered and a cube that moves. Pictures are not compared between systems: look at them, in the
`opened-<system>` artifact of a run, beside Linux's.

A hosted runner has no graphics card except the Mac's, so Linux and Windows draw with Chromium's software renderer
(the `software` pass). A Mac draws with its own graphics, at scale 1 (`machine`) and 2 (`scale2`); its `software` pass
is there to compare and does not fail the run.

By hand, on a machine with a browser checkout built by `scripts/build/build-e2e.mjs`:

```bash
node packages/site/linux/tests/systems/make.mjs out/sites [site...]      # on Linux
ORIVON=<browser checkout> node packages/site/linux/tests/systems/open.mjs out/sites out/opened [site...]
```
