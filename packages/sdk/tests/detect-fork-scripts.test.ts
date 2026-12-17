// What detection hands `build` and `start` of the scripts the code forks: each script's own file, where its address on the site
// comes from (the path the fork writes, or the bundler's for a file beside the code), and the first fork that starts it. A script
// the code does not write a readable path for is no entry of the list: it is the warning of `warnForkScript` instead.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { projectOf } from './adapter-support.ts'
import { readSite, siteFiles } from './detect-site-support.ts'

const FORK = "import { fork } from 'node:child_process'\n"
const CHILD = "import fs from 'node:fs'\nfs.writeFileSync('out.txt', 'x')\n"

describe('the scripts a site forks', () => {
  it('names a script given as a path by its file, its address from the site\'s root and the fork that starts it', async () => {
    const found = await readSite(`${FORK}fork('/jobs/child.js')\n`, { 'jobs/child.js': CHILD })
    expect(found.detection.forks).toEqual([{ file: 'jobs/child.js', address: 'jobs/child.js', fork: { file: 'main.js', line: 2 } }])
  })

  it('gives the address as the site serves it: decoded, with no query or hash, and a path with no slash from the root', async () => {
    const found = await readSite(`${FORK}fork('/my%20child.js?v=2#top')\nfork('other.js')\n`, { 'my child.js': CHILD, 'other.js': CHILD })
    expect(found.detection.forks).toEqual([
      { file: 'my child.js', address: 'my child.js', fork: { file: 'main.js', line: 2 } },
      { file: 'other.js', address: 'other.js', fork: { file: 'main.js', line: 3 } }
    ])
  })

  it('names a script given as a URL beside the code with no address, which only the bundler that ships it gives', async () => {
    const found = await readSite(`${FORK}fork(new URL('./jobs/child.js', import.meta.url))\n`, { 'jobs/child.js': CHILD })
    expect(found.detection.forks).toEqual([{ file: 'jobs/child.js', address: null, fork: { file: 'main.js', line: 2 } }])
  })

  it('gives a URL written from the root of the site its path as the address', async () => {
    const found = await readSite(`${FORK}fork(new URL('/jobs/child.js', import.meta.url))\n`, { 'jobs/child.js': CHILD })
    expect(found.detection.forks).toEqual([{ file: 'jobs/child.js', address: 'jobs/child.js', fork: { file: 'main.js', line: 2 } }])
  })

  it('lists a script once, by the first fork that starts it', async () => {
    const found = await readSite(`${FORK}fork('/child.js')\nfork('/child.js')\n`, { 'child.js': CHILD })
    expect(found.detection.forks).toEqual([{ file: 'child.js', address: 'child.js', fork: { file: 'main.js', line: 2 } }])
  })

  it('lists the script a script forks, with the script that forks it as its fork', async () => {
    const found = await readSite(`${FORK}fork('/child.js')\n`, { 'child.js': `${FORK}fork('/grandchild.js')\n`, 'grandchild.js': CHILD })
    expect(found.detection.forks).toEqual([
      { file: 'child.js', address: 'child.js', fork: { file: 'main.js', line: 2 } },
      { file: 'grandchild.js', address: 'grandchild.js', fork: { file: 'child.js', line: 2 } }
    ])
  })

  it('lists a script that uses nothing too: it is bundled all the same', async () => {
    const found = await readSite(`${FORK}fork('/child.js')\n`, { 'child.js': "process.send('hi')\n" })
    expect(found.detection.forks).toEqual([{ file: 'child.js', address: 'child.js', fork: { file: 'main.js', line: 2 } }])
  })

  it('lists the public folder\'s file of a Vite project by its path from the project, and the address from the site', async () => {
    const files = {
      ...siteFiles(''),
      'orivon.json': '{ "framework": "vite" }\n',
      'index.html': '<!doctype html>\n<html><body><script type="module" src="/src/main.js"></script></body></html>\n',
      'src/main.js': `${FORK}fork('/child.js')\n`,
      'public/child.js': CHILD
    }
    const found = await detect(projectOf(files))
    expect(found.forks).toEqual([{ file: 'public/child.js', address: 'child.js', fork: { file: 'src/main.js', line: 2 } }])
  })

  it.each([
    ['a path the code takes as it runs', 'fork(process.argv[2])\n'],
    ['a file the site does not hold', "fork('/missing.js')\n"],
    ['an address on another site', "fork('https://example.com/child.js')\n"]
  ])('leaves a script it cannot read out of the list (%s)', async (_case, code) => {
    const found = await readSite(`${FORK}${code}`)
    expect(found.detection.forks).toBeUndefined()
    expect(found.warnings).toEqual(['not-declared main.js:2'])
  })

  it('has no list where the site forks nothing', async () => {
    const found = await readSite("import fs from 'node:fs'\nfs.existsSync('a')\n")
    expect('forks' in found.detection).toBe(false)
  })
})
