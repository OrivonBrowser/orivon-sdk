// org.freedesktop.DBus: the bus's own object.

import { Variant, type Value } from '../wire/values.js'
import { isUniqueName, isWellKnownName } from '../wire/signature.js'
import { accessDenied, DBusError, failed, invalidArgs, limitsExceeded, serviceUnknown } from './errors.js'
import { parseRule, type Rule } from './match.js'
import type { Call, Iface } from './object.js'
import type { Connection } from './connection.js'
import type { Names } from './names.js'

export const BUS_NAME = 'org.freedesktop.DBus'
export const BUS_PATH = '/org/freedesktop/DBus'
export const MAX_RULES = 512
export const MAX_NAMES = 64
/** Over all of one program's connections: every signal is held against every rule. */
export const MAX_RULES_OF_PROGRAM = 2048

export interface BusView {
  readonly uid: number
  readonly guid: string
  readonly names: Names
  connection: (unique: string) => Connection | undefined
  /** Every name that has an owner, unique and well-known. */
  allNames: () => string[]
  /** The unique name that has `name`, or nothing. */
  ownerOf: (name: string) => string | undefined
  becomeMonitor: (connection: Connection, rules: Rule[]) => void
}

export function driverInterfaces (bus: BusView): Iface[] {
  const caller = (call: Call): Connection => {
    const found = bus.connection(call.sender)
    if (found === undefined) throw failed('not a connection')
    return found
  }
  const owned = (name: string): string => {
    const owner = bus.ownerOf(name)
    if (owner === undefined) throw new DBusError('NameHasNoOwner', `Could not get owner of name '${name}': no such name`)
    return owner
  }
  const requestable = (name: string): void => {
    if (!isWellKnownName(name) || name === BUS_NAME) throw invalidArgs(`"${name}" is not a name that can be owned`)
  }
  const rule = (text: string): Rule => {
    try { return parseRule(text) } catch (error) { throw new DBusError('MatchRuleInvalid', (error as Error).message) }
  }
  // What changes the bus is taken on its own object only, as the daemon does.
  const canonical = (call: Call): void => {
    if (call.path !== BUS_PATH) throw accessDenied(`${call.message.member ?? ''} is only taken on ${BUS_PATH}`)
  }
  const pidOf = (name: string): number => bus.connection(owned(name))?.pid ?? 1
  const main: Iface = {
    name: BUS_NAME,
    methods: {
      // The bus answers the first Hello itself (bus.ts).
      Hello: { in: '', out: 's', run: () => { throw failed('Hello was already sent') } },
      RequestName: {
        in: 'su', out: 'u', run: (call) => {
          const [name, flags] = call.args as [string, number]
          requestable(name)
          if (bus.names.held(call.sender) >= MAX_NAMES && !bus.names.queue(name).includes(call.sender)) throw limitsExceeded('too many names')
          return [bus.names.request(name, call.sender, flags)]
        }
      },
      ReleaseName: {
        in: 's', out: 'u', run: (call) => {
          const [name] = call.args as [string]
          requestable(name)
          return [bus.names.release(name, call.sender)]
        }
      },
      ListNames: { in: '', out: 'as', run: () => [bus.allNames()] },
      ListActivatableNames: { in: '', out: 'as', run: () => [[BUS_NAME]] },
      NameHasOwner: { in: 's', out: 'b', run: ({ args }) => [bus.ownerOf(args[0] as string) !== undefined] },
      GetNameOwner: { in: 's', out: 's', run: ({ args }) => [owned(args[0] as string)] },
      ListQueuedOwners: {
        in: 's', out: 'as', run: ({ args }) => {
          const name = args[0] as string
          const queue = isUniqueName(name) || name === BUS_NAME ? [owned(name)] : bus.names.queue(name)
          if (queue.length === 0) owned(name)
          return [queue]
        }
      },
      // Nothing is started on demand: a name is owned from the start, or never.
      StartServiceByName: {
        in: 'su', out: 'u', run: ({ args }) => {
          if (bus.ownerOf(args[0] as string) !== undefined) return [2]
          throw serviceUnknown(args[0] as string)
        }
      },
      UpdateActivationEnvironment: { in: 'a{ss}', out: '', run: (call) => { canonical(call); return [] } },
      AddMatch: {
        in: 's', out: '', run: (call) => {
          const from = caller(call)
          let held = 0
          for (const one of from.group) held += one.rules.length
          if (from.rules.length >= MAX_RULES || held >= MAX_RULES_OF_PROGRAM) throw limitsExceeded('too many match rules')
          from.rules.push(rule(call.args[0] as string))
          return []
        }
      },
      RemoveMatch: {
        in: 's', out: '', run: (call) => {
          const rules = caller(call).rules
          const text = call.args[0] as string
          rule(text)
          const at = rules.findIndex((r) => r.text === text)
          if (at < 0) throw new DBusError('MatchRuleNotFound', `The given match rule wasn't found and can't be removed`)
          rules.splice(at, 1)
          return []
        }
      },
      GetId: { in: '', out: 's', run: () => [bus.guid] },
      GetConnectionUnixUser: { in: 's', out: 'u', run: ({ args }) => { owned(args[0] as string); return [bus.uid] } },
      GetConnectionUnixProcessID: { in: 's', out: 'u', run: ({ args }) => [pidOf(args[0] as string)] },
      GetConnectionCredentials: {
        in: 's', out: 'a{sv}', run: ({ args }) => [new Map<Value, Value>([
          ['UnixUserID', new Variant('u', bus.uid)], ['ProcessID', new Variant('u', pidOf(args[0] as string))]
        ])]
      },
      GetAdtAuditSessionData: { in: 's', out: 'ay', run: () => { throw new DBusError('AdtAuditDataUnknown', 'no audit data') } },
      GetConnectionSELinuxSecurityContext: { in: 's', out: 'ay', run: () => { throw new DBusError('SELinuxSecurityContextUnknown', 'no SELinux context') } },
      GetConnectionAppArmorSecurityContext: { in: 's', out: 's', run: () => { throw new DBusError('AppArmorSecurityContextUnknown', 'no AppArmor context') } },
      // There is no configuration file to read again.
      ReloadConfig: { in: '', out: '', run: () => [] }
    },
    properties: {
      // Header fields the bus does not know are not passed on (message.ts).
      Features: { signature: 'as', get: () => ['HeaderFiltering'] },
      Interfaces: { signature: 'as', get: () => [`${BUS_NAME}.Monitoring`] }
    },
    signals: { NameOwnerChanged: 'sss', NameLost: 's', NameAcquired: 's' }
  }
  const monitoring: Iface = {
    name: `${BUS_NAME}.Monitoring`,
    methods: {
      BecomeMonitor: {
        in: 'asu', out: '', run: (call) => {
          canonical(call)
          const [texts, flags] = call.args as [string[], number]
          if (flags !== 0) throw invalidArgs('BecomeMonitor takes no flags')
          if (texts.length > MAX_RULES) throw limitsExceeded('too many match rules')
          const from = caller(call)
          if (from.monitor !== undefined) throw accessDenied('already a monitor')
          bus.becomeMonitor(from, texts.map(rule))
          return []
        }
      }
    }
  }
  return [main, monitoring]
}
