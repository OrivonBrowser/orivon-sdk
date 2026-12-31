// archives.mjs [address]
// Where a run takes the library archives from: the folder or https address given, else what downloads.json says. A
// version that is not released yet has them in its newest pre-release, <tag>-rc.<n>. The address is written into this
// checkout's downloads.json, so the compiler kit is still taken from where that names it.
import { readFileSync, writeFileSync } from 'node:fs'

const FILE = new URL('../../downloads.json', import.meta.url)
const list = JSON.parse(readFileSync(FILE, 'utf8'))
const first = Object.keys(list.files).find((name) => name.startsWith('orivon-linux-') && list.files[name].from === undefined)

const holds = async (address) => {
  const answer = await fetch(address + first, { headers: { range: 'bytes=0-0' } })
  await answer.body?.cancel()
  return answer.ok
}

async function found () {
  // A release in which no library changed has none of its own: each file says where it is.
  if (first === undefined) return list.from
  if (await holds(list.from)) return list.from
  for (let n = 9; n > 0; n--) {
    const address = `${list.from.replace(/\/$/, '')}-rc.${n}/`
    if (await holds(address)) return address
  }
  throw new Error(`${first} is neither at ${list.from} nor in a pre-release of it`)
}

list.from = process.argv[2] || await found()
// A folder or address given by hand holds them all.
if (process.argv[2]) for (const entry of Object.values(list.files)) delete entry.from
writeFileSync(FILE, `${JSON.stringify(list, null, 2)}\n`)
process.stdout.write(first === undefined && !process.argv[2] ? 'every library archive is one of an earlier release\n' : `the library archives come from ${list.from}\n`)
