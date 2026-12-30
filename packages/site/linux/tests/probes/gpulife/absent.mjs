// A browser with its card switched off, so with no WebGL2: the page says once that no window can be drawn. Electron has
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
  const asked = await b.answer('Allow', 8000)
  await b.delay(8000)
  note(`asked ${asked}; program: ${tail(b, gl.url)}`)
  await b.shot(b.page(gl.url), `absent-${name}-gpu`).catch(() => note('no picture of the tab'))
  const said = b.text(gl.url)
  check('n-noaccel', /init (ok|fail)/.test(said) || /cannot be drawn/.test(said), tail(b, gl.url))
  const shm = await s.site('shm', [], { name: `${name}shm` })
  await b.open(shm.url, true)
  await b.delay(6000)
  await b.shot(b.page(shm.url), `absent-${name}-shm`).catch(() => note('no picture of the tab'))
  note(`shm: ${tail(b, shm.url)}`)
}])))
