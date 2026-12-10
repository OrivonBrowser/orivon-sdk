import { useEffect, useState } from 'react'
import http from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'

export default function App() {
  const [url, setUrl] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    const server = http.createServer(async (_request, response) => {
      const saved = await readFile('note.txt', 'utf8').catch(() => 'Empty')
      response.end(saved)
    })
    server.listen(8080, '127.0.0.1', () => setUrl('http://127.0.0.1:8080'))

    return () => {
      server.close()
    }
  }, [])

  return (
    <>
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <button onClick={() => writeFile('note.txt', note)}>Save</button>
      {url && (
        <p>
          Open <a href={url} target="_blank">{url}</a> to read your note.
        </p>
      )}
    </>
  )
}
