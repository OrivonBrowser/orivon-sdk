import { openDisplay } from 'orivon-sdk/linux'
const say = (id, ok, more = '') => console.log(`${ok ? 'ok' : 'not ok'} ${id} ${more}`)
const at = document.getElementById('a')
const run = async (options) => {
  const display = await openDisplay({ parent: at, ...options })
  const lines = []
  const child = await display.start()
  await new Promise((resolve) => { child.stdout?.on('data', (d) => lines.push(String(d))); child.on('exit', resolve); setTimeout(resolve, 20000) })
  display.close()
  return lines.join('')
}
const on = await run({})
say('O-bus-on', /bus=yes/.test(on), JSON.stringify(on))
say('O-sound-on', /sound=yes/.test(on), JSON.stringify(on))
const off = await run({ bus: false, sound: false })
say('O-bus-off', /bus=no/.test(off), JSON.stringify(off))
say('O-sound-off', /sound=no/.test(off), JSON.stringify(off))
console.log('PAGE-DONE')
