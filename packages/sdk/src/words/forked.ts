// What `build` and `start` say of the scripts a page's code starts with `child_process.fork`, which they bundle for Orivon: how
// many `build` bundled, and the scripts it leaves as the build wrote them.
import { counted, shown } from './shared.ts'

/** The line `build` prints once the scripts that pages fork are bundled. */
export const forkedBundled = (count: number): string => `Bundled ${counted(count, 'script')} a page forks, at the address its fork writes`

/** A script a fork names beside the code, whose file the output does not hold as it is, so `build` cannot tell which file of it is the script. */
export const forkedNotShipped = (file: string): string =>
  `${shown(file)} is not in the build's output as the file it is, so it is left as the build wrote it, not bundled: write its path in the fork (fork('/child.js') with the file in the public folder) to have it bundled`
