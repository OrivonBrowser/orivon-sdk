// The memory of the process that runs a tab, in megabytes, as its system counts what of it is in the computer's memory:
// pages it shares with other processes are in it.
import { execFileSync } from 'node:child_process'

/** From Orivon's main process, which a built checkout lets a run ask. */
export async function tabMemory (on, origin) {
  const kb = await on.app.evaluate(({ app, webContents }, part) => {
    const pid = webContents.getAllWebContents().find((one) => one.getURL().startsWith(part))?.getOSProcessId()
    return app.getAppMetrics().find((one) => one.pid === pid)?.memory.workingSetSize
  }, origin)
  return kb === undefined ? null : Math.round(kb / 1024)
}

const resident = (pids) => process.platform === 'win32'
  ? execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${pids.join(',')} | ForEach-Object { [math]::Round($_.WorkingSet64 / 1KB) }`], { encoding: 'utf8' })
  : execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')], { encoding: 'utf8' })

/** From a release, which says no more than which processes are pages: the tab's is the largest. `browser` is Playwright's. */
export async function largestPage (browser) {
  const session = await browser.newBrowserCDPSession()
  const { processInfo } = await session.send('SystemInfo.getProcessInfo')
  await session.detach()
  const pids = processInfo.filter((one) => one.type === 'renderer').map((one) => one.id)
  return pids.length === 0 ? null : Math.round(Math.max(...resident(pids).trim().split(/\s+/).map(Number)) / 1024)
}
