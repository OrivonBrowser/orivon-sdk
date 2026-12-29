export interface FileHandle {
  name?: string
  read (opts: { position: number, length: number }): Promise<Uint8Array>
  write (opts: { position: number, data: Uint8Array }): Promise<number>
  stat (): Promise<{ size: number }>
  truncate (length: number): Promise<void>
  sync (): Promise<void>
  close (): Promise<void>
}
export function fileHandleFromWeb (file: object): FileHandle
export function downloadedFileHandle (name: string, download: (name: string, bytes: Uint8Array) => void): { name?: string }
