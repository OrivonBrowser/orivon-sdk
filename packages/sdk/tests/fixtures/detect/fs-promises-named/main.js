import { promises } from 'fs'

export const save = (text) => promises.writeFile('note.txt', text)
