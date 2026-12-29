// node serve.ts <socket> [tcp port]: the sound server alone, for trying a client by hand.
import { stand } from './stand.ts'

const [socket, tcp] = process.argv.slice(2)
if (socket === undefined) throw new Error('serve.ts <socket> [tcp port]')
const s = await stand({ socket, ...(tcp === undefined ? {} : { tcp: Number(tcp) }) })
const warn = s.warnings.push.bind(s.warnings)
s.warnings.push = (...t: string[]) => { console.error(...t); return warn(...t) }
console.log('listening')
