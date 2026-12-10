// The Node and Electron support report: the lines `start` and `build` print for what a site uses that Orivon does not run as
// Node or Electron does.
import type { Use } from '../detect/types.ts'
import type { SupportTable } from './support-table.ts'

/** The report's lines for `uses`, read against `table`. */
export function supportReport (uses: readonly Use[], table: SupportTable): string[] {
  throw new Error('supportReport: not built')
}
