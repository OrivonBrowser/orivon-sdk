// The environment a project's own command runs in, for `build` and for `dev`: what the caller has, with the project's
// `node_modules/.bin` first on the `PATH`, so a command finds the tools the project installed before any other.
import { delimiter, join } from 'node:path'

/** `env` with `<root>/node_modules/.bin` in front of its `PATH` (the variable is found whatever its letter case, as on Windows). */
export function commandEnv (root: string, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
  const path = [join(root, 'node_modules', '.bin'), env[key]].filter((part) => part !== undefined && part !== '').join(delimiter)
  return { ...env, [key]: path }
}
