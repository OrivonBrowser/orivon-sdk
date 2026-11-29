// Every page of a site folder made to fit, and the files the pages now refer to written beside them. What `build`
// runs over the folder a framework wrote, once, before the manifest is hashed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { fitPage } from './page.ts'
import { holdsRows } from './page-handlers.ts'
import type { PageOptions } from './page.ts'
import { walkSite } from './walk.ts'

export interface FittedTree {
  findings: Finding[]
  /** The pages that were rewritten, from the site's root, in the order of their canonical paths. */
  pages: string[]
  /** The files written beside them, from the site's root; a file already there with these bytes is not written again. */
  files: string[]
  /** How many of those hold the rows of `on...=` attributes (the early file and a handlers file with a row, not the handlers file that only tells the early file the body has been read). */
  attributeFiles: number
}

/** The files of a site that are pages, and the reading of one as text, which `check` and `build` share. */
export const PAGE = /\.html?$/i
export const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** Whether `path` is free, already holds `text`, or holds anything else (another file, or a folder, which a file cannot replace). */
function claim (path: string, text: string): 'free' | 'same' | 'taken' {
  try {
    return readFileSync(path).equals(Buffer.from(text, 'utf8')) ? 'same' : 'taken'
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'free' : 'taken'
  }
}

/**
 * Every `.html` and `.htm` page of the folder at `root`, walked as a bundle is, fitted by `fitPage`. Nothing is written
 * unless the whole folder can be: the walk's refusals, and a file the pages would write whose name a file with other
 * content holds, are problems, and then the folder is left exactly as it was. A second run over the result writes nothing when
 * `options` place no text. A pass that places text would place it again, so with `options.placedScript` a page that already loads
 * that script is a problem and the whole folder is refused; `build` never makes a second pass, since it fits a fresh copy each time.
 */
export function fitTree (root: string, options: PageOptions = {}): FittedTree {
  const walked = walkSite(root)
  if (walked.problems.length > 0) return { findings: walked.problems, pages: [], files: [], attributeFiles: 0 }
  const findings: Finding[] = []
  const rewritten: { path: string, text: string }[] = []
  const planned = new Map<string, string>()
  for (const file of walked.files) {
    if (!PAGE.test(file.relative)) continue
    let text: string
    try {
      text = UTF8.decode(readFileSync(file.absolute))
    } catch {
      findings.push(warning(file.relative, words.pageNotUtf8))
      continue
    }
    const fitted = fitPage(text, file.relative, options)
    findings.push(...fitted.findings)
    if (fitted.text !== text) rewritten.push({ path: file.relative, text: fitted.text })
    for (const made of fitted.files) if (!planned.has(made.path)) planned.set(made.path, made.text)
  }
  const fresh: { path: string, text: string }[] = []
  for (const [path, text] of planned) {
    const claimed = claim(join(root, path), text)
    if (claimed === 'free') fresh.push({ path, text })
    else if (claimed === 'taken') findings.push(problem(path, words.pageFileTaken))
  }
  if (findings.some((finding) => finding.level === 'problem')) return { findings, pages: [], files: [], attributeFiles: 0 }
  try {
    for (const file of [...fresh, ...rewritten]) {
      mkdirSync(dirname(join(root, file.path)), { recursive: true })
      writeFileSync(join(root, file.path), file.text)
    }
  } catch (error) {
    return { findings: [...findings, problem('.', words.cannotWrite(root, (error as Error).message))], pages: [], files: [], attributeFiles: 0 }
  }
  return { findings, pages: rewritten.map((page) => page.path), files: fresh.map((file) => file.path), attributeFiles: fresh.filter((file) => /\.(?:handlers|early)\.[0-9a-f]{12}\.js$/.test(file.path) && holdsRows(file.text)).length }
}
