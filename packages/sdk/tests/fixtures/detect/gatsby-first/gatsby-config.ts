import { join } from 'node:path'
import type { GatsbyConfig } from 'gatsby'

const config: GatsbyConfig = { siteMetadata: { title: join('notes', 'site') } }

export default config
