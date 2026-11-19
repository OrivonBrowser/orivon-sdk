import { validateModule } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'

/** The module the JSON text holds, or the problems that keep it from being one, each with its path. */
export function readModule (text: string): StandardModule | readonly string[] {
  const result = validateModule(JSON.parse(text))
  return result.ok ? result.module : result.errors
}
