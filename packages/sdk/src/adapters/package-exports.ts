// The file a package's `exports` names for one of its paths, by the rule Node and every bundler read that map with: an exact
// path before a pattern, the pattern with the longest text before its star, and of a target's conditions the first one of
// the map's own order that is asked for.
import { isFields } from '../findings.ts'

function targetOf (target: unknown, star: string, conditions: readonly string[]): string | undefined {
  if (typeof target === 'string') return target.replaceAll('*', star)
  if (Array.isArray(target)) {
    for (const one of target) {
      const found = targetOf(one, star, conditions)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!isFields(target)) return undefined
  for (const [condition, inner] of Object.entries(target)) {
    if (condition !== 'default' && !conditions.includes(condition)) continue
    const found = targetOf(inner, star, conditions)
    if (found !== undefined) return found
  }
  return undefined
}

/**
 * The file `subpath` (`.` for the package itself, else `./name`) stands for in `exportsMap`, as the map writes it (`./dist/x.js`),
 * or undefined when the map leaves the path out. `default` is always asked for.
 */
export function exportTarget (exportsMap: unknown, subpath: string, conditions: readonly string[]): string | undefined {
  const paths = isFields(exportsMap) && Object.keys(exportsMap).every((key) => key.startsWith('.')) ? exportsMap : { '.': exportsMap }
  if (Object.hasOwn(paths, subpath)) return targetOf(paths[subpath], '', conditions)
  let best: { key: string, star: string } | undefined
  for (const key of Object.keys(paths)) {
    const at = key.indexOf('*')
    if (at === -1 || at !== key.lastIndexOf('*')) continue
    const before = key.slice(0, at)
    const after = key.slice(at + 1)
    if (subpath.length < key.length || !subpath.startsWith(before) || !subpath.endsWith(after)) continue
    if (best === undefined || before.length > best.key.indexOf('*')) best = { key, star: subpath.slice(before.length, subpath.length - after.length) }
  }
  return best === undefined ? undefined : targetOf(paths[best.key], best.star, conditions)
}
