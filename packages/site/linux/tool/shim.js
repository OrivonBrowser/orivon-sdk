// @ts-check
// Where orivon-shim is: the folder ORIVON_SHIM_ROOT names, else the installed package.
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'

export function shimAt (env = process.env) {
  const named = env.ORIVON_SHIM_ROOT ?? env.ORIVON_SHIM
  return named ? resolve(named) : dirname(createRequire(import.meta.url).resolve('orivon-shim/package.json'))
}
