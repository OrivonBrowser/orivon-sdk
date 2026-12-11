'use client'

import { useEffect, useState } from 'react'

export default function Page() {
  const [now, setNow] = useState('')

  // What an effect opens, its cleanup closes: Strict Mode runs each effect twice while you develop
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString())
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <main>
      <h1>Web3site</h1>
      <p>This page is the Page component in app/. Replace it with yours.</p>
      <p>{now}</p>
    </main>
  )
}
