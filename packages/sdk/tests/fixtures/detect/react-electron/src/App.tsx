import { useState } from 'react'
import { clipboard, dialog } from 'electron'
import { readFile } from 'node:fs/promises'

export default function App() {
  const [text, setText] = useState('')

  async function open() {
    const picked = await dialog.showOpenDialog({ properties: ['openFile'] })
    if (!picked.canceled) setText(await readFile(picked.filePaths[0], 'utf8'))
  }

  return (
    <>
      <button onClick={open}>Open a file</button>
      <button onClick={() => clipboard.writeText(text)}>Copy</button>
      <pre>{text}</pre>
    </>
  )
}
