const global = globalThis as unknown as { stored: [string, number][], refuseWrites?: string }

export async function mkdir (): Promise<void> {}
export async function writeFile (path: string, bytes: Uint8Array): Promise<void> {
  if (global.refuseWrites !== undefined) throw Object.assign(new Error('refused'), { code: global.refuseWrites })
  global.stored = [...global.stored ?? [], [path, bytes.length]]
}
export async function readdir (): Promise<string[]> { return [] }
