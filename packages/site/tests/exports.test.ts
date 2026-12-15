import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '..', 'src')

/** The names a file exports as values: functions, constants and `export { ... }` lists, as text. Types are the declarations' alone. */
function valueExports (text: string): string[] {
  const names = new Set<string>()
  for (const match of text.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(match[1] as string)
  for (const match of text.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of (match[1] as string).split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()
      if (name !== undefined && name !== '') names.add(name)
    }
  }
  return [...names].sort()
}

describe('index.js and index.d.ts', () => {
  it('export the same names, so neither can drift from the other', async () => {
    const code = valueExports(await readFile(join(SRC, 'index.js'), 'utf8'))
    const types = valueExports(await readFile(join(SRC, 'index.d.ts'), 'utf8'))
    expect(code).toEqual(['explain', 'getOrivon', 'grants', 'isOrivon', 'onOpenUrl', 'orivon', 'retryOnLimit', 'siteState'])
    expect(types).toEqual(code)
  })

  it('read as the guard reads them: a type is not an export, an overload is one name', () => {
    const text = 'export function a (): void\nexport function a (x: 1): void\nexport const b = 1\nexport type T = 1\nexport { c, d as e }'
    expect(valueExports(text)).toEqual(['a', 'b', 'c', 'e'])
  })

  it('open with a header that names the version of the package', async () => {
    const [first] = (await readFile(join(SRC, 'index.js'), 'utf8')).split('\n')
    const { version } = JSON.parse(await readFile(join(SRC, '..', 'package.json'), 'utf8')) as { version: string }
    expect(first).toMatch(new RegExp(`^// @orivon/site ${version.replaceAll('.', '\\.')} `))
  })

  it('has no import and no export from another file, because a site may copy it', async () => {
    const text = await readFile(join(SRC, 'index.js'), 'utf8')
    expect(text).not.toMatch(/^\s*import\s[^(]/m)
    expect(text).not.toMatch(/^\s*export\s.*\sfrom\s/m)
    expect(text).not.toMatch(/\brequire\s*\(/)
  })
})
