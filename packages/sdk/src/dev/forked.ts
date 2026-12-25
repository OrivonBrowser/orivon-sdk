// The scripts a page's code starts with `child_process.fork`, answered by `start` as `build` ships them: bundled for Orivon, at the
// address the fork names, so the call works in a tab as it will in the built site. The proxy asks here for each request that is
// not the manifest; an address a fork writes (`/child.js`) is answered from a bundle of the script's source, made when it is first
// asked for and again once a file it was made from has changed, and the address a framework gives a script named beside the code is
// known for the projects whose dev server serves a file under its own path (Vite's, a site of plain pages): any other framework
// serves that script as it does, said once. A script that cannot be bundled is answered with its problem, and said at the terminal
// once. What the bundler is asked is `build`'s, but for a bundle that is read rather than minified.
import { rmSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { pagesFolder } from '../adapters/static-pages.ts'
import { stampOf } from '../adapters/static-scan.ts'
import { bundleScript } from '../bundle/forked.ts'
import { ownBundler } from '../bundle/own-bundler.ts'
import type { BundleExtras, OwnBundler } from '../bundle/own-bundler.ts'
import type { Detection, ForkedScript } from '../detect/types.ts'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { makingOf } from '../project.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import type { ForkedAnswer } from './proxy-forked.ts'

export interface ForkedServer {
  /** The answer for the address `pathname` of a request, decoded, when a fork of the site starts a script there; none for any other address. */
  answer: (pathname: string) => Promise<ForkedAnswer> | undefined
  /** Ends the bundler and removes what it wrote. */
  close: () => Promise<void>
}

export interface ForkedOptions {
  /** The project and what detection finds in it as they are now: read for each request. */
  now: () => { project: Project, detected: Detection }
  /** The shim's folder. */
  shim: string
  /** What the project's plugins ask of every bundle, as they are when the first script is bundled. */
  extras?: () => BundleExtras
  /** Where a finding is said, once. */
  say: (finding: Finding) => void
}

/** The folder, in the project's state folder, that a bundle is written in before it is read back. */
const SCRATCH = 'forked'

/** The folder the project's dev server serves a file from under its own path: the project's for Vite's, the pages' for a site of plain pages, none for any other. */
function servedFrom (project: Project): string | undefined {
  const maker = makingOf(project)?.maker
  if (maker === 'vite') return project.dir
  if (maker === 'static') {
    const pages = pagesFolder(project)
    return 'dir' in pages ? pages.dir : undefined
  }
  return undefined
}

/** The script of each address a request may carry for it, as `start` answers it: the path a fork writes, or the script's own path under the folder the dev server serves from. */
function addressesOf (project: Project, forks: readonly ForkedScript[], told: (script: ForkedScript) => void): Map<string, ForkedScript> {
  const found = new Map<string, ForkedScript>()
  const folder = servedFrom(project)
  for (const script of forks) {
    if (script.address !== null) {
      found.set(`/${script.address}`, script)
      continue
    }
    const own = folder === undefined ? undefined : relative(folder, join(project.dir, script.file))
    if (own === undefined || own === '' || own.startsWith('..')) told(script)
    else found.set(`/${own.split(sep).join(posix.sep)}`, script)
  }
  return found
}

/** What `start` answers for the scripts a page forks. */
export function forkedServer (options: ForkedOptions): ForkedServer {
  /** The answer made for each script, with the files it was made from and how they stood. */
  const kept = new Map<string, { inputs: string[], stamps: string, answer: ForkedAnswer }>()
  const making = new Map<string, Promise<ForkedAnswer>>()
  const said = new Set<string>()
  let bundler: Promise<OwnBundler> | undefined
  let scratch: string | undefined
  /** What the plugins asked of the bundles made so far: another asking makes a new bundler and every bundle again. */
  let asked = JSON.stringify(options.extras?.() ?? {})

  const stampsOf = (files: readonly string[]): string => files.map((file) => `${file}:${stampOf(file) ?? ''}`).join('\n')

  const sayOnce = (finding: Finding): void => {
    const key = `${finding.level}\0${finding.file}\0${finding.what}`
    if (said.has(key)) return
    said.add(key)
    options.say(finding)
  }

  async function bundled (project: Project, script: ForkedScript): Promise<ForkedAnswer> {
    const at = `${script.fork.file}:${String(script.fork.line)}`
    scratch = join(project.stateDir, SCRATCH)
    try {
      bundler ??= ownBundler(project, options.shim, options.extras?.() ?? {})
      const made = await bundler.catch((error: unknown) => {
        bundler = undefined
        throw error
      })
      const result = await bundleScript(made, project, script, 'start', scratch)
      for (const finding of result.findings) sayOnce(finding)
      const answer = result.text === undefined
        ? { status: 500, text: result.findings.filter((finding) => finding.level === 'problem').map(words.findingLine).join('\n') || words.findingLine(problem(at, script.file)) }
        : { status: 200, text: result.text }
      kept.set(script.file, { inputs: result.inputs, stamps: stampsOf(result.inputs), answer })
      return answer
    } catch (error) {
      const finding = problem(script.file, (error as Error).message)
      sayOnce(finding)
      return { status: 500, text: words.findingLine(finding) }
    }
  }

  function follow (): void {
    const now = JSON.stringify(options.extras?.() ?? {})
    if (now === asked) return
    asked = now
    kept.clear()
    const before = bundler
    bundler = undefined
    void before?.then((one) => one.close(), () => undefined)
  }

  return {
    answer (pathname) {
      follow()
      const { project, detected } = options.now()
      const forks = detected.forks ?? []
      if (forks.length === 0) return undefined
      const script = addressesOf(project, forks, (one) => { sayOnce(warning(`${one.fork.file}:${String(one.fork.line)}`, words.forkedServedAsIs(one.file))) }).get(pathname)
      if (script === undefined) return undefined
      const had = kept.get(script.file)
      if (had !== undefined && had.stamps === stampsOf(had.inputs)) return Promise.resolve(had.answer)
      const running = making.get(script.file) ?? bundled(project, script).finally(() => { making.delete(script.file) })
      making.set(script.file, running)
      return running
    },
    async close () {
      const made = bundler
      bundler = undefined
      if (made !== undefined) await made.then((one) => one.close(), () => undefined)
      if (scratch !== undefined) rmSync(scratch, { recursive: true, force: true })
    }
  }
}
