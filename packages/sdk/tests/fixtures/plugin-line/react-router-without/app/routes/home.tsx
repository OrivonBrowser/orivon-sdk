import os from 'node:os'

export default function Home() {
  return <p>Running on {os.platform()}.</p>
}
