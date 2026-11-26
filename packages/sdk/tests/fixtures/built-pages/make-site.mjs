// The build of this project: the pages under pages/ copied to dist/. One stands at the root, one in a folder two deep, one under a <base href="/">.
import { cpSync } from 'node:fs'

cpSync('pages', 'dist', { recursive: true })
