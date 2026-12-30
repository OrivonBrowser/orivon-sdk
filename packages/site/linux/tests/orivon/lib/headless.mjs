// A run from a desktop starts itself again on a display of its own, by the browser checkout's run-headless, with a
// screen large enough for any --size.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function headless (self) {
  if (process.platform !== 'linux' || process.env.ORIVON_RUN_HEADLESS !== undefined || process.env.ORIVON === undefined) return
  const { headlessLaunch } = await import(pathToFileURL(join(resolve(process.env.ORIVON), 'scripts/run/run-headless.mjs')).href)
  const launch = headlessLaunch({ platform: process.platform, env: process.env, has: () => true, command: process.execPath, args: [fileURLToPath(self), ...process.argv.slice(2)] })
  if ('refused' in launch) throw new Error(launch.refused)
  const args = launch.file === 'xvfb-run' ? ['-a', '-s', '-screen 0 3840x2400x24', ...launch.args.slice(1)] : launch.args
  const ran = spawnSync(launch.file, args, { env: launch.env, stdio: 'inherit' })
  process.exit(ran.status ?? 1)
}
