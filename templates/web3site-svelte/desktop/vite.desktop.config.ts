// The build of the page for both places it runs in. `desktop:build` writes it to dist/: the desktop app serves it from that
// folder, and `orivon-sdk build` makes the Web3site from it. `desktop:dev` serves the same page while you edit, which `orivon-sdk
// start` runs. It is the project's own configuration with two settings laid over it.
import { defineConfig, mergeConfig } from 'vite'
import { orivon } from 'orivon-sdk/vite'
import config from './vite.config.ts'

export default mergeConfig(config, defineConfig({
  // The page names its scripts beside it, so the same files are served from the app's own address in Electron and from the site's in Orivon.
  base: './',
  // Node's modules and electron are asked for when the page runs: of Electron on the desktop, of Orivon in a tab.
  plugins: [orivon({ desktop: true })],
}))
