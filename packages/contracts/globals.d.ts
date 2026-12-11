// The globals the browser injects, which the contracts name but cannot declare
// themselves: `window.orivon` in a page, `window.orivonIntegration` only in the
// sealed document of a page-hosted integration. Written by hand, and
// check:ambient keeps it equal to what the synced contracts say.
import type { Orivon, OrivonIntegrationHost } from './src/index.ts'

declare global {
  /**
   * Empty here, so the global `orivon` is `Orivon | undefined`. A program whose pages are written to run in Orivon declares
   * `orivon: Orivon` in it, and the global `orivon`, read bare or through `window` or `globalThis`, is then `Orivon`.
   */
  interface OrivonPresence {}
  interface Window {
    readonly orivon?: Orivon
    readonly orivonIntegration?: OrivonIntegrationHost
  }
  interface WorkerGlobalScope {
    readonly orivon?: Orivon
  }
  var orivon: OrivonPresence extends { orivon: Orivon } ? Orivon : Orivon | undefined
  var orivonIntegration: OrivonIntegrationHost | undefined
}
