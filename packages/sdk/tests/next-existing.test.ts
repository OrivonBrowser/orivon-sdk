// `init`, then `build`, in a Next.js project that existed before `init`, with the real Next.js: a project whose configuration does
// not pass through withOrivon, and whose page imports `fs` and shows an image through `next/image`, stops before Next.js runs with one
// problem for each setting it lacks. With the lines those problems name added, it builds, and what `build` says of its source (the
// Permissions block and the support report) and of the site it fits is what it says of a new project from the template with the same
// page. It runs where ORIVON_SDK_FIXTURE_MODULES names a node_modules that holds next, react, react-dom and their types and the shim
// is built, and is skipped elsewhere.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { installedTemplate, templateNeeds, withPackages } from './docs-pages-checks.ts'
import { runCli } from './docs-pages-support.ts'

// Next.js sends nothing of these runs to its makers.
process.env['NEXT_TELEMETRY_DISABLED'] = '1'

const PAGE = `'use client'

import Image from 'next/image'
import { readFileSync } from 'fs'
import { useEffect, useState } from 'react'

export default function Page() {
  const [notes, setNotes] = useState('')

  useEffect(() => {
    setNotes(readFileSync('notes.txt', 'utf8'))
  }, [])

  return (
    <main>
      <Image src="/logo.png" alt="" width={16} height={16} />
      <pre>{notes}</pre>
    </main>
  )
}
`
/** The configuration `create-next-app` writes in TypeScript, with the static export a developer sets from Next's own documentation. */
const CONFIG = `import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
};

export default nextConfig;
`
/** The same configuration with the two lines the check names added. */
const WRAPPED = `import type { NextConfig } from "next";
import { withOrivon } from "orivon-sdk/next";

const nextConfig: NextConfig = {
  output: "export",
};

export default withOrivon(nextConfig);
`
/** The package.json of a project `create-next-app` made, with `orivon-sdk` installed to run `init`. */
const PACKAGE = `${JSON.stringify({
  name: 'notes-app',
  version: '0.1.0',
  private: true,
  scripts: { dev: 'next dev', build: 'next build', start: 'next start' },
  dependencies: { next: '16.5.1', react: '19.3.1', 'react-dom': '19.3.1' },
  devDependencies: { '@types/node': '24.19.5', '@types/react': '19.3.3', '@types/react-dom': '19.3.0', 'orivon-sdk': SDK_VERSION, typescript: '5.9.3' }
}, null, 2)}\n`
const EXTRA = { 'public/logo.png': 'a logo' }
const BUILD_LIMIT = 280_000

/** What `build` said before it ran Next.js (the Permissions block and the support report), and what it said of the site after. */
function said (text: string): { source: string[], site: string[] } {
  const lines = text.split('\n').filter((line) => line !== '')
  const ran = lines.findIndex((line) => line.startsWith('> Next.js '))
  return {
    source: lines.slice(0, ran === -1 ? lines.length : ran),
    site: lines.filter((line) => /^(?:Copied \.orivon\/raw to dist|Prepared \d+ pages|Visitor page on)/.test(line))
  }
}

describe('a Next.js project that existed before init, with the real Next.js', () => {
  it('stops before Next.js runs with the line to add, then builds as a new project does', withPackages(templateNeeds('next', true), async () => {
    const fresh = await installedTemplate('next', null, 'app/page.tsx', PAGE, EXTRA)
    const made = await runCli(fresh, ['build'], undefined, BUILD_LIMIT)
    expect(made.code, made.text).toBe(0)

    const dir = await installedTemplate('next', null, 'app/page.tsx', PAGE, { ...EXTRA, 'next.config.ts': CONFIG, 'package.json': PACKAGE })
    for (const file of ['orivon.json', 'orivon-env.d.ts']) rmSync(join(dir, file))
    const init = await runCli(dir, ['init'])
    expect(init.code, init.text).toBe(0)
    expect(JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8'))).toEqual({ framework: 'next' })
    expect(init.lines.filter((line) => line.includes('orivon-sdk build and start stop'))).toEqual([words.initNextMissing(1, ['next.config.ts'])])

    const stopped = await runCli(dir, ['build'], undefined, BUILD_LIMIT)
    expect(stopped.code, stopped.text).toBe(1)
    expect(said(stopped.text).source).toEqual([...said(made.text).source, words.findingLine({ level: 'problem', file: 'next.config.ts:7', what: words.adaptersNextWrap('nextConfig', false) })])
    expect(stopped.text, 'Next.js ran').not.toMatch(/▲ Next\.js|Module not found/)

    writeFileSync(join(dir, 'next.config.ts'), WRAPPED)
    const built = await runCli(dir, ['build'], undefined, BUILD_LIMIT)
    expect(built.code, built.text).toBe(0)
    expect(said(built.text)).toEqual(said(made.text))
    expect(said(built.text).site).toHaveLength(3)
    expect(existsSync(join(dir, 'dist/index.html'))).toBe(true)
    expect(readFileSync(join(dir, 'dist/index.html'), 'utf8'), 'next/image serves the file as it is').toContain('src="/logo.png"')
  }), 600_000)
})
