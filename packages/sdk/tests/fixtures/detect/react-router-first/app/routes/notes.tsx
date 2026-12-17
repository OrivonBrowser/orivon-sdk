import { readFileSync } from 'node:fs'
import { notesFile } from '../notes.server'

export async function loader() {
  return readFileSync(notesFile, 'utf8')
}

export default function Notes() {
  return <p>The notes</p>
}
