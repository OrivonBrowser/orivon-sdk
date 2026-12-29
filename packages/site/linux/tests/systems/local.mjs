// The sites were made on another machine. A build's record holds a digest of the display's package, which in a clone of
// the SDK has in it the bundle that each machine builds for itself (dist/, with the times of its sources), so `preview`
// would call every site stale. The bundle is built here once, and each record is told this machine's digest.
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export async function takeAsBuiltHere (sites, names) {
  const { builtDir } = await import(new URL('../../tool/pages.js', import.meta.url).href)
  const { sourceDigest } = await import(new URL('../../../../sdk/src/bundle/build-source.ts', import.meta.url).href)
  const { projectAt } = await import(new URL('../../../../sdk/src/project.ts', import.meta.url).href)
  await builtDir()
  for (const name of names) {
    const dir = resolve(sites, name)
    const at = join(dir, '.orivon/build.json')
    const record = JSON.parse(readFileSync(at, 'utf8'))
    record.manifest = sourceDigest(projectAt(dir).project)
    writeFileSync(at, `${JSON.stringify(record, null, 2)}\n`)
  }
}
