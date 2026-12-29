// A page that starts a program on a file the person picks, which the packaged page cannot: the program's arguments are
// fixed in orivon.json, and a picked path is new at each pick. picked-page.mjs puts it in a built site.
import './../../src/page/node-globals.js'
import { registerPickedFile } from 'orivon-shim/electron/picked-paths.js'
import { openDisplay } from '../../src/page/display.js'
import type { AppFile } from '../../src/page/app.js'

interface Picked { name: string }

async function main (): Promise<void> {
  const app = await (await fetch('/orivon-linux/app.json')).json() as AppFile
  const display = await openDisplay()
  const start = async (): Promise<void> => {
    const orivon = (globalThis as unknown as { orivon: { fs: { userSelected: (o: { multiple: boolean }) => Promise<(Picked & Parameters<typeof registerPickedFile>[0])[]> } } }).orivon
    const [file] = await orivon.fs.userSelected({ multiple: false })
    if (file === undefined) return
    const path = registerPickedFile(file, file.name)
    const child = display.spawn(app.program, [...app.args, path], { sha256: app.sha256, ...(app.gzip === undefined ? {} : { gzip: app.gzip }), argv0: app.argv0, env: app.env, cwd: app.cwd, files: app.files, ...(app.packs === undefined ? {} : { packs: app.packs }) })
    child.on('exit', (code: number | null) => { console.log(`picked: exit ${String(code)}`) })
    child.stdin?.end()
    console.log('picked: started')
  }
  addEventListener('pointerdown', () => { start().catch((error: unknown) => { console.log(`picked: ${String(error)}`) }) }, { once: true, capture: true })
  console.log('picked: ready')
}

main().catch((error: unknown) => { console.log(`picked: ${String(error)}`) })
