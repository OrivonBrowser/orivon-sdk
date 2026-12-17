import { reactRouter } from '@react-router/dev/vite'
import { orivon } from 'orivon-sdk/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [orivon(), reactRouter()]
})
