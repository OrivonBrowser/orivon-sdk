// Assembles an Electron app for Orivon between the framework's build and the staging of the site: the boot script and its
// config, the one shared runtime, the bundles of the main process, the preload and each utility process, and the files the
// app reads. It writes them inside the build's raw folder and holds each page's scripts until the boot releases them.
import type { OwnBundler } from '../bundle/own-bundler.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'

/** Writes the app's files into `rawDir` and changes the pages there; `bundle` is the bundler that makes the scripts. */
export function assemblePort (input: { project: Project, rawDir: string, bundle: OwnBundler }): Promise<{ problems: Finding[] }> {
  throw new Error('assemblePort: not built')
}
