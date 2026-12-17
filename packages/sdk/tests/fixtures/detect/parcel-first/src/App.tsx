import { useEffect, useState } from 'react'
import http from 'node:http'

export default function App() {
  const [url, setUrl] = useState('')

  useEffect(() => {
    const server = http.createServer((request, response) => {
      response.end(`Hello from my Web3site. You asked for ${request.url}`)
    })
    server.listen(8080, '127.0.0.1', () => setUrl('http://127.0.0.1:8080'))

    return () => {
      server.close()
    }
  }, [])

  if (!url) return <p>Starting the server…</p>

  return (
    <p>
      Your server is running.
      Open <a href={url} target="_blank">{url}</a> to see it.
    </p>
  )
}
