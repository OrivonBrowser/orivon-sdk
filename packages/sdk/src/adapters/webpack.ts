// What `orivon-sdk/webpack` gives a project webpack builds: `orivon()`, the one line of its config, `plugins: [orivon()]`
// (`webpack-plugin.ts` says what it does). The project stays built by its own commands (`build` and `start` in orivon.json):
// the SDK runs no webpack of the project's.
import { shimRoot } from '../shim-location.ts'
import { pluginFor } from './webpack-plugin.ts'
import type { OrivonWebpackPlugin } from './webpack-plugin.ts'

export type { OrivonWebpackPlugin, WebpackCompiler } from './webpack-plugin.ts'

export interface OrivonOptions {
  /** The folder of the shim package, in place of the installed one. */
  shim?: string
}

/** The webpack plugin: `plugins: [orivon()]` in webpack.config. */
export function orivon (options: OrivonOptions = {}): OrivonWebpackPlugin {
  return pluginFor({ shim: options.shim ?? shimRoot() })
}
