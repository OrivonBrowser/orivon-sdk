// What a framework's dev server is told beyond the environment `start` runs in. Astro 7 starts `astro dev` in the background and
// ends with exit code 0 when its environment holds an AI agent's variables (`CLAUDECODE` among them), unless `ASTRO_DEV_BACKGROUND`
// is set: it reads that variable first, any value but an empty one means the person chose, and `0` is the value its own code reads as
// a foreground server. `start` closes its proxy when the dev server ends, so it sets `0` for an Astro project, and leaves any value
// the caller wrote. No other framework is told anything, and `build` is not: `astro build` has no such switch.
import { frameworkOf } from '../project.ts'
import type { Project } from '../project.ts'

/** The variable Astro reads before it looks for an agent's environment. */
export const ASTRO_DEV_BACKGROUND = 'ASTRO_DEV_BACKGROUND'
const FOREGROUND = '0'

/** `env`, with what the dev server of `project`'s framework is told added; `env` itself is never written. */
export function devEnvOf (project: Project, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (frameworkOf(project) !== 'astro' || env[ASTRO_DEV_BACKGROUND] !== undefined) return env
  return { ...env, [ASTRO_DEV_BACKGROUND]: FOREGROUND }
}
