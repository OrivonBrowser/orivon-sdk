import { readFileSync } from 'node:fs'
import { notesFile } from '../notes-file'

export async function getServerData() {
  return { props: { text: readFileSync(notesFile, 'utf8') } }
}

export default function Notes() {
  return <p>The notes</p>
}
