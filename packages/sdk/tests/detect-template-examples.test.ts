// The pages' three examples, each written into the template of its framework: in Vue and in Svelte, in TypeScript and in
// JavaScript, detection gives the rows and the uses it gives for React's same example, apart from the file and the place,
// though a call is written in the template there and in JSX here; and the support report prints the same lines.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import type { Detection, Use } from '../src/detect/types.ts'
import { supportReportOf } from '../src/report/support.ts'
import { withShim } from './docs-pages-checks.ts'
import { pageOf, projectOf, templateWith } from './docs-pages-support.ts'

const page = await pageOf('web3sites')
const variants = page.fences.flatMap((fence) => (fence.variant === null ? [] : [{ ...fence.variant, body: fence.body }]))
const EXAMPLES = ['FirstApp', 'NodeModules', 'ElectronModules']
const OTHERS = [['vue', 'ts'], ['vue', 'js'], ['svelte', 'ts'], ['svelte', 'js']] as const

/** What detection finds in `example` written to the file its variant names, in the template of `framework` and `lang`. */
async function detectionOf (example: string, framework: string, lang: string | null): Promise<{ file: string, found: Detection }> {
  const variant = variants.find((one) => one.example === example && one.framework === framework && one.lang === lang)
  if (variant === undefined) throw new Error(`the page has no ${example} in ${framework} ${String(lang)}`)
  return { file: variant.file, found: await detect(projectOf(templateWith(framework, lang, variant.file, variant.body))) }
}

/** A use as it reads apart from its file and place. */
const useOf = (use: Use): string => `${use.module} ${String(use.member)} ${JSON.stringify(use.args)} ${use.role} ${String(use.own)} ${String(use.package)}`

/** A row of the support report with its file and line as `FILE`, and the space between its cells as two spaces. */
const reportLine = (line: string, file: string): string => line.replaceAll(new RegExp(`${file.replace(/\./g, '\\.')}:\\d+`, 'g'), 'FILE').replace(/ {2,}/g, '  ')

describe('each example of the pages in Vue and in Svelte, against React\'s', () => {
  for (const example of EXAMPLES) {
    for (const [framework, lang] of OTHERS) {
      it(`${example} in ${framework} ${lang}: the rows and uses of React's, each in the variant's own file`, async () => {
        const react = await detectionOf(example, 'react', null)
        const other = await detectionOf(example, framework, lang)
        expect(other.found.uses.map(useOf).sort()).toEqual(react.found.uses.map(useOf).sort())
        expect(other.found.rows.map((row) => `${row.permission} ${String(row.value)} ${row.reads}`)).toEqual(react.found.rows.map((row) => `${row.permission} ${String(row.value)} ${row.reads}`))
        expect(other.found.warnings).toEqual(react.found.warnings)
        expect(new Set(other.found.uses.map((use) => use.file))).toEqual(new Set([other.file]))
      })

      it(`${example} in ${framework} ${lang}: the support report prints React's lines`, withShim('support.json', async () => {
        const react = await detectionOf(example, 'react', null)
        const other = await detectionOf(example, framework, lang)
        const reactLines = supportReportOf(react.found).lines.map((line) => reportLine(line, react.file))
        expect(reactLines.length, 'React\'s example has a report').toBeGreaterThan(0)
        expect(supportReportOf(other.found).lines.map((line) => reportLine(line, other.file))).toEqual(reactLines)
      }))
    }
  }

  it('ElectronModules reports the clipboard call each framework writes in its template at the line it is written on', withShim('support.json', async () => {
    for (const [framework, lang] of [['react', null], ...OTHERS] as const) {
      const { file, found } = await detectionOf('ElectronModules', framework, lang)
      const body = variants.find((one) => one.example === 'ElectronModules' && one.framework === framework && one.lang === lang)?.body ?? ''
      const line = body.split('\n').findIndex((text) => text.includes('clipboard.writeText(text)')) + 1
      expect(supportReportOf(found).lines.find((text) => text.includes('electron.clipboard.writeText')), `${framework} ${String(lang)}`).toContain(`${file}:${String(line)}`)
    }
  }))
})
