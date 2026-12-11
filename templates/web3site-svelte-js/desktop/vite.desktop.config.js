// The build of the page for both places it runs in. `desktop:build` writes it to dist/: the desktop app loads it from that
// file, and `orivon-sdk build` makes the Web3site from it. `desktop:dev` serves the same page while you edit, which `orivon-sdk
// start` runs. It is the project's own configuration with two settings laid over it.
import { defineConfig, mergeConfig } from 'vite'
import { orivon } from 'orivon-sdk/vite'
import config from './vite.config.js'

export default mergeConfig(config, defineConfig({
  // A page loaded from a file finds its scripts beside it, not at the root of a server.
  base: './',
  // Node's modules and electron are asked for when the page runs: of Electron on the desktop, of Orivon in a tab.
  plugins: [orivon({ desktop: true })],
}))
