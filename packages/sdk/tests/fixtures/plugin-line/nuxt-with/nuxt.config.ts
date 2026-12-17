import { orivon } from 'orivon-sdk/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  vite: { plugins: [orivon()] }
})
