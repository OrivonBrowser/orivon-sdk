// The documented list of libraries that answer a program's own dlopen is the list the sources answer.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

test('docs/site-linux.md names every library a dlopen is answered for', () => {
  const stems = [...read('../../gpu/opened.c').matchAll(/\{ "(lib[\w-]+)",/g)].map(([, stem]) => stem as string)
  expect(read('../../gpu/vk/opened.c')).toContain('libvulkan.so')
  const line = read('../../../../../docs/site-linux.md').split('\n').find((one) => one.includes('(`dlopen` of')) ?? ''
  expect(stems.length).toBeGreaterThan(6)
  for (const stem of [...stems, 'libvulkan']) expect(line).toContain(`\`${stem}\``)
  expect(line).not.toContain('are not there.')
})
