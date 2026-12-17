import { sveltekit } from '@sveltejs/kit/vite'
import { orivon } from 'orivon-sdk/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [orivon(), sveltekit()]
})
