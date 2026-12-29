// The types of `orivon-site/linux/site.js`: the plugin of the SDK that makes a site of a Linux program. The SDK calls it
// itself, with `app.options` the `linux` block of orivon.json and `app.address` `/orivon-linux/`.
//
// The `linux` block: "program", "args", "files", "env", "alone", "microphone" (true asks for the microphone) and "build"
// (true, false, or { "libs", "kind", "program", "configure" }). The manifest gets `media.microphone` only where the
// program records or "microphone" is true.
//
// The `linux` block: "program", "args", "files", "env", "alone", "microphone" (true asks for the microphone) and "build"
// (true, false, or { "libs", "kind", "program", "configure" }). The site's manifest gets `media.microphone` only where the
// program records or "microphone" is true.
/** The part of the SDK's plugin interface (`orivon-sdk/plugin`) that this one answers: the same shape. */
export interface LinuxPlugin {
  readonly api: 1
  setup (app: any): {
    manifest?: { crossOriginIsolated?: true, capabilities?: Record<string, unknown> }
    findings?: { level: 'problem' | 'warning' | 'hint', file: string, what: string }[]
    build?: () => Promise<{ files?: Record<string, Uint8Array | string>, findings?: { level: 'problem' | 'warning' | 'hint', file: string, what: string }[] }>
  }
}

declare const plugin: LinuxPlugin
export default plugin

/** What its own tests read. */
export declare function optionsOf (options: Readonly<Record<string, unknown>>): { findings: { level: string, file: string, what: string }[] }
export declare function kindOf (bytes: Uint8Array): 'not-wasm' | 'wasix' | 'wasi' | 'unread'
export declare function carried (ready: Uint8Array, built: Uint8Array, most: number, zip?: (bytes: Uint8Array) => Uint8Array): { bytes: Uint8Array, gzip: Uint8Array, only: boolean } | undefined

/**
 * The folder that holds the program's own index.html and its script, for a project with no page of its own. The argument is
 * accepted and unused: the page is the same for every program.
 */
export declare function pagesDir (app?: { dir: string, options: Readonly<Record<string, unknown>> }): Promise<string>
