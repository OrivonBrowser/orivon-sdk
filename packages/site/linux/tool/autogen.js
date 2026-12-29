// @ts-check
// Writes the configure script of a project that ships none, leaving the source folder unconfigured: the build is made in a
// folder of its own, and configure refuses a source folder that is already configured for this computer.
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { run } from './run.js'

/** @param {string} dir @param {{ env: NodeJS.ProcessEnv, say: (line: string) => void }} options */
export async function autogen (dir, { env, say }) {
  const status = join(dir, 'config.status')
  const configured = existsSync(status)
  // NOCONFIGURE is what such a script reads so as not to configure for this computer.
  const [command, args] = existsSync(join(dir, 'autogen.sh')) ? ['sh', ['autogen.sh']] : ['autoreconf', ['-fi']]
  try {
    await run(/** @type {string} */ (command), /** @type {string[]} */ (args), { cwd: dir, env: { ...env, NOCONFIGURE: '1' }, say })
  } catch (error) {
    // A script that ran configure here anyway may fail for want of a library this computer does not need.
    if (!existsSync(join(dir, 'configure')) || configured) throw error
    say('autogen.sh failed after writing configure: going on with it')
  }
  if (configured || !existsSync(status)) return
  if (existsSync(join(dir, 'Makefile'))) await run('make', ['distclean'], { cwd: dir, env, say })
  rmSync(status, { force: true })
}
