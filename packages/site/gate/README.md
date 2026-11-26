# `gate/`: the page a visitor without Orivon sees

A built Web3site carries these files so that a visitor whose browser is not Orivon is told what the site needs and can open it in
Orivon, in place of a page that cannot run. Inside Orivon, and in a frame, the gate does nothing. MIT-licensed, like the rest of
`@orivon/site`. Provisional: only the first of the gate's two scripts exists in this repository today. The page that is built from
it, its stylesheet and the command that copies the files into a build are the steps after this one.

| File | What it is |
|---|---|
| `core.js` | Everything the page decides, with no DOM: what shows, the link, the download address, the states, the words and what a tab remembers |

## Why it is built this way

A site that carries the gate is not rebuilt when Orivon changes, so the gate is made to stay true for years:

- **Classic scripts**, loaded by `<script src>` before the site's own scripts: no `import`, no inline script or style, no
  `innerHTML`, nothing left on `window`, and no request to any host but the site's own.
- **Two fixed forms and nothing else that moves with a release**: the link `orivon:open?u=<target>` and the download address
  `https://latest.orivonstack.com/#open=<the same value>`. There is no file name, no version and no system detection in a built
  site; the download address leads to a page Orivon keeps up to date.
- **Two scripts**, because one file of at most 500 lines cannot hold the decisions and the page. The first, `core.js`, defines the
  functions and waits for one event on the document, `orivon-gate:core`, whose `detail` is an object. The second dispatches it and
  finds the functions at `detail.core`. The first event is the last: the listener removes itself, so the functions are not left
  within reach of the site's own scripts.

## What `core.js` holds

| Function | What it answers |
|---|---|
| `decide(facts)` | Nothing, the page or the card, from: inside Orivon or not, framed or not, the mode (`page`, `card` or `off`) and what the tab remembers. Only Continue takes the page away. |
| `targetOf(place, config)` | The address to hand Orivon: the address the visitor is on when it maps (`<name>.eth.limo`, `.eth.link`, a subdomain or path IPFS or IPNS gateway, a `.eth` host), else the address the site declares (`data-address`), with the path, query and fragment, and without the mount the site is served under. |
| `linkFor(target)` | `orivon:open?u=` and the target encoded once. It predicts what the browser's parser refuses and degrades: the whole address, without the fragment, without the query, the name alone, no link. |
| `downloadFor(link)` | The download address with the same encoded value after `#open=`, or without it where there is no link. |
| `reduce`, `createMachine` | The states `idle`, `opening`, `opened`, `not-installed` and `unsure` as a reducer, and the reducer joined to a timer. No state is a dead end. `not-installed`, where the download starts by itself, needs a measured row; no row is measured yet, so every page asks instead. |
| `WORDS`, `viewOf` | The words, one table, and what each state shows. English only. |
| `createMemory` | What a tab remembers, under a key that holds the site's mount, with a marker in `history.state` where session storage throws. |

The script tag's data attributes are `data-mode` (`page`, the default, `card` or `off`), `data-address` (a `.eth` name, `ipfs://<name>`
or `ipns://<name>`, nothing after the name) and `data-mount` (the path a site is served under on an ordinary host, which `targetOf`
leaves out of the target); on a path gateway the mount is `/ipfs/<cid>` or `/ipns/<key>` and is read from the address.

## Tests

`packages/site/tests/gate-*.test.ts` run the file as served, in a realm that holds a fake document. `gate-parity.test.ts` imports
the browser's own link parser from an Orivon checkout (`ORIVON_MVP_ROOT`, else `~/git/orivon-mvp`) and checks every link the gate
emits against it; without a checkout it is skipped and says so.
