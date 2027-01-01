# A site's manifest

For a developer whose Web3site is built with any framework: where its manifest lives, which capabilities a page can ask the person for, and what `orivon-site` gives a page to follow them.

| Section | Read it to |
|---|---|
| [The file](#the-file) | Know where the manifest is and what writes into it |
| [The fields](#the-fields) | Write what every manifest needs |
| [Capabilities](#capabilities) | Pick the keys your page needs |
| [Other servers](#other-servers) | Let a page reach a server of its own |
| [What the person decides](#what-the-person-decides) | Know what is asked, and when |
| [In the page](#in-the-page) | Follow the grants with `orivon-site` |

Everything here holds for the Orivon this SDK version is synced to; `orivon-sdk check --target <commit|version>` checks against another. [manifest.md](manifest.md) is the page for the manifest of an integration.

## The file

The manifest is a JSON file a site serves at `/.well-known/orivon.json`. It says what the site is and which permissions, called capabilities, its pages may ask the person for. Orivon reads it only after a page links it, with `<link rel="orivon-manifest" href=".well-known/orivon.json">`: `build` writes the link into every page it builds, and with no build you write it, and `check` hints at each page that lacks it.

| Your project | The manifest you edit | What writes into the site |
|---|---|---|
| Has a `build` in `orivon.json`, as a framework's does | The manifest keys of `orivon.json`, at the root of the project, with `id`, `name` (its `productName` where it has one) and `version` from `package.json` where it writes none | `build` writes them to `<out>/.well-known/orivon.json` without `$schema` or a key of the SDK, and `hash`, which `build` runs, adds `assets` and writes `.well-known/orivon-ddoc.json` |
| Has none: the `site` template, plain HTML | `site/.well-known/orivon.json` | `hash`, which you run after each edit under `site/` |

`assets` lists the other files of the site: leave it to `hash`, and `orivon.json` must not hold one. The ddoc holds the bundle hash, which identifies this exact folder (one changed byte changes it). With a build, never edit the copy under `<out>`: the next build replaces the folder.

```json
{
  "orivonApiVersion": 0,
  "id": "com.acme.shop",
  "name": "Acme shop",
  "version": "0.1.0",
  "entry": "index.html",
  "capabilities": {
    "fs": { "quotaBytes": 10485760 },
    "net": { "https": { "connect": ["api.acme.dev:443"] } }
  }
}
```

## The fields

| Field | What to write |
|---|---|
| `orivonApiVersion` | `0`, exactly |
| `id` | The site's package name, your domain reversed (`com.acme.shop`), 1 to 255 characters (a manifest with `integrations` or `package` holds it to [manifest.md](manifest.md#the-root)). `pack` names its file after `id` and `version`, so use letters, digits and . _ + - only. Orivon replaces an `id` that is not a usable name with the site's host reversed (`org.uniswap.app` for `app.uniswap.org`), and shows a name under the site's own host reversed as verified |
| `name` | What the person reads. It is the site's own claim: the question draws the site's address as its main line and marks `name` as claimed |
| `version` | Numbers between dots, `0.1.0`, with an optional pre-release (`-beta.1`). Orivon rejects an update whose version is below the highest it has installed |
| `entry` | The page Orivon opens: a file of the site, `index.html` |
| `capabilities` | Required: `{}` for a site that asks for nothing |

## Capabilities

A page can ask only for what the manifest declares: `grants.request` answers false for anything else. A key is a whole declaration, so `check` refuses an unknown one at any level, since Orivon refuses the whole manifest for it ([site-checking.md](site-checking.md#a-capability-key-orivon-does-not-read)). These are the keys the synced Orivon reads:

| Key | Value | The page can |
|---|---|---|
| `net` | `{ "https": { "connect": ["api.acme.dev:443"] } }` | Reach servers: `https` for its own requests and `orivon.net.connectSecure`; `tcp` and `udp` for raw sockets and listening ports, and `udp.discovery: true` for multicast and broadcast on the local network ([below](#other-servers)) |
| `fs` | `{ "quotaBytes": 10485760 }` | Keep files in a private folder of the site with `orivon.fs`; the quota is shown to the person and enforced |
| `id` | `{ "curves": ["secp256k1"] }` | Get a public key and signatures for this site alone with `orivon.id`, on the curves listed |
| `web` | `{ "contexts": ["https://www.youtube.com"] }` | Run another site's script as that site in a private, empty context (`contexts`), or show a site inside the page (`embed`), with `orivon.web` |
| `secrets` | `{}` | Encrypt and decrypt with a key for this site alone, with `orivon.secrets` |
| `media` | `{ "camera": true }` | Capture the `camera`, the `microphone` or the `screen`; each is a flag and `true` is the only value |
| `trust` | `{ "score": true }` | Ask the person's Web3 Score providers how an address is rated, with `orivon.trust` |
| `fetch` | `{}` | Read any address the way a tab loads it, with `orivon.fetch`, and with the page's `fetch()` for an address that is not `http` or `https` (`ipfs://...`) |
| `integrations` | `{ "list": true }` | List what is installed with `orivon.integrations.installed`, and the standards the browser answers with `orivon.getStandards()`; asking the person to add a package needs no grant |
| `install` | `{ "id": true }` | Get this computer's id for this site alone with `orivon.app.clientId`, unavailable while usage statistics are off |
| `devices` | `{ "hid": [{ "vendorId": 4660 }] }` | Use the USB HID devices that match a filter, through the web's `navigator.hid` |
| `resources` | `{ "openFiles": 200000 }` | Use more than a site may without asking: `openFiles`, `programs`, `threads` and `sharedMemoryBytes`, each a positive whole number; the person is asked about a number above `LIMITS.undeclaredResources` of `orivon-contracts` |
| `protocols` | `["magnet"]` | Be offered links of a scheme, heard with `onOpenUrl`; the person chooses per scheme which app opens it |

`clipboard` is declared in the contracts and the browser refuses it: reading the clipboard is not built, so `check` says it is not a key Orivon reads. `grants.request({ capability })` takes the kind a grant is named with: `tcp.connect`, `tcp.listen.local`, `tcp.listen.network`, `tcp.router`, `udp.bind.local`, `udp.bind.network`, `udp.send`, `udp.send.lan`, `udp.discovery`, `https.connect`, `fs`, `id`, `web.context`, `web.embed`, `media.camera`, `media.microphone`, `media.screen`, `secrets`, `trust.score`, `fetch`, `integrations.list`, `install.id`, `devices.hid`, `resources`.

## Other servers

A page may load from or fetch from a server other than its own only when the manifest declares it: `capabilities.net.https.connect` lists `host:port` patterns. A host is a name or an address, which matches exactly; `*`, which is any name or public address, never this computer or a private address (those are reached only by a pattern that writes them); or `*.` before a domain: `*.acme.dev` matches `cdn.acme.dev` and `a.b.acme.dev`, never `acme.dev`. A `*` anywhere else is a problem, and so is `*.` before a public suffix (`*.co.uk`, `*.github.io`), an address or a name of one label: `check` names the line and what to write instead. A port is one number, a range such as `8000-8999`, or `*`, except that a port Orivon keeps closed to `*` and to a range (23, 25, 53, 139, 445, 465, 587, 3389, 6667 and 6697: mail, DNS, remote access and IRC) is declared only by a pattern that writes it as one number, such as `*:6697`. `check` warns of an address in a page or a style sheet whose server the manifest does not declare, and hints when the scripts of a site hold addresses at the start of a string and the manifest declares no `net`.

Scripts, style sheets and frames from another server are refused whatever the manifest declares: save the file in the site.

## What the person decides

- **One question for the whole site**, with one switch for each capability the manifest declares. The key popup and Settings, Web3sites turn each on or off later.
- **A site opened at `127.0.0.1`** (`preview`, `dev`, any static file server): Orivon asks once and lets the page use what its manifest declares until Orivon closes.
- **`consentGranularity`** is `all-or-nothing` when left out: while a switch is off, Orivon warns that the site may break. Write `per-capability` when your code copes with a refused capability, and read `grants.get()` to see what it holds.
- **Some are asked again.** The person picks the screen to share each time, and each USB device on its own. The person chooses per scheme which app opens a link.

## In the page

`orivon-site` is one plain JavaScript file with no import and no framework. It needs no window, so it can be imported where there is none: a server-rendering pass, a prerender step, a test. It is on npm: a project with a framework installs it with `npm install orivon-site`, and the `site` template copies it to `site/vendor/orivon-site.js`, as [the template's README](../templates/site/README.md) says.

| Export | What it does |
|---|---|
| `orivon` | The page's `window.orivon`, typed `Orivon`: the browser's own object in Orivon, and in any other place an object whose functions each say the page is not running in Orivon and name `isOrivon()` |
| `getOrivon()` | The page's `window.orivon`, or `null`: Orivon gives it to the top frame of a tab only |
| `isOrivon()` | `true` when the page is open in Orivon, which is when `getOrivon()` finds an object; `false` in any other browser, in a server render, in a test and in the main process of an Electron app |
| `siteState()` | Which of four things the page is, below |
| `grants` | The grants as a store: `get()`, `subscribe(listener)`, `refresh()` and `request({ capability })`, which may ask the person and then reads again |
| `onOpenUrl(listener)` | Hears each link sent to the site, once; a link that arrived before any listener is given to the first one added |
| `explain(error)` | `{ code, words }`: a failure of `orivon.*` as one plain sentence |
| `retryOnLimit(fn)` | Runs `fn` again, after a longer wait each time, when Orivon holds the site back with `limit` |

| `siteState()` | The page is |
|---|---|
| `absent` | Not in Orivon: no `window.orivon` |
| `registered` | Orivon knows this site's manifest |
| `unregistered` | Orivon has no manifest for it: an ordinary website, or a site not added yet |
| `refused` | A page Orivon will not speak for |

`unregistered` is read from a rejection with the code `internal`, the one case the contracts name as provisional and tell an app not to switch on: it holds for the synced Orivon and is *provisional* until Orivon gives that case a code of its own.

One store, three frameworks. Each re-renders when a grant changes in Settings:

```js
// React
import { useSyncExternalStore } from 'react'
import { grants } from 'orivon-site'

export const useGrants = () => useSyncExternalStore(grants.subscribe, grants.get, grants.get)
```

```js
// Vue
import { onUnmounted, shallowRef } from 'vue'
import { grants } from 'orivon-site'

export function useGrants () {
  const snapshot = shallowRef(grants.get())
  onUnmounted(grants.subscribe(() => { snapshot.value = grants.get() }))
  return snapshot
}
```

```js
// Svelte: the store contract calls the callback at once, then on each change
import { grants } from 'orivon-site'

export const grantsStore = {
  subscribe: (run) => { run(grants.get()); return grants.subscribe(() => run(grants.get())) }
}
```

A link reaches `onOpenUrl((url) => openLink(url))` when its scheme is in `protocols` and the person chose this site to open it. `orivon-site/testing` has a fake `window.orivon` for a site's unit tests.

---

[All docs](../README.md#documentation) · See also: [Checking a site](site-checking.md)
