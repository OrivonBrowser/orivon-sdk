// The build variables of a kind of build, and its .pc files.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SDK = fileURLToPath(new URL('../../../../../sdk/bin/orivon-sdk.js', import.meta.url))

export function envOf (kind) {
  const text = execFileSync(process.execPath, [SDK, 'linux', 'env'], { env: { ...process.env, ORIVON_BUILD: kind }, stdio: ['ignore', 'pipe', 'ignore'] }).toString()
  const env = { ...process.env }
  for (const [, key, value] of text.matchAll(/^export (\w+)='(.*)'$/gm)) env[key] = value
  return env
}

export function pcsOf (env) {
  return ['lib/pkgconfig', 'share/pkgconfig'].flatMap((d) => {
    const at = join(env.ORIVON_PREFIX, d)
    return existsSync(at) ? readdirSync(at).filter((f) => f.endsWith('.pc')).map((f) => ({ name: f.slice(0, -3), file: join(at, f), data: d.startsWith('share') })) : []
  })
}
