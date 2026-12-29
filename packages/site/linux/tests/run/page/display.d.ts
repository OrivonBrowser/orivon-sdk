// What the harness needs of a display: the package's openDisplay, or the stand-in's.
declare module '#display' {
  export function openDisplay (options: { parent: HTMLElement, workerUrl: string, own?: (handle: object) => Promise<string> }): Promise<{
    spawn (program: string, args: string[], options: object): {
      stdout?: { on (event: 'data', listener: (data: Uint8Array | string) => void): void } | null
      stderr?: { on (event: 'data', listener: (data: Uint8Array | string) => void): void } | null
      on (event: 'error', listener: (error: unknown) => void): void
      on (event: 'exit', listener: (code: number | null, signal: string | null) => void): void
    }
    close (): void
  }>
}
declare module '#memory-fs' {
  export const memoryFs: object
}
declare module '#shim-globals' {
  export type GlobalsTarget = object
  export const NODE_IDENTITY: object, VIRTUAL_ROOT: string, VIRTUAL_TMPDIR: string
  export function installGlobals (options: object, target: GlobalsTarget): void
}
