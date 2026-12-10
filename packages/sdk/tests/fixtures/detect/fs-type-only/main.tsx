import type { Stats } from 'fs'
import { type Dirent } from 'node:fs'

export const describe = (stats: Stats, entry: Dirent): string => `${entry.name}: ${String(stats.size)} bytes`
