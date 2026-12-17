import { defineConfig } from 'astro/config'
import { orivon } from 'orivon-sdk/vite'

export default defineConfig({
  vite: { plugins: [orivon()] }
})
