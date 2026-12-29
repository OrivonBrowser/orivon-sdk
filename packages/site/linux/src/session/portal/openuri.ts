// org.freedesktop.portal.OpenURI: web and mail addresses, in the browser. A program's files stay the program's.

import type { Call, Iface } from '../bus/object.js'
import type { SessionHost } from '../host.js'
import type { Value } from '../wire/values.js'
import { OTHER, SUCCESS, CANCELLED, type Options, type Requests } from './request.js'
import { openable, OPENED } from './uri.js'

export function openUri (requests: Requests, host: SessionHost, report: (line: string) => void, programOf: (unique: string) => number): Iface {
  const refused = (what: string, call: Call, options: Options): Value[] => {
    report(`portal: ${what} is not opened: a program's files are not handed to other applications`)
    return [requests.begin(call, options, () => ({ response: OTHER }))]
  }
  return {
    name: 'org.freedesktop.portal.OpenURI',
    properties: { version: { signature: 'u', get: () => 3 } },
    methods: {
      OpenURI: {
        in: 'ssa{sv}', out: 'o', run: (call) => {
          const [, uri, options] = call.args as [string, string, Options]
          return [requests.begin(call, options, async (signal) => {
            if (!openable(uri)) {
              report(`portal: the address ${uri.slice(0, 200)} is not opened: only ${OPENED.join(' ')} are`)
              return { response: OTHER }
            }
            return { response: await host.openUri(uri, signal, programOf(call.sender)) ? SUCCESS : CANCELLED }
          })]
        }
      },
      OpenFile: { in: 'sha{sv}', out: 'o', run: (call) => refused('a file', call, call.args[2] as Options) },
      OpenDirectory: { in: 'sha{sv}', out: 'o', run: (call) => refused('a folder', call, call.args[2] as Options) },
      SchemeSupported: { in: 'sa{sv}', out: 'b', run: ({ args }) => [OPENED.includes(`${args[0] as string}:`)] }
    }
  }
}
