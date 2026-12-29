import { openDisplay } from 'orivon-sdk/linux'
const say = (id, ok, more = '') => console.log(`${ok ? 'ok' : 'not ok'} ${id} ${more}`)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const a = document.getElementById('a'), b = document.getElementById('b')
try {
  const one = await openDisplay({ parent: a, title: false })
  const two = await openDisplay({ parent: b, title: false, bus: false, sound: false, ownFiles: false })
  say('P-element', one.element.parentElement === a && one.canvas.isConnected)
  const c1 = await one.start()
  const c2 = await two.start()
  const c3 = await one.start() // twice on one display
  await wait(2500)
  say('P-two-displays', c1.exitCode === null && c2.exitCode === null && c3.exitCode === null)
  say('P-title-off', document.title === 'own page', document.title)
  const r = one.canvas.getBoundingClientRect()
  say('P-fills-element', Math.round(r.width) === 360 && Math.round(r.height) === 260, `${r.width}x${r.height}`)
  console.log('SHOT1')
  await wait(2500)
  // a display closed with programs running, then closed again
  let ended = 0
  c2.on('exit', () => { ended++ })
  two.close(); two.close()
  await wait(1500)
  say('P-close-ends-programs', ended === 1 && b.childElementCount === 0, `ended=${ended} children=${b.childElementCount}`)
  // a new display in the same element after a close
  const three = await openDisplay({ parent: b })
  const c4 = await three.start(); await wait(1500)
  say('P-reopen', c4.exitCode === null)
  // program that is not there, and a wrong sum
  const bad = three.spawn('/orivon-linux/none.wasm', [], { sha256: '0'.repeat(64) })
  const why = await new Promise((r) => { bad.on('error', (e) => r(e.message)); bad.on('exit', (code) => r(`exit ${code}`)); setTimeout(() => r('nothing in 8 s'), 8000) })
  say('P-spawn-missing-program', why !== 'nothing in 8 s', why)
  console.log('PAGE-DONE')
} catch (e) { say('P-run', false, String(e && e.stack || e)) }
