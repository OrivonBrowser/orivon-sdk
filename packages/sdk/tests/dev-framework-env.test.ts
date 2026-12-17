// What `start` passes to the dev server's command beyond the environment it was run in. Astro 7 starts `astro dev` in the background
// and ends with 0 when its environment holds an AI agent's variables, unless `ASTRO_DEV_BACKGROUND` is set: `start` would then say
// the dev server exited and close its proxy. `start` sets it to `0`, the value Astro's own code treats as a foreground server, for an
// Astro project; every other project is passed what the caller had, and so is `build`, since `astro build` has no such switch.
import { spawn as nodeSpawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { devEnvOf } from '../src/dev/framework-env.ts'
import { projectOf, writeFolder } from './docs-pages-support.ts'
import { ENV, fakeCommand, siteProject, start, unusedPort } from './dev-site-support.ts'
import type { Spawner } from '../src/dev/server-process.ts'

const AGENT = { ...ENV, CLAUDECODE: '1' }
const projectOfFramework = (framework: string): ReturnType<typeof projectOf> => projectOf(writeFolder({ 'orivon.json': JSON.stringify({ framework, build: { command: 'node build.mjs', output: 'out' } }), 'package.json': '{ "name": "notes" }' }))

describe('the environment a dev server is given', () => {
  it('holds ASTRO_DEV_BACKGROUND=0 for an Astro project, and everything the caller had', () => {
    expect(devEnvOf(projectOfFramework('astro'), AGENT)).toEqual({ ...AGENT, ASTRO_DEV_BACKGROUND: '0' })
  })

  it('leaves a value the caller set, whatever it is, and an environment of any other framework, as it was', () => {
    expect(devEnvOf(projectOfFramework('astro'), { ...AGENT, ASTRO_DEV_BACKGROUND: '1' })).toEqual({ ...AGENT, ASTRO_DEV_BACKGROUND: '1' })
    for (const framework of ['sveltekit', 'nuxt', 'angular', 'next', 'vite']) expect(devEnvOf(projectOfFramework(framework), AGENT), framework).toEqual(AGENT)
  })

  it('is never written into the environment the command runs in', () => {
    const env = { ...AGENT }
    devEnvOf(projectOfFramework('astro'), env)
    expect(env).toEqual(AGENT)
  })
})

/** The environment each command `start` starts is given, kept by a spawner that starts it as it is asked to. */
function recording (): { spawn: Spawner, envs: NodeJS.ProcessEnv[] } {
  const envs: NodeJS.ProcessEnv[] = []
  return { envs, spawn: (command, options) => { envs.push(options.env ?? {}); return nodeSpawn(command, options) } }
}

describe('start in a project of its framework run by its own command, in the environment of an AI agent', () => {
  async function started (framework: string): Promise<NodeJS.ProcessEnv[]> {
    const dev = await unusedPort()
    const root = siteProject({ command: fakeCommand(dev), url: `http://localhost:${String(dev)}` })
    const file = JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ ...file, framework }))
    const spawned = recording()
    const run = await start(root, [], { spawn: spawned.spawn }, { env: AGENT })
    await run.line((line) => line.startsWith('Your dev server answers at'))
    expect(await run.stop()).toBe(0)
    return spawned.envs
  }

  it('starts an Astro project\'s command with ASTRO_DEV_BACKGROUND=0 and the agent\'s own variables', async () => {
    const [env] = await started('astro')
    expect(env?.['ASTRO_DEV_BACKGROUND']).toBe('0')
    expect(env?.['CLAUDECODE']).toBe('1')
  })

  it('starts another framework\'s command with the environment it was run in, no more', async () => {
    const [env] = await started('sveltekit')
    expect(env).not.toHaveProperty('ASTRO_DEV_BACKGROUND')
    expect(env?.['CLAUDECODE']).toBe('1')
  })
})
