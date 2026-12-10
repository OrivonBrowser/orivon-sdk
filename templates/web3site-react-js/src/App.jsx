import { useEffect, useState } from 'react'

export default function App() {
  const [now, setNow] = useState(() => new Date())

  // What an effect opens, its cleanup closes: Strict Mode runs each effect twice while you develop
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <main>
      <h1>Web3site</h1>
      <p>This page is the App component in src/. Replace it with yours.</p>
      <p>{now.toLocaleTimeString()}</p>
    </main>
  )
}
