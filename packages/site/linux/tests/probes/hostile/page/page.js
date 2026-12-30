// The page of the floods: every program of run.json is spawned on one display, one after the other.
const library = '/orivon-linux/library.js'
const { openDisplay } = await import(/* @vite-ignore */ library)
const app = await (await fetch('/orivon-linux/app.json')).json()
const run = await (await fetch('/orivon-linux/run.json')).json()
const display = await openDisplay()
const options = { env: app.env, cwd: app.cwd, files: app.files, packs: app.packs }
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
/** Started and killed `one.times` times, each at a moment of its first `one.within` ms. */
async function killed (one) {
  let seed = 7, whole = 0
  const below = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
  for (let i = 0; i < one.times; i++) {
    const child = display.spawn(`/orivon-linux/${one.file}`, one.args ?? [], { ...options, sha256: one.sha256, argv0: 'victim' })
    const gone = new Promise((resolve) => { child.on('exit', resolve) })
    child.stdout?.on('data', (chunk) => { if (String(chunk).includes('victim whole')) whole++ })
    await wait(below(one.within))
    child.kill('SIGKILL')
    await gone
    if ((i + 1) % 20 === 0) console.log(`killed ${i + 1} of ${one.times}, ${whole} of them whole`)
  }
  console.log(`killing done: ${one.times} killed, ${whole} whole`)
}
// A display closed before start() has read app.json starts nothing.
if (run.closeEarly === true) {
  const second = await openDisplay()
  const started = second.start()
  second.close()
  await started.then((child) => { console.log(`early: a program was started, process ${child.pid}`) }, (error) => { console.log(`early: refused, ${error.message}`) })
}
for (const one of run.programs) {
  await wait(one.after ?? 0)
  if (one.times !== undefined) { await killed(one); continue }
  const child = display.spawn(`/orivon-linux/${one.file}`, one.args ?? [], { ...options, sha256: one.sha256, argv0: one.file.replace('.wasm', '') })
  console.log(`started ${one.file} ${(one.args ?? []).join(' ')}`)
  if (one.say !== undefined) child.stdout?.on('data', (chunk) => { console.log(`${one.say} ${String(chunk).trim()}`) })
  if (one.kill !== undefined) setTimeout(() => { child.kill('SIGKILL') }, one.kill)
}
