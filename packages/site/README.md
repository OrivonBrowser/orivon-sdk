# @orivon/site

What a Web3site's page imports to work with `window.orivon`, whatever it is built with. MIT-licensed, taken into a developer's own project:

- **`src/index.js`**: one plain JavaScript file with no imports, no framework and no build step. It needs no window, and the only global it reads as it is
  loaded is `globalThis.orivon`, for the export `orivon`; every other global waits until a function is called. So it can be imported where there is
  no window (server rendering, a prerender step, a unit test), where every function answers as a browser without Orivon would.
- **`src/testing/`**: a fake `window.orivon` for unit tests, in the state a test picks.
- **`gate/`**: the files a built Web3site carries so that a visitor outside Orivon sees a page that says what the site needs, in place of one that cannot run. See below.

In this repository today the package is not published; its only dependencies are `@orivon/contracts` (the types), and, for `@orivon/site/testing`,
`@orivon/integration` and `@orivon/standards`. Licence: [MIT](../../LICENSE-MIT). Its [`NOTICE`](NOTICE) says which files of the MIT packages are copied from Orivon.

```js
import { siteState, grants, onOpenUrl, explain } from '@orivon/site'

const state = await siteState() // 'absent' | 'unregistered' | 'registered' | 'refused'
onOpenUrl((url) => openLink(url)) // each link the person sends to this site, once
const granted = await grants.request({ capability: 'fs' }) // may prompt, then reads the grants again
  .catch((error) => { showMessage(explain(error).words); return false })
```

| Export | What it does |
|---|---|
| `orivon` | The page's `window.orivon`, the same object, when Orivon has put it in the page as the module is loaded, which is before the page's own scripts run. In any other place, another browser, a server render, a test with no fake, the main process of an Electron app, it is an object with the same members and the same types, and each function rejects, or throws where the browser's own answers at once (`orivon.fs.readFileSync`, `orivon.app.onOpenUrl`, and reading `version`), with one sentence that says the page is not running in Orivon and names `isOrivon()`. A module loaded before Orivon put its object in the page still reaches it: each call looks again. A bundler leaves it out of a page that imports only `isOrivon`: it marks the call that makes it as having no effect. |
| `getOrivon()` | The page's `window.orivon`, or `null`. Orivon gives it to the top frame of a tab only, so `null` in a frame is normal, and so it is in a Worker the page starts: call from the page and post the result. |
| `isOrivon()` | `true` when the page is open in Orivon, which is when `getOrivon()` finds an object. `false` in any other browser, in a server render, in a test and in the main process of an Electron app, where there is no window to hold one. |
| `siteState()` | `absent`: no `orivon`. `registered`: the browser knows this site's manifest. `unregistered`: it does not (a website, a Web3site not added yet). `refused`: the browser will not speak for this page. Rejects only for a failure no state describes, such as a `timeout`. |
| `grants` | The grants as a store. `get()` is a frozen `{ loaded, grants }` whose identity changes only when its content does; `subscribe(listener)` follows it and returns the function that stops; `refresh()` reads again; `request({ capability, patterns? })` asks the browser to grant, then reads again. Following reads the grants at the first listener and again whenever the document becomes visible, since a grant can be changed in Settings and the browser sends no event. |
| `onOpenUrl(listener)` | Hears each link sent to this site, once, as the browser's own listener does. A link that arrives while listeners are registered goes to those and is not kept. One that arrives while none is registered (the page is not listening yet, or a component is unmounted) is kept, the last sixteen, and given to the first listener added, oldest first, and then dropped, so a component that mounts again does not act on it again. Registers with the browser once. Returns the function that removes the listener. |
| `explain(error)` | `{ code, words }`: the code an error carries and one plain sentence for the person, a spent daily limit worded apart from calling too often. Anything with no code reads as `internal`. |
| `retryOnLimit(fn, { retries?, delayMs?, signal? })` | Runs `fn(attempt)`. On a `limit` it waits, twice as long each time, and runs it again, 3 times by default and 10 at most. A spent daily budget is never run again, nor is any other failure. |

## The store in a framework

Examples, not shipped code: the package has no adapter and imports no framework.

```js
// React
import { useSyncExternalStore } from 'react'
import { grants } from '@orivon/site'

export const useGrants = () => useSyncExternalStore(grants.subscribe, grants.get, grants.get)
```

```js
// Vue
import { onUnmounted, shallowRef } from 'vue'
import { grants } from '@orivon/site'

export function useGrants () {
  const snapshot = shallowRef(grants.get())
  onUnmounted(grants.subscribe(() => { snapshot.value = grants.get() }))
  return snapshot
}
```

```js
// Svelte: the store contract calls the callback at once, then on each change
import { grants } from '@orivon/site'

export const grantsStore = {
  subscribe: (run) => { run(grants.get()); return grants.subscribe(() => run(grants.get())) }
}
```

## The gate

`gate/` holds two classic scripts, a stylesheet, a mark and a `noscript` fragment that a build places in a Web3site's `<head>` and `<body>`. A visitor whose
browser is not Orivon sees "You are accessing a Web3site" with **Open in Orivon**, and can continue in the browser they have; in a frame the gate does
nothing, and inside Orivon it only holds a site whose tag says it waits for its permissions (`data-wait`) until they are granted. It is provisional: tested
against a fake page and in Chromium, Firefox and WebKit ([how](tests/README.md)). [`gate/README.md`](gate/README.md) is the contract for whoever
places the files: the tags and where they go, each `data-*` attribute, what the gate stores, the two fixed addresses and what it never does.

## Testing a site

`createFakeOrivon({ state?, manifest?, grants?, answerRequests?, answers?, decline? })` returns the fake and puts nothing on the page until `install()`, which
returns the function that puts back what was there. `state` is one of the four above (`registered` by default); `grants` are the capabilities already held;
`answerRequests` is `'accept'`, `'decline'` or a function of the request; `answers` and `decline` script `use`, which is the integration package's fake.
`fake.setGrants(...)` changes the grants as Settings would, `fake.open(url)` sends a link, and `fake.appCalls` lists the `app.*` calls the page made.

```js
import { createFakeOrivon } from '@orivon/site/testing'

const fake = createFakeOrivon({ state: 'unregistered' })
const restore = fake.install()
// ... render the page, expect the "add this site to Orivon" notice ...
restore()
```
