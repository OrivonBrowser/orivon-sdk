// The shape of the shim's `support.json`: for each Node and Electron module, which members work in a tab, which differ and
// which do not exist, with the words a table and a report print for each.

export type SupportLevel = 'full' | 'partial' | 'different' | 'security' | 'unsupported'

/** Whether a limitation can be lifted, and by whom, as `fix` of a row says it. */
export type SupportFix = 'can' | 'core' | 'browser' | 'rule' | 'unknown'

export interface SupportRow {
  /** An Electron row of the file may leave it out where its `behaviour` gives it; `report/read-table.ts` fills it in. */
  level: SupportLevel
  members: string[]
  /** The row's words in the docs table, markdown. */
  note: string
  /** The row's words in the report; may hold `{0}`, the call's first literal. */
  report: string
  /** What a developer loses, in a row that is a limitation; `different` and `full` rows lose nothing and have none. */
  limit?: string
  fix?: SupportFix
  /** Unsupported by reading `undefined`, not by throwing. */
  absent?: boolean
  // The rest is for Electron rows.
  /** What the member does in a tab. */
  behaviour?: 'works' | 'partial' | 'different' | 'inert' | 'rejects' | 'throws'
  kind?: 'static' | 'instance'
  /** What an inert member answers. */
  returns?: unknown
  /** The events that fire; listeners for the rest are kept. */
  events?: string[]
  side?: 'main' | 'renderer' | 'both'
  /** The manifest permission a use of the member implies. */
  permission?: string
}

export interface SupportModule {
  runtime: 'node' | 'electron'
  /** `fs`; an Electron module is `electron.app`, `electron.session` and so on, and `electron` holds the bare exports. */
  name: string
  about: string
  rows: SupportRow[]
}

export interface SupportTable {
  schema: 1
  /** The Node the table was measured against. */
  node: string
  /** The Electron major version the table follows. */
  electron: string
  modules: SupportModule[]
  /** The modules each runtime has and a tab does not. */
  missing: { node: string[], electron: string[] }
}
