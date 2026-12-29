// Objects the bus itself serves: interfaces with methods, properties and signals, and their introspection.

import type { PassedFile } from '../../seams.js'
import { bodyOf, type Message } from '../wire/message.js'
import { parseSignature, type Type } from '../wire/signature.js'
import { Variant, type Value } from '../wire/values.js'
import { DBusError, invalidArgs, unknownInterface, unknownMethod, unknownObject, unknownProperty } from './errors.js'

export interface Call {
  /** The caller's unique name. */
  sender: string
  path: string
  args: readonly Value[]
  message: Message
  /** The descriptors that came with the call. They are given back to the program once the method has answered. */
  files: readonly PassedFile[]
}

export interface Method {
  in: string
  out: string
  run: (call: Call) => readonly Value[] | Promise<readonly Value[]>
}

export interface Property { signature: string, get: () => Value }

export interface Iface {
  name: string
  methods: Readonly<Record<string, Method>>
  properties?: Readonly<Record<string, Property>>
  signals?: Readonly<Record<string, string>>
}

export interface Reply { signature: string, values: readonly Value[] }

const PEER = 'org.freedesktop.DBus.Peer'
const INTROSPECTABLE = 'org.freedesktop.DBus.Introspectable'
const PROPERTIES = 'org.freedesktop.DBus.Properties'

function write (type: Type): string {
  if (type.code === 'r') return `(${type.items.map(write).join('')})`
  if (type.code === 'e') return `{${type.items.map(write).join('')}}`
  return type.code + (type.code === 'a' ? type.items.map(write).join('') : '')
}

function argsXml (signature: string, direction?: string): string {
  const way = direction === undefined ? '' : ` direction="${direction}"`
  return parseSignature(signature).map((type) => `      <arg type="${write(type)}"${way}/>\n`).join('')
}

function ifaceXml (iface: Iface): string {
  let out = `  <interface name="${iface.name}">\n`
  for (const [name, method] of Object.entries(iface.methods)) out += `    <method name="${name}">\n${argsXml(method.in, 'in')}${argsXml(method.out, 'out')}    </method>\n`
  for (const [name, signature] of Object.entries(iface.signals ?? {})) out += `    <signal name="${name}">\n${argsXml(signature)}    </signal>\n`
  for (const [name, property] of Object.entries(iface.properties ?? {})) out += `    <property name="${name}" type="${property.signature}" access="read"/>\n`
  return `${out}  </interface>\n`
}

export class ObjectTree {
  private readonly objects = new Map<string, Iface[]>()
  /** What answers on a path that has no object of its own. */
  fallback: readonly Iface[] | undefined

  private readonly machineId: string
  constructor (machineId: string) {
    this.machineId = machineId
  }

  add (path: string, ...interfaces: Iface[]): void {
    this.objects.set(path, [...(this.objects.get(path) ?? []), ...interfaces])
  }

  remove (path: string): void { this.objects.delete(path) }

  private children (path: string): string[] {
    const prefix = path === '/' ? '/' : `${path}/`
    const out = new Set<string>()
    for (const other of this.objects.keys()) if (other !== path && other.startsWith(prefix)) out.add(other.slice(prefix.length).split('/')[0] as string)
    return [...out]
  }

  private introspect (path: string): string {
    const own = this.objects.get(path) ?? []
    const standard: Iface[] = [this.peer(), this.introspectable(path), ...(own.some((i) => i.properties !== undefined) ? [this.propertiesOf(path)] : [])]
    let out = '<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"\n "http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">\n<node>\n'
    for (const iface of [...own, ...standard]) out += ifaceXml(iface)
    for (const child of this.children(path)) out += `  <node name="${child}"/>\n`
    return `${out}</node>\n`
  }

  private peer (): Iface {
    return { name: PEER, methods: { Ping: { in: '', out: '', run: () => [] }, GetMachineId: { in: '', out: 's', run: () => [this.machineId] } } }
  }

  private introspectable (path: string): Iface {
    return { name: INTROSPECTABLE, methods: { Introspect: { in: '', out: 's', run: () => [this.introspect(path)] } } }
  }

  private propertiesOf (path: string): Iface {
    const of = (name: string): Iface => {
      const found = (this.objects.get(path) ?? []).find((i) => i.name === name)
      if (found === undefined) throw unknownInterface(`no interface ${name} on ${path}`)
      return found
    }
    const read = (iface: Iface, name: string): Variant => {
      const property = iface.properties?.[name]
      if (property === undefined) throw unknownProperty(`no property ${iface.name}.${name}`)
      return new Variant(property.signature, property.get())
    }
    return {
      name: PROPERTIES,
      methods: {
        Get: { in: 'ss', out: 'v', run: ({ args }) => [read(of(args[0] as string), args[1] as string)] },
        GetAll: {
          in: 's', out: 'a{sv}', run: ({ args }) => {
            const iface = of(args[0] as string)
            return [new Map(Object.keys(iface.properties ?? {}).map((name) => [name, read(iface, name)]))]
          }
        },
        Set: {
          in: 'ssv', out: '', run: ({ args }) => {
            read(of(args[0] as string), args[1] as string)
            throw new DBusError('PropertyReadOnly', 'the property cannot be set')
          }
        }
      },
      signals: { PropertiesChanged: 'sa{sv}as' }
    }
  }

  private find (path: string, iface: string | undefined, member: string): Method {
    const own = this.objects.get(path) ?? this.fallback
    if (own === undefined && this.children(path).length === 0 && iface !== PEER) throw unknownObject(`no object ${path}`)
    const all = [...(own ?? []), this.peer(), this.introspectable(path), this.propertiesOf(path)]
    const candidates = iface === undefined ? all : all.filter((i) => i.name === iface)
    if (candidates.length === 0) throw unknownInterface(`no interface ${iface} on ${path}`)
    for (const candidate of candidates) {
      const method = Object.hasOwn(candidate.methods, member) ? candidate.methods[member] : undefined
      if (method !== undefined) return method
    }
    throw unknownMethod(`no method ${member} on ${iface ?? path}`)
  }

  /** Answers at once where the method does, so that its reply goes before what it causes later. */
  dispatch (message: Message, sender: string, files: readonly PassedFile[] = []): Reply | Promise<Reply> {
    const path = message.path as string
    const method = this.find(path, message.interface, message.member as string)
    if (message.signature !== method.in) throw invalidArgs(`${message.member} takes "${method.in}", not "${message.signature}"`)
    const values = method.run({ sender, path, args: method.in === '' ? [] : bodyOf(message), message, files })
    const reply = (done: readonly Value[]): Reply => ({ signature: method.out, values: done })
    return values instanceof Promise ? values.then(reply) : reply(values)
  }
}
