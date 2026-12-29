// lock.mjs <seatlog.wasm> <out>: pointer lock and confinement as a game uses them: locked on a click, relative motion
// summed, Escape, a resize, another tab, the constraint destroyed, one-shot and persistent, a confinement to a region.
import { session, sleep, xdo } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen)}`)
const only = (lines, re) => lines.filter((l) => re.test(l))
const sum = (lines) => lines.filter((l) => l.startsWith('relative ')).reduce(([x, y], l) => [x + Number(l.split(' ')[1]), y + Number(l.split(' ')[2])], [0, 0])
const locked = (t) => t.page.evaluate(() => document.pointerLockElement !== null)

async function run (name, args, scenario) {
  await session({ program, out: `${out}/${name}`, args }, async (t) => {
    const at = await t.screenAt()
    const move = (x, y) => xdo('mousemove', String(at.x + x), String(at.y + y))
    const nudge = (x, y) => xdo('mousemove_relative', '--', String(x), String(y))
    const step = async (work, ms = 500) => { t.lines(); await work(); await sleep(ms); return t.lines() }
    move(400, 300)
    await sleep(300)
    await scenario({ t, move, nudge, step })
    await t.shot('end')
  })
}

await run('lock', ['--lock', '--relative'], async ({ t, move, nudge, step }) => {
  let l = await step(() => xdo('click', '1'), 900)
  check('lock.asked-locked', l.includes('asked lock') && l.includes('locked'), l)
  check('lock.browser-has-it', await locked(t), l)
  l = await step(async () => { for (let i = 0; i < 10; i++) { nudge(10, 5); await sleep(40) } })
  check('lock.relative-sum', Math.abs(sum(l)[0] - 100) <= 2 && Math.abs(sum(l)[1] - 50) <= 2, [sum(l), l.slice(0, 6)])
  check('lock.no-motion', only(l, /p\.motion/).length === 0, l)
  l = await step(async () => { for (let i = 0; i < 60; i++) { nudge(20, 0); await sleep(10) } })
  check('lock.relative-past-the-edge', Math.abs(sum(l)[0] - 1200) <= 25, sum(l))
  check('lock.kept-past-the-edge', only(l, /^(unlocked|p\.leave)/).length === 0 && await locked(t), only(l, /^(unlocked|locked|p\.leave)/).slice(0, 4))
  // A program that gathers a frame's events (SDL 3) acts on relative motion only at its wl_pointer.frame.
  check('lock.relative-framed', only(l, /^relative /).length > 0 && l.every((line, i) => !line.startsWith('relative ') || l[i + 1] === 'p.frame' || i === l.length - 1), l.slice(0, 6))
  l = await step(() => t.on.app.evaluate(({ BaseWindow }) => { const w = BaseWindow.getAllWindows()[0]; const [a, b] = w.getContentSize(); w.setContentSize(a - 100, b - 50) }), 900)
  check('lock.kept-over-resize', await locked(t) && !l.includes('unlocked'), l)
  l = await step(() => xdo('key', 'Escape'), 900)
  const still = await locked(t)
  // The browser takes Escape for itself and lets the pointer go: the program must hear that.
  check('lock.escape.unlocked', !still && l.includes('unlocked'), { still, l })
  l = await step(async () => { move(300, 200); await sleep(100); move(320, 220) })
  check('lock.escape.pointer-works-after', only(l, /p\.motion|p\.enter/).length > 0, l)
  l = await step(() => xdo('click', '1'), 900)
  check('lock.click-locks-again', await locked(t) && l.includes('locked'), l)
  l = await step(() => xdo('key', 'F1'), 900)
  check('lock.destroy-lets-go', l.includes('destroyed lock') && !(await locked(t)), { l, now: await locked(t) })
  l = await step(async () => { move(100, 100); await sleep(100); move(120, 130) })
  check('lock.destroy-motion-again', only(l, /p\.motion|p\.enter/).length > 0, l)
})

await run('tab', ['--lock', '--relative'], async ({ t, move, step }) => {
  await step(() => xdo('click', '1'), 900)
  let l = await step(async () => { await t.press(t.origin, 'T', ['control']); await sleep(800) })
  check('lock.newtab.unlocked', l.includes('unlocked'), l)
  l = await step(async () => { await t.press('/newtab/', 'W', ['control']); await sleep(900); move(300, 200); await sleep(100); move(320, 220) })
  check('lock.newtab.back.pointer-works', only(l, /p\.motion|p\.enter/).length > 0 || l.includes('locked'), l)
})

await run('oneshot', ['--lock=oneshot'], async ({ t, step }) => {
  let l = await step(() => xdo('click', '1'), 900)
  check('lock.oneshot.locked', l.includes('locked'), l)
  l = await step(() => xdo('key', 'F1'), 900)
  check('lock.oneshot.destroyed', !(await locked(t)), l)
})

await run('confine', ['--confine', '--region', '100,100,200,150'], async ({ move, step }) => {
  move(200, 150)
  let l = await step(() => xdo('click', '1'), 900)
  check('confine.confined', l.includes('asked confine') && l.includes('confined'), l)
  l = await step(async () => { move(700, 500); await sleep(200) })
  check('confine.kept-in-region', only(l, /p\.motion/).at(-1) === 'p.motion 299 249', l)
  check('confine.no-leave', !l.includes('p.leave'), l)
  l = await step(async () => { move(-100, -100) })
  check('confine.kept-outside-window', !l.includes('p.leave'), l)
  l = await step(() => xdo('key', 'F1'))
  l = await step(async () => { move(700, 500) })
  check('confine.destroyed-free', only(l, /p\.motion/).at(-1) === 'p.motion 700 500', l)
})

// A lock with a region starts only where the pointer is inside it.
await run('lock-region', ['--lock', '--region', '100,100,200,150'], async ({ t, move, step }) => {
  move(600, 500)
  let l = await step(() => xdo('click', '1'), 900)
  check('lock.region.waits-outside', l.includes('asked lock') && !l.includes('locked') && !(await locked(t)), l)
  l = await step(() => move(200, 150), 900)
  check('lock.region.starts-inside', l.includes('locked') && await locked(t), l)
})
