// `window.orivon`, `window.orivonIntegration` and the global `orivon`, as the contracts declare them, but for one thing: a project that
// installs orivon-sdk is a Web3site, written to run in Orivon, so the global `orivon` is typed as always there. Types only: nothing here runs.
import type { Orivon } from '@orivon/contracts'

declare global {
  interface OrivonPresence {
    /**
     * Typed as always there, as the pages write it. At run time it is absent wherever the page runs outside Orivon: the desktop app of
     * a port, another browser after "Continue in this browser", a server render; `isOrivon()` tells.
     */
    orivon: Orivon
  }
}
