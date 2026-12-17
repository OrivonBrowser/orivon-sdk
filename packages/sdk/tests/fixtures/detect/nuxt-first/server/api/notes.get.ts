import { readFileSync } from 'node:fs'

export default defineEventHandler(() => readFileSync('notes.txt', 'utf8'))
