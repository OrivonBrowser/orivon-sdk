// What the SDK's own bundler says of a script it cannot make, or makes with a caveat. What esbuild and the shim say of a
// source file is passed on in their own words, with the file and the line.
import { shown } from './shared.ts'

/** The shim's own sentence for a Node module it has none for, up to the importer it names: the finding carries the file and the line itself. */
export const BUNDLE_UNMAPPED = /^('[^']+' is a Node builtin the Orivon shim has no module for)\b/

/** How esbuild's sentences about an `await` outside every function begin, whatever the reason it gives. */
export const BUNDLE_AWAIT = 'Top-level await is '

export const bundleShimNoPlugin = (folder: string): string => `the orivon-shim at ${shown(folder)} has no esbuild plugin (its main export gives no orivonShimPlugin), so no script can be bundled with it: install the version this SDK names`
export const bundleShimNotShared = (folder: string): string =>
  `the orivon-shim at ${shown(folder)} cannot build a bundle that shares one runtime with the others of an Electron app: its esbuild plugin takes no options, so nothing was bundled; install the version this SDK names`
export const bundleShimNoReplace = (folder: string): string =>
  `the orivon-shim at ${shown(folder)} cannot replace an import or defer an add-on, which a plugin of this project asks, so nothing was bundled; install the version this SDK names`
export const bundleAwaitInScript = 'awaits outside every function, which only an ES module can: nothing was bundled as a script; ask for an ES module (a <script type="module"> in a page)'
export const bundleNotScript = (output: string): string => `the bundle would write ${shown(output)}, which is no script: the SDK's own bundler writes one script for each entry, so import the style sheet from the page instead`
export const bundleNoOutput = 'esbuild wrote no script for this entry'
export const bundleSqliteInScript = 'holds the SQLite engine, which finds sqlite3.wasm beside an ES module only: a script that is no module opens no database unless the app hands the engine its WebAssembly itself'
