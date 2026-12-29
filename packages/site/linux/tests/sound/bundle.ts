/// <reference types="node" />
// The test page: built, and served with the headers that make shared memory possible.
import { createServer } from 'node:http'
import { writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild-wasm'

const here = import.meta.dirname

export async function bundle (dir: string): Promise<void> {
  await build({
    entryPoints: { page: join(here, 'tab-page.ts'), video: join(here, 'video-page.ts'), worklet: join(here, '../../src/sound/web/worklet.ts'), worker: join(here, '../../src/sound/worker.ts') },
    bundle: true, format: 'esm', outdir: dir, logLevel: 'error',
  })
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>sound</title><body style="height:100vh"><script type="module" src="page.js"></script>')
  writeFileSync(join(dir, 'video.html'), '<!doctype html><title>video</title><script type="module" src="video.js"></script>')
}

/** Serves the files `dir` holds now, and nothing below it. */
export async function serve (dir: string): Promise<{ url: string, close: () => void }> {
  const files = new Map(readdirSync(dir, { withFileTypes: true }).filter(each => each.isFile()).map(({ name }) => [name === 'index.html' ? '/' : `/${name}`, join(dir, name)]))
  const web = createServer((request, response) => {
    const file = files.get(request.url!)
    if (file === undefined) { response.writeHead(404).end(); return }
    response.writeHead(200, {
      'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp',
    }).end(readFileSync(file))
  })
  await new Promise<void>(r => web.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(web.address() as { port: number }).port}/`, close: () => { web.close() } }
}
