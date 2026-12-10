// The JavaScript twin of each framework template is what `npm run generate:templates` would write now: no file edited, none
// missing, none left over. Nothing here is written, so a stale twin is a failure and not a fix.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TEMPLATES_DIR, TWIN_SUFFIX, filesOf, twinFiles, typescriptTemplates } from './gen-templates.ts'
import { isInvokedDirectly, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'

const RUN = 'run `npm run generate:templates`'

/** The problems of the twins under `root`. */
export function checkTemplates (root: string): Problem[] {
  const problems: Problem[] = []
  for (const name of typescriptTemplates(root)) {
    const folder = `${TEMPLATES_DIR}/${name}${TWIN_SUFFIX}`
    let wanted: Record<string, string>
    try {
      wanted = twinFiles(name, root)
    } catch (error) {
      problems.push({ file: `${TEMPLATES_DIR}/${name}`, what: `has no JavaScript twin: ${(error as Error).message}` })
      continue
    }
    let onDisk: string[] = []
    try {
      onDisk = filesOf(join(root, folder))
    } catch {
      problems.push({ file: folder, what: `is missing: ${RUN}` })
      continue
    }
    for (const path of [...new Set([...Object.keys(wanted), ...onDisk])].sort()) {
      const file = `${folder}/${path}`
      if (!(path in wanted)) problems.push({ file, what: `is in the twin and its template makes no such file: ${RUN}, which removes it` })
      else if (!onDisk.includes(path)) problems.push({ file, what: `is missing: ${RUN}` })
      else if (readFileSync(join(root, file), 'utf8') !== wanted[path]) problems.push({ file, what: `differs from what ${RUN.slice(4)} writes from ${TEMPLATES_DIR}/${name}: edit the template there, then ${RUN}` })
    }
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:templates', checkTemplates(rootFromArgv()))
