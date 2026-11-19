// The types of index.js, written by hand: tests/exports.test.ts keeps the two lists of exports equal.
import type {
  CodeHandle, CodeStream, IntegrationCallContext, OrivonAgentHost, OrivonIntegrationHost, OrivonUse, StandardCode, TunnelOpener, UseOptions
} from '@orivon/contracts'
import type { CODE_META, Codes } from '@orivon/standards/codes'

/** The codes of an integration's refusals: the only ones `refuse` takes and the browser answers as written. */
export type RefusalCode = 'invalid' | 'unavailable' | 'limit' | 'denied' | 'timeout'

/** An official code, whose functions are typed from its standard. */
export type OfficialCode = keyof Codes & string

type Spec<C extends OfficialCode, F extends keyof Codes[C]> = Codes[C][F]
type ArgsOf<C extends OfficialCode, F extends keyof Codes[C]> = Spec<C, F> extends { args: infer A extends readonly unknown[] } ? A : never

/** What a function of an official code returns: its result, or for a function that streams, an async iterable of its items. */
export type Answer<C extends OfficialCode, F extends keyof Codes[C]> =
  Spec<C, F> extends { stream: { item: infer Item, final: infer Final } }
    ? AsyncIterable<Item, Final, undefined> | Promise<AsyncIterable<Item, Final, undefined>>
    : Spec<C, F> extends { result: infer Result } ? Result | Promise<Result> : never

type Answered<C extends OfficialCode> = {
  [F in keyof Codes[C] & string as (typeof CODE_META)[C]['functions'] extends { readonly [Name in F]: { readonly coreAnswered: true } } ? never : F]:
  (context: IntegrationCallContext, ...args: ArgsOf<C, F>) => Answer<C, F>
}

/** What an integration provides for a code that is not an official one: functions by the names its standard defines, with any arguments. */
export type OtherImplementation = Readonly<Record<string, (context: IntegrationCallContext, ...args: any[]) => unknown>>

/** The functions an integration provides for `C`: every one its standard defines, bar the groups the browser answers itself. */
export type Implementation<C extends string> = C extends OfficialCode ? Answered<C> : OtherImplementation

/** The implementations `defineIntegration` takes, one per code, each typed by its code. */
export type Implementations<K extends string = string> = { readonly [C in K]: Implementation<C> }

export interface DefineOptions {
  /** Prefixes every log line as `[<id>] `. */
  readonly id?: string
  /** Turns `log.debug` on. */
  readonly debug?: boolean
}

/** Answers each code of `impls`, and returns the host. Throws when no browser hosts this page as an integration. */
export function defineIntegration<K extends string>(impls: Implementations<K>, options?: DefineOptions): OrivonIntegrationHost

/** An error the browser answers with `code`; any code outside `RefusalCode` throws at once. */
export function refuse(code: RefusalCode, message: string): Error & { code: RefusalCode }

export interface Log {
  /** One line to `console.warn`, within the budget the browser relays. */
  warn(...parts: unknown[]): void
  /** One line to `console.error`, within the same budget. */
  error(...parts: unknown[]): void
  /** One line to `console.log`, only when `debug` is on; the browser never relays it. */
  debug(...parts: unknown[]): void
}
export const log: Log

/** Says what the call is doing, for the loading screen; cut to 100 characters, and never throws. */
export function progress(context: Pick<IntegrationCallContext, 'progress'>, detail: string, fraction?: number): void

/** What `useCode` gives for an official code: its functions by name, a stream's as a `CodeStream`. */
export type Handle<C extends OfficialCode> = {
  readonly code: C
} & {
  readonly [F in keyof Codes[C] & string]: Spec<C, F> extends { stream: { item: infer Item, final: infer Final } }
    ? (...args: ArgsOf<C, F>) => CodeStream<Item, Final>
    : Spec<C, F> extends { result: infer Result } ? (...args: ArgsOf<C, F>) => Promise<Result> : never
}

/** Asks for a code on the host's own grants, or on a call's (`context`); `null` when none is granted or nothing provides it. */
export function useCode<C extends OfficialCode>(hostOrContext: { readonly use: OrivonUse }, code: C, options?: UseOptions): Promise<Handle<C> | null>
export function useCode(hostOrContext: { readonly use: OrivonUse }, code: StandardCode, options?: UseOptions): Promise<CodeHandle | null>

/** Settles with `promise`, or rejects `timeout` when the call's deadline passes or its asker leaves. */
export function withDeadline<T>(context: Pick<IntegrationCallContext, 'signal'>, promise: PromiseLike<T> | T): Promise<T>

/** Registers the opener of a tunnel integration; throws on any other type. */
export function provideTunnel(open: TunnelOpener): void

/** The agent surface of an AI agent integration; throws on any other type. */
export function agent(): OrivonAgentHost
