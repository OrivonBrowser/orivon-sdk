import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({ define: { VERSION: JSON.stringify(readFileSync('VERSION', 'utf8')) } })
