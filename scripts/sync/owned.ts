// Which repository paths the sync writes. The guards that leave a copy to the side that writes it ask this, never
// SOURCE.json: a record anyone can edit must not decide which files escape the limits.
import { GENERATED_FILES } from './generate.ts'
import { manifestYields } from './manifest.ts'

/** Whether `path` is a copy the manifest yields for some commit, or a file a generator writes. */
export function isSyncOwned (path: string): boolean {
  return manifestYields(path) || (GENERATED_FILES as readonly string[]).includes(path)
}
