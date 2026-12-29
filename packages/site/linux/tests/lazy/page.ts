// The page of the run: the program host alone, with the site's files kept in memory, running the fixture of
// orivon-shim's later-files over files that carry their size.
import '../run/page/globals.js'
import { spawn } from 'node:child_process'
import { memoryFs } from '#memory-fs'

const said = { output: '', exit: null as number | null, error: '' }

async function start (): Promise<void> {
  Object.assign(globalThis, { orivon: { fs: memoryFs } })
  const { sha256, files } = await (await fetch('/app.json')).json() as { sha256: string, files: unknown[] }
  const child = spawn('/later.wasm', ['/orivon/app/later'], { argv0: 'later', env: {}, inPage: { sha256, files } } as never)
  const decoder = new TextDecoder()
  const keep = (data: unknown): void => { said.output += decoder.decode((data as Uint8Array).slice()) }
  child.stdout?.on('data', keep)
  child.stderr?.on('data', keep)
  child.on('error', (error) => { said.error = String(error) })
  child.on('exit', (code) => { said.exit = code })
}

Object.assign(globalThis, { harness: { start, said } })
