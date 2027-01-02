// The steps of a run in the tab: real events of the browser, and pictures of the whole viewport.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { decodePng } from './png.mjs'

const BUTTONS = { 1: 'left', 2: 'middle', 3: 'right' }

/** Whether the page still says it is loading the program: no window of it is there. */
const loads = (page) => page.evaluate(() => globalThis.document?.querySelector('[role=progressbar][aria-label^="Loading "]') != null).catch(() => false)

/** Waits until two pictures `quiet` ms apart are the same, of the program and not of the page's own words before it. */
async function still (page, { quiet = 500, limit = 15000 }) {
  const from = Date.now()
  let last = await page.screenshot()
  let since = Date.now()
  while (Date.now() - from < limit) {
    await page.waitForTimeout(100)
    const next = await page.screenshot()
    if (!next.equals(last)) { last = next; since = Date.now() } else if (Date.now() - since >= quiet && !await loads(page)) return
  }
  throw new Error(`the picture did not stay still within ${limit} ms`)
}

/** Whether the box `{ x, y, width, height }` of a picture `scale` times the tab's own size holds more than one colour. */
export function inked ({ data, width: across, height: down }, { x, y, width, height }, scale = 1) {
  let first
  for (let row = Math.round(y * scale); row < Math.min(down, Math.round((y + height) * scale)); row++) {
    for (let column = Math.round(x * scale); column < Math.min(across, Math.round((x + width) * scale)); column++) {
      const at = (row * across + column) * 4
      const colour = data[at] << 16 | data[at + 1] << 8 | data[at + 2]
      if (colour !== (first ??= colour)) return true
    }
  }
  return false
}

/** Waits until something is drawn in the step's box and keeps how long that took, in milliseconds; never within the limit is a failure. */
async function untilDrawn (page, run, step, result) {
  const { name, limit = 20_000 } = step
  const from = Date.now()
  for (;;) {
    const shot = await page.screenshot()
    const picture = decodePng(shot)
    const wide = await page.evaluate(() => globalThis.innerWidth)
    if (inked(picture, step, picture.width / wide)) { (result.took ??= {})[name] = Date.now() - from; return }
    if (Date.now() - from >= limit) {
      writeFileSync(join(run.out, `${name}-never.png`), shot)
      throw new Error(`"${name}" was not drawn within ${limit} ms`)
    }
    await page.waitForTimeout(100)
  }
}

/** Runs in the page: standard gamepads in the browser's slots, one a player, whose motors are said on the console. */
function pad ({ action, player = 0, index = 0, value = 0 }) {
  const slots = globalThis.padSlots ??= [null, null, null, null]
  const state = slots[player] ??= {
    index: player, id: 'Test pad (STANDARD GAMEPAD Vendor: 045e Product: 02e0)', mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0],
    vibrationActuator: {
      playEffect: async (kind, params) => { console.log(`${kind} ${params.duration} ${params.strongMagnitude.toFixed(2)} ${params.weakMagnitude.toFixed(2)}`) },
      reset: async () => { console.log('rumble reset') }
    }
  }
  const there = globalThis.padThere ??= new Set()
  const tell = (type) => { const event = new Event(type); Object.defineProperty(event, 'gamepad', { value: state }); window.dispatchEvent(event) }
  navigator.getGamepads = () => slots.map((each) => each !== null && there.has(each.index) ? each : null)
  if (action === 'connect') { there.add(player); tell('gamepadconnected') }
  else if (action === 'disconnect') { there.delete(player); tell('gamepaddisconnected') }
  else if (action === 'axis') state.axes[index] = value
  else state.buttons[index] = { pressed: action === 'press', value: action === 'press' ? 1 : 0 }
}

// What a US keyboard gives only with Shift held. Playwright's own typing holds nothing, and a program then reads the key's
// unshifted character, which no person's typing gives it.
const SHIFTED = /[A-Z~!@#$%^&*()_+{}|:"<>?]/
async function type (page, text) {
  for (const each of text) {
    if (!SHIFTED.test(each)) { await page.keyboard.type(each, { delay: 10 }); continue }
    await page.keyboard.down('Shift'); await page.keyboard.press(each, { delay: 10 }); await page.keyboard.up('Shift')
  }
}

export async function takeSteps ({ page, run, steps, result }) {
  for (const step of steps) {
    switch (step.type) {
      case 'move': await page.mouse.move(step.x, step.y); break
      case 'click': await page.mouse.click(step.x, step.y, { button: BUTTONS[step.button ?? 1] }); break
      case 'down': await page.mouse.down({ button: BUTTONS[step.button ?? 1] }); break
      case 'up': await page.mouse.up({ button: BUTTONS[step.button ?? 1] }); break
      // One notch of a wheel is 120 in a browser.
      case 'wheel': await page.mouse.move(step.x, step.y); await page.mouse.wheel((step.dx ?? 0) * 120, step.dy * 120); break
      case 'key': await page.keyboard.press(step.key); break
      // A modifier held over a press of the pointer.
      case 'keydown': await page.keyboard.down(step.key); break
      case 'keyup': await page.keyboard.up(step.key); break
      case 'type': await type(page, step.text); break
      case 'press': {
        const cdp = await page.context().newCDPSession(page)
        const key = { code: step.code, key: step.key, modifiers: step.shift === true ? 8 : 0 }
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: step.key, unmodifiedText: step.key })
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
        await cdp.detach()
        break
      }
      case 'resize': await page.setViewportSize({ width: step.width, height: step.height }); break
      case 'scheme': await page.emulateMedia({ colorScheme: step.value }); break
      case 'restart': await page.evaluate(() => globalThis.harness.stop()); await run.again(); break
      case 'still': await still(page, step); break
      case 'drawn': await untilDrawn(page, run, step, result); break
      case 'sleep': await page.waitForTimeout(step.ms); break
      // What the pointer looks like over the display: a picture of the page does not show it.
      case 'cursor': (result.cursors ??= []).push(await page.evaluate(() => document.querySelector('canvas').style.cursor)); break
      case 'shot': {
        const file = join(run.out, `${step.name}.png`)
        writeFileSync(file, await page.screenshot())
        result.shots.push(step.name)
        // The picture of an ended program shows the page's line about its end, not a window.
        if (await page.evaluate(() => globalThis.harness.said.exit !== null)) result.after.push(step.name)
        break
      }
      case 'expect': await page.waitForFunction((text) => globalThis.harness.said.output.includes(text), step.text, { timeout: step.limit ?? 15000 }).catch(() => { throw new Error(`the program did not say ${JSON.stringify(step.text)}`) }); break
      case 'pad': await page.evaluate(pad, step); break
      case 'drop': {
        const cdp = await page.context().newCDPSession(page)
        const items = Object.entries(step.data ?? {}).map(([mimeType, data]) => ({ mimeType, data }))
        const data = { items, files: (step.files ?? []).map((file) => resolve(file)), dragOperationsMask: 1 }
        for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: step.x, y: step.y, data })
        await cdp.detach()
        break
      }
      // The browser's bubble holds the keyboard, on Cancel.
      case 'allow': execFileSync('xdotool', ['key', 'Tab', 'Return']); break
      case 'ended': await page.waitForFunction(() => globalThis.harness.said.exit !== null, undefined, { timeout: step.limit ?? 15000 }).catch(() => { throw new Error('the program did not end') }); break
      case 'copy': result.copied.push(await page.evaluate(() => navigator.clipboard.readText())); break
      case 'paste': await page.evaluate((text) => navigator.clipboard.writeText(text), step.text); await page.keyboard.press('Control+v'); break
    }
  }
}
