import { readFileSync } from 'node:fs'

export const notes = (): string => readFileSync('notes.txt', 'utf8')
