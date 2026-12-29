// `spawn` as the page calls it, in place of the program host: records the call and ends when the test says so.

type Listener = (...args: unknown[]) => void

class Emitter {
  private readonly listeners = new Map<string, Listener[]>()
  on (type: string, listener: Listener): this { this.listeners.set(type, [...this.listeners.get(type) ?? [], listener]); return this }
  emit (type: string, ...args: unknown[]): void { for (const listener of this.listeners.get(type) ?? []) listener(...args) }
}

export function spawn (command: string, args: string[], options: { env: Record<string, string>, inPage: { sha256: string, sockets: { path: string }[] } }): Emitter {
  const child = Object.assign(new Emitter(), { stdout: new Emitter(), stderr: new Emitter(), kill: () => { child.emit('exit', null, 'SIGKILL') } })
  const global = globalThis as unknown as { spawned: unknown[], children: unknown[] }
  global.spawned = [...global.spawned ?? [], { command, args, env: options.env, sha256: options.inPage.sha256, sockets: options.inPage.sockets.map((socket) => socket.path) }]
  global.children = [...global.children ?? [], child]
  return child
}
