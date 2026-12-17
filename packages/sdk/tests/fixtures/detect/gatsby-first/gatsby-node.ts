import { readdirSync } from 'node:fs'
import type { GatsbyNode } from 'gatsby'

export const createPages: GatsbyNode['createPages'] = async () => {
  readdirSync('content')
}
