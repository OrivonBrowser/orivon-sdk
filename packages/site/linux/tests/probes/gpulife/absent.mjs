// A browser with its card switched off, so with no WebGL2: the page itself tells the person that no window can be drawn. Electron has
// no switch that takes only WebGPU or only WebGL2 away; split.mjs removes navigator.gpu from the page instead.
import { check, note, run } from './lib.mjs'

const tail = (b, url) => b.text(url).split('\n').filter((l) => !/^alive/.test(l)).slice(-10).join(' | ')

const CASES = { noaccel: ['--disable-gpu', '--disable-software-rasterizer'] }

await run(import.meta.url, Object.fromEntries(Object.entries(CASES).map(([name, flags]) => [name, async (s) => {
  const b = await s.browser(flags)
  const gl = await s.site('gpu', ['gl', 'vk'], { name })
  await b.open(gl.url)
  await b.delay(2000)
  const has = await b.page(gl.url).evaluate(() => [!!navigator.gpu, !!new OffscreenCanvas(1, 1).getContext('webgl2')]).catch((e) => e.message)
  note(`page has [WebGPU, WebGL2] ${JSON.stringify(has)}`)
  // The question of a first visit and the one for the card are two panels: both are answered.
  const asked = b.allowAll()
  const onPage = async (url) => await b.page(url)?.evaluate(() => document.body.innerText).catch(() => '') ?? ''
  const told = async (url) => await b.wait(async () => /no WebGL2, so no window can be drawn/.test(await onPage(url)), 40_000)
  check('n-noaccel', await told(gl.url), `asked ${asked.length}; the page says: ${(await onPage(gl.url)).trim()}`)
  await b.shot(b.page(gl.url), `absent-${name}-gpu`).catch(() => note('no picture of the tab'))
  note(`program: ${tail(b, gl.url)}`)
  const shm = await s.site('shm', [], { name: `${name}shm` })
  await b.open(shm.url, true)
  check('n-noaccel-shm', await told(shm.url), `the page says: ${(await onPage(shm.url)).trim()}`)
  await b.shot(b.page(shm.url), `absent-${name}-shm`).catch(() => note('no picture of the tab'))
}])))
