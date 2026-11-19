// Throwaway directory trees for the guards' tests.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const made: string[] = []

/** Creates a temporary root holding `files` (relative path to text) and returns it. */
export async function makeTree (files: Record<string, string | Uint8Array>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'orivon-sdk-test-'))
  made.push(root)
  for (const [file, content] of Object.entries(files)) {
    const path = join(root, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  return root
}

/** Removes every tree made since the last call; run it after each test. */
export async function removeTrees (): Promise<void> {
  await Promise.all(made.splice(0).map((root) => rm(root, { recursive: true, force: true })))
}

/** `count` lines of `text`, newline-terminated. */
export function lines (count: number, text = 'x'): string {
  return `${Array.from({ length: count }, () => text).join('\n')}\n`
}

/** A tree that every guard accepts. */
export function cleanFiles (): Record<string, string> {
  const manifest = (name: string): string => JSON.stringify({ name, version: '0.0.0' })
  return {
    'package.json': manifest('orivon-sdk'),
    'packages/contracts/package.json': manifest('@orivon/contracts'),
    'packages/standards/package.json': manifest('@orivon/standards'),
    'packages/integration/package.json': manifest('@orivon/integration'),
    'packages/sdk/package.json': manifest('@orivon/sdk'),
    'scripts/private-words.json': JSON.stringify({ _why: 'test', words: ['hidden-thing'] }),
    'README.md': '# A page\n\nNothing to hide.\n',
    'scripts/ok.ts': '// Says why.\nexport const ok = true\n'
  }
}
