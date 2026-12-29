// What a page holds of the graphics card: programs, share groups, memory. Past a bound the program gets the error Linux
// has for it (EGL_BAD_ALLOC 0x3003, GL_OUT_OF_MEMORY 0x505) and goes on.
import { cpSync, mkdirSync } from 'node:fs'
import { check, note, run, join, OUT, PROGRAMS } from './lib.mjs'

const lines = (b, url, re) => b.text(url).split('\n').filter((l) => re.test(l))

async function start (s, program, args, extra = {}) {
  const b = await s.browser()
  const site = await s.site(program, args, extra)
  if (extra.files === undefined) {
    await b.open(site.url)
    await b.answer('Allow')
  } else {
    b.allowAll()
    await b.open(site.url)
  }
  return { b, url: site.url }
}

function files () {
  const folder = join(OUT, 'many-files')
  mkdirSync(folder, { recursive: true })
  cpSync(join(PROGRAMS, 'gpu.wasm'), join(folder, 'gpu.wasm'))
  return folder
}

await run(import.meta.url, {
  async groups (s) {
    const { b, url } = await start(s, 'gpu', ['gl', 'groups=8', 'contexts=20', 'frames=20'])
    await b.said(url, /end frame/, 60_000)
    note(lines(b, url, /gl |eglCreate/).join(' | '))
    check('l-shared-contexts', /gl contexts made 20/.test(b.text(url)))
    // Past the four WebGL contexts a browser keeps for one program a further context shares an earlier one's objects.
    check('l-share-groups', /gl groups made 8/.test(b.text(url)) && /shares the objects/.test(b.text(url)) && /gl one more after destroying: ok/.test(b.text(url)), lines(b, url, /group|shares|one more/).join(' | '))
  },
  async texoom (s) {
    const { b, url } = await start(s, 'gpu', ['gl', 'texoom', 'frames=20'])
    await b.said(url, /end frame/, 120_000)
    const said = lines(b, url, /texoom|delete|bound|end frame|swap/)
    check('l-gl-out-of-memory', said.filter((l) => /textures 3[0-2] of 64MiB error 0x505/.test(l)).length === 2 && !/swap 0/.test(b.text(url)), said.join(' | '))
  },
  async vkoom (s) {
    const { b, url } = await start(s, 'gpu', ['vk', 'vkoom', 'frames=20'])
    await b.said(url, /end frame|ended/, 120_000)
    const said = lines(b, url, /oom|end|vk/)
    // Memory nothing is bound to takes none of the card, so that 16 GiB of it succeeds, as on lavapipe: a card that is
    // really full is not reached here.
    check('l-vk-allocate-and-free-twice', said.filter((l) => /vk oom round \d memories 64 of 256MiB result 0/.test(l)).length === 2 && /end frame 20/.test(b.text(url)), said.join(' | '))
  },
  async fork (s) {
    const { b, url } = await start(s, 'gpu', ['gl', 'vk', 'fork', 'frames=100'])
    await b.said(url, /child ended/, 90_000)
    check('l-fork-child-draws', /in the child[\s\S]*gl init ok[\s\S]*vk init ok[\s\S]*end frame 100[\s\S]*child ended status 0/.test(b.text(url)), lines(b, url, /./).join(' | ').slice(-600))
  },
  async twovk (s) {
    const { b, url } = await start(s, 'many', ['2', 'vk', 'who', 'every=40'], { files: files() })
    const two = await b.wait(() => new Set(lines(b, url, /p\d+ alive \d+ gl 0 vk 1/).map((l) => l.split(' ')[0])).size === 2, 60_000)
    check('l-two-vulkan-programs', two, lines(b, url, /./).join(' | ').slice(-600))
  },
  async seventeen (s) {
    const { b, url } = await start(s, 'many', ['17', 'gl', 'who', 'every=100', 'wait=500'], { files: files(), name: 'seventeen' })
    await b.said(url, /all spawned/, 120_000)
    await b.delay(8000)
    const who = (re) => new Set(lines(b, url, re).map((l) => l.split(' ')[0])).size
    const drew = who(/p\d+ alive \d+ gl 1/)
    const said = lines(b, url, /fail|at once|WebGL|lost|swap|ended|which is all/)
    note(`drew ${drew}: ${said.join(' | ').slice(0, 900)}`)
    check('l-sixteen-gl-programs', drew >= 16, `${drew} drew`)
    check('l-seventeenth-told', drew === 16 && who(/gl init fail/) === 1 && /at once|all they get/.test(b.text(url)), `${drew} drew; ${said.join(' | ').slice(0, 500)}`)
  },
  // One after the other, each ended before the next but one starts: an ended process gives its place back.
  async sequence (s) {
    const { b, url } = await start(s, 'many', ['20', 'gl', 'who', 'frames=10'], { files: files(), name: 'sequence' })
    await b.said(url, /all spawned/, 150_000)
    await b.delay(5000)
    const count = (re) => new Set(lines(b, url, re).map((l) => l.split(' ')[0])).size
    check('l-ended-give-back', count(/p\d+ end frame 10/) === 20 && count(/init fail/) === 0, `${count(/end frame 10/)} of 20 drew; ${lines(b, url, /fail|at once|WebGL/).slice(0, 4).join(' | ')}`)
  },
  async tabs (s) {
    const b = await s.browser()
    b.allowAll()
    const urls = []
    for (let i = 1; i <= 20; i++) {
      const api = i % 2 ? 'gl' : 'vk'
      const site = await s.site('gpu', [api, 'every=100', 'wait=500'], { name: `tab${i}` })
      urls.push({ url: site.url, api })
      await b.open(site.url, i > 1)
      await b.said(site.url, /init ok|init fail|vk fail|could not/, 30_000)
    }
    const all = () => urls.map((u, i) => ({ n: i + 1, api: u.api, text: b.text(u.url) }))
    const bad = all().filter((u) => !new RegExp(`${u.api} init ok`).test(u.text))
    check('l-twenty-tabs-start', bad.length === 0, bad.map((u) => `tab ${u.n} ${u.api}: ${u.text.slice(-250)}`).join(' ;; '))
    await b.delay(20_000)
    const lost = all().filter((u) => /lost|stopped/.test(u.text))
    check('l-twenty-tabs-none-lost', lost.length === 0, `${lost.length} lost: ${lost.map((u) => `tab ${u.n}: ${u.text.slice(-300)}`).join(' ;; ')}`)
  }
})
