// The esbuild the SDK's own bundler runs: the project's own when one resolves from the project folder, works, and is one
// the shim's plugin takes; else `esbuild-wasm`, which the SDK depends on because it ships no native module.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type * as Esbuild from 'esbuild-wasm'
import { isFields } from '../findings.ts'

/** What the bundler calls of esbuild: the same in the package a project installs and in `esbuild-wasm`. */
export type EsbuildApi = Pick<typeof Esbuild, 'build' | 'transform' | 'stop' | 'version'>

export interface Engine {
  esbuild: EsbuildApi
  /** `project` for the project's own esbuild, `sdk` for the SDK's `esbuild-wasm`. */
  from: 'project' | 'sdk'
  /** Lets go of the engine: the SDK's own is stopped once no bundler of this process holds it. */
  release (): Promise<void>
}

const sdkRequire = createRequire(import.meta.url)

/** How many bundlers of this process hold the SDK's own esbuild. */
let sdkHolders = 0

/** `1.2.3` as numbers; a part that is no number is zero. */
const parts = (version: string): number[] => version.split('.').slice(0, 3).map((part) => Number.parseInt(part, 10) || 0)

/** Whether `version` is `floor` or newer. */
export function atLeast (version: string, floor: string): boolean {
  const [have, want] = [parts(version), parts(floor)]
  for (let at = 0; at < 3; at += 1) if ((have[at] ?? 0) !== (want[at] ?? 0)) return (have[at] ?? 0) > (want[at] ?? 0)
  return true
}

/** The oldest esbuild the shim's plugin takes, where the shim's package.json names one as `>=1.2.3`. */
export function esbuildFloor (shim: string): string | undefined {
  try {
    const found: unknown = JSON.parse(readFileSync(join(shim, 'package.json'), 'utf8'))
    const peers = isFields(found) ? found['peerDependencies'] : undefined
    const range = isFields(peers) ? peers['esbuild'] : undefined
    return typeof range === 'string' ? /^>=\s*(\d+\.\d+\.\d+)$/.exec(range.trim())?.[1] : undefined
  } catch {
    return undefined
  }
}

function isEsbuild (value: unknown): value is EsbuildApi {
  return isFields(value) && typeof value['build'] === 'function' && typeof value['transform'] === 'function' && typeof value['stop'] === 'function' && typeof value['version'] === 'string'
}

/** The esbuild that resolves from `dir`, when it is at least `floor` and answers a call: one whose own binary is missing loads and then fails. */
async function projectEsbuild (dir: string, floor: string | undefined): Promise<EsbuildApi | undefined> {
  try {
    const found: unknown = createRequire(join(dir, 'package.json'))('esbuild')
    if (!isEsbuild(found) || (floor !== undefined && !atLeast(found.version, floor))) return undefined
    await found.transform('')
    return found
  } catch {
    return undefined
  }
}

/**
 * The esbuild for the project in `dir`, bundling with the shim in `shim`. A project's own esbuild is never stopped here:
 * the project's other tools in this process may be using the same one, and it ends with the process.
 */
export async function loadEngine (dir: string, shim: string): Promise<Engine> {
  const own = await projectEsbuild(dir, esbuildFloor(shim))
  if (own !== undefined) return { esbuild: own, from: 'project', release: () => Promise.resolve() }
  const esbuild = sdkRequire('esbuild-wasm') as EsbuildApi
  sdkHolders += 1
  let held = true
  return {
    esbuild,
    from: 'sdk',
    async release () {
      if (!held) return
      held = false
      sdkHolders -= 1
      if (sdkHolders === 0) await esbuild.stop()
    }
  }
}
