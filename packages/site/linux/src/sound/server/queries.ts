// The greeting and everything a client only asks.
import { CMD, ERR, EVENT, NONE, Refused } from './protocol.ts'
import { merged } from './tagstruct.ts'
import { SINK, SOURCE, writeServerInfo, writeDevice, writeClient, writeSinkInput, writeSourceOutput } from './info.ts'
import type { Handler } from './connection.ts'

const auth: Handler = (connection, args, reply) => {
  const version = args.u32()
  args.arbitrary()                                  // the cookie: the socket is the page's own, nobody else reaches it
  reply.u32(connection.authorise(version & 0xffff))
}

const clientName: Handler = (connection, args, reply) => {
  connection.client.props = merged(new Map(), args.proplist())
  connection.server.subscribed(EVENT.client, EVENT.isNew, connection.client.index)
  reply.u32(connection.client.index)
}

const lookup: Handler = (_connection, args, reply, _tag, command) => {
  const name = args.string()
  const mine = command === CMD.lookupSink ? [SINK, '@DEFAULT_SINK@'] : [SOURCE, '@DEFAULT_SOURCE@']
  if (name === null || !mine.includes(name)) throw new Refused(ERR.noEntity)
  reply.u32(0)
}

const serverInfo: Handler = (connection, _args, reply) => { writeServerInfo(reply, connection.server) }

/** One sink or source, by index or by name; or all of them, which is one. */
const deviceInfo: Handler = (connection, args, reply, _tag, command) => {
  const sink = command === CMD.sinkInfo || command === CMD.sinkInfoList
  if (command === CMD.sinkInfo || command === CMD.sourceInfo) {
    const index = args.u32(), name = args.string()
    const names = sink ? [SINK, '@DEFAULT_SINK@'] : [SOURCE, '@DEFAULT_SOURCE@']
    if (!(index === 0 || (index === NONE && (name === null || names.includes(name))))) throw new Refused(ERR.noEntity)
  }
  writeDevice(reply, connection.server, connection.version, sink ? 'sink' : 'source')
}

const clientInfo: Handler = (connection, args, reply, _tag, command) => {
  const { server, version } = connection
  if (command === CMD.clientInfoList) { for (const c of server.clients) writeClient(reply, c, version); return }
  const index = args.u32()
  const client = server.clients.find(c => c.index === index)
  if (client === undefined) throw new Refused(ERR.noEntity)
  writeClient(reply, client, version)
}

const streamInfo: Handler = (connection, args, reply, _tag, command) => {
  const { server, version } = connection
  if (command === CMD.sinkInputInfoList) { for (const s of server.playbacks) writeSinkInput(reply, server, s, version); return }
  if (command === CMD.sourceOutputInfoList) { for (const s of server.records) writeSourceOutput(reply, server, s, version); return }
  const index = args.u32()
  if (command === CMD.sinkInputInfo) {
    const s = server.playbacks.find(p => p.index === index)
    if (s === undefined) throw new Refused(ERR.noEntity)
    writeSinkInput(reply, server, s, version)
  } else {
    const s = server.records.find(p => p.index === index)
    if (s === undefined) throw new Refused(ERR.noEntity)
    writeSourceOutput(reply, server, s, version)
  }
}

const empty: Handler = () => {}
const absent: Handler = () => { throw new Refused(ERR.noEntity) }

const stat: Handler = (_connection, _args, reply) => { reply.u32(0).u32(0).u32(0).u32(0).u32(0) }

// A daemon refuses the autoload bit and any beyond those it names.
const subscribe: Handler = (connection, args) => {
  const mask = args.u32()
  if ((mask & ~0x2ff) !== 0) throw new Refused(ERR.invalid)
  connection.mask = mask
}

export const QUERIES: Record<number, Handler> = {
  [CMD.auth]: auth,
  [CMD.setClientName]: clientName,
  [CMD.lookupSink]: lookup,
  [CMD.lookupSource]: lookup,
  [CMD.serverInfo]: serverInfo,
  [CMD.sinkInfo]: deviceInfo,
  [CMD.sinkInfoList]: deviceInfo,
  [CMD.sourceInfo]: deviceInfo,
  [CMD.sourceInfoList]: deviceInfo,
  [CMD.clientInfo]: clientInfo,
  [CMD.clientInfoList]: clientInfo,
  [CMD.sinkInputInfo]: streamInfo,
  [CMD.sinkInputInfoList]: streamInfo,
  [CMD.sourceOutputInfo]: streamInfo,
  [CMD.sourceOutputInfoList]: streamInfo,
  [CMD.moduleInfo]: absent,
  [CMD.moduleInfoList]: empty,
  [CMD.sampleInfo]: absent,
  [CMD.sampleInfoList]: empty,
  [CMD.cardInfo]: absent,
  [CMD.cardInfoList]: empty,
  [CMD.stat]: stat,
  [CMD.subscribe]: subscribe,
}
