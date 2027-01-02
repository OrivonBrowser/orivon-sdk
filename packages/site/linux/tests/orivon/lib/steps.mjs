// The steps of a run in an Orivon tab. What the browser itself does the same as plain Chromium goes to the runner of
// tests/run; the rest reads the tab's console (what the program said) or presses Orivon's own keys.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { drawn } from '../../run/open.mjs'
import { takeSteps } from '../../run/lib/tab-steps.mjs'
import { leaveUnasked, press, sizeView, tabView, workersAt } from './browser.mjs'

const ZOOM = { in: '=', out: '-', reset: '0' }

async function until (kit, holds, limit, why) {
  if (!(await kit.waitFor(holds, limit))) throw new Error(why)
}

/** `tab` holds the page in use: it is read again after whatever replaces it. */
export async function orivonSteps ({ kit, on, tab, origin, run, steps, result, said }) {
  const shown = () => {
    if (tab.page === undefined || tab.page.isClosed()) tab.page = tabView(kit, on, origin)
    if (tab.page === undefined) throw new Error('the tab is gone')
    return tab.page
  }
  /** A grant loads the page anew, and for that moment there is none to take a picture of: it is taken of the next one. */
  const picture = async (tries = 20) => {
    try {
      return await shown().screenshot()
    } catch (error) {
      if (tries === 0 || !/Not attached to an active page/.test(String(error))) throw error
      await new Promise((resolve) => { setTimeout(resolve, 250) })
      return await picture(tries - 1)
    }
  }
  for (const step of steps) {
    switch (step.type) {
      case 'shot': {
        writeFileSync(join(run.out, `${step.name}.png`), await picture())
        result.shots.push(step.name)
        if (said.exit !== null) result.after.push(step.name)
        break
      }
      case 'expect': await until(kit, () => said.output.includes(step.text), step.limit ?? 15000, `the program did not say ${JSON.stringify(step.text)}`); break
      case 'served': {
        const limit = step.limit ?? 60_000
        let seen
        await until(kit, async () => {
          seen = await on.served(origin).catch(() => undefined)
          // It may say its words before it has painted them.
          return seen?.text.includes(step.text) === true && drawn(seen.png)
        }, limit, `no page of a server in the tab said ${JSON.stringify(step.text)} within ${limit / 1000} s`);
        (result.took ??= {})[step.name] = Date.now() - result.typedAt;
        (result.answers ??= {})[step.name] = seen.text.trim().slice(0, 500)
        writeFileSync(join(run.out, `${step.name}.png`), seen.png)
        result.shots.push(step.name)
        break
      }
      case 'ended': await until(kit, () => said.exit !== null, step.limit ?? 15000, 'the program did not end'); break
      // A new visit to the same site: what the program saved is still there.
      case 'restart':
      case 'reload':
        said.clear()
        // The step is the reload itself: the question a running program's page asks has a spec of its own.
        await leaveUnasked(shown())
        await shown().reload()
        break
      case 'hide': await press(on.app, origin, 'T', ['control']); await kit.delay(800); break
      case 'show': await press(on.app, '/newtab/', 'Tab', ['control', 'shift']); await kit.delay(500); break
      case 'zoom': await press(on.app, origin, ZOOM[step.to], ['control']); await kit.delay(800); break
      case 'gpukill': {
        const pid = await on.app.evaluate(({ app }) => app.getAppMetrics().find((one) => one.type === 'GPU')?.pid)
        if (pid === undefined) throw new Error('no graphics process to kill')
        process.kill(pid, 'SIGKILL')
        await kit.delay(1500)
        break
      }
      case 'close': {
        await leaveUnasked(shown())
        const page = shown()
        result.workers.running = await workersAt(on, origin)
        // Ctrl+W on the only tab would close the window.
        await press(on.app, origin, 'T', ['control'])
        await kit.delay(500)
        await on.chrome.locator('.tab').first().locator('.close').click({ force: true })
        await until(kit, () => page.isClosed(), 20000, 'the tab stayed')
        await kit.delay(1000)
        result.workers.afterClose = await workersAt(on, origin)
        break
      }
      case 'resize': await sizeView(kit, on, shown(), step.width, step.height); break
      // The browser's clipboard, read from its main process: a page is asked before it may read.
      case 'copy': result.copied.push(await on.app.evaluate(({ clipboard }) => clipboard.readText())); break
      case 'paste':
        await on.app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, { text, html, png }) => {
          if (png !== undefined) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromPath(png).toPNG()], { type: 'image/png' }) })])
          else if (html !== undefined) await clipboard.write([new ClipboardItem({ 'text/html': html, 'text/plain': text ?? '' })])
          else await clipboard.writeText(text ?? '')
        }, step)
        await shown().keyboard.press('Control+v')
        break
      default: await takeSteps({ page: shown(), run, steps: [step], result })
    }
  }
}


