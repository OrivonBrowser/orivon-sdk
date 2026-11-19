// The `use` of a fake browser: the handles an integration asks for, answered from a script, with each call's arguments held to the
// shape the standard declares, exactly as the browser holds them.
import { USE_LIMITS } from '@orivon/contracts'
import type { CodeHandle, CodeStream, OrivonUse } from '@orivon/contracts'
import { checkArgs, createOfficialRegistry, parseStandardCode } from '@orivon/standards'
import type { FunctionSpec } from '@orivon/standards'

/** The standards the fake knows: the official ones and any a test installs. */
export type Registry = ReturnType<typeof createOfficialRegistry>

export interface FakeUseOptions {
  /** What a function answers, by `CODE.function` or by `function` alone: a value, or a function of the arguments. */
  readonly answers?: Readonly<Record<string, unknown>>
  /** Codes the person refuses: asking for one gives `null`. */
  readonly decline?: readonly string[]
  /** Hand out the groups only the browser itself uses. A page never gets them, so it is off by default. */
  readonly browserOnly?: boolean
}

/** One `use` request. */
export interface UseRequest {
  readonly codes: readonly string[]
  readonly groups: readonly string[] | undefined
}

/** One call of a function on a handle, after its arguments passed. */
export interface HandleCall {
  readonly code: string
  readonly fn: string
  readonly args: readonly unknown[]
}

export interface FakeUse {
  readonly use: OrivonUse
  readonly uses: UseRequest[]
  readonly calls: HandleCall[]
}

const refusal = (code: string, message: string): Error => Object.assign(new Error(message), { name: 'OrivonError', code })

function textList (value: unknown, what: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw refusal('invalid', `${what} must be a list of strings`)
  return value as string[]
}

/** The stream a function that streams gives at once: the items of its scripted answer in order, then `result`. A refusal reaches the read in progress. */
function streamOf (start: () => Promise<unknown>): CodeStream {
  let finish!: (value: unknown) => void
  let fail!: (error: unknown) => void
  const result = new Promise<unknown>((resolve, reject) => { finish = resolve; fail = reject })
  result.catch(() => undefined)
  const items = (async function * () {
    try {
      const answer = await start()
      if (Array.isArray(answer)) {
        yield * answer
        finish(undefined)
        return
      }
      const iterator = (answer as AsyncIterable<unknown, unknown, undefined>)[Symbol.asyncIterator]()
      for (;;) {
        const step = await iterator.next()
        if (step.done === true) {
          finish(step.value)
          return
        }
        yield step.value
      }
    } catch (error) {
      fail(error)
      throw error
    }
  })()
  return { [Symbol.asyncIterator]: () => items, result, cancel () { fail(refusal('closed', 'the stream was cancelled')); void items.return(undefined) } }
}

/** The fake `use`. A code no registry module defines, or one declined, gives `null`; a function with no scripted answer throws `unavailable`. */
export function createFakeUse (registry: Registry, options: FakeUseOptions = {}): FakeUse {
  const uses: UseRequest[] = []
  const calls: HandleCall[] = []
  const declined = options.decline ?? []

  const answerFor = (code: string, name: string, args: readonly unknown[]): unknown => {
    const scripted = options.answers?.[`${code}.${name}`] ?? options.answers?.[name]
    if (scripted === undefined) throw refusal('unavailable', `${code}.${name}: nothing scripted`)
    return typeof scripted === 'function' ? (scripted as (...given: readonly unknown[]) => unknown)(...args) : scripted
  }

  const functionOf = (code: string, name: string, spec: FunctionSpec) => (...args: unknown[]): unknown => {
    const run = async (): Promise<unknown> => {
      const checked = checkArgs(spec, args)
      if (!checked.ok) throw refusal('invalid', `${code}.${name}: ${checked.reason}`)
      calls.push({ code, fn: name, args })
      return await answerFor(code, name, args)
    }
    return spec.result.kind === 'stream' ? streamOf(run) : run()
  }

  const handleFor = (code: string, groups: readonly string[] | undefined): CodeHandle | null => {
    const module = registry.lookup(code)
    if (module === null || declined.includes(code)) return null
    const handle: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const name of registry.functionsFor(code, groups)) {
      const spec = module.functions[name]
      if (spec === undefined || (options.browserOnly !== true && registry.isBrowserOnly(code, spec.group))) continue
      handle[name] = functionOf(code, name, spec)
    }
    if (Object.keys(handle).length === 0) return null
    handle['code'] = code
    return Object.freeze(handle) as CodeHandle
  }

  const use = (async (codes: string | readonly string[], request?: { readonly groups?: readonly string[] }): Promise<unknown> => {
    const single = typeof codes === 'string'
    const list = textList(single ? [codes] : codes, 'codes')
    if (list.length > USE_LIMITS.codesPerCall) throw refusal('invalid', `at most ${USE_LIMITS.codesPerCall} codes in one call`)
    const malformed = list.find((code) => parseStandardCode(code) === null)
    if (malformed !== undefined) throw refusal('invalid', `${malformed} is not a standard code`)
    if (request !== undefined && (typeof request !== 'object' || request === null)) throw refusal('invalid', 'options must be an object')
    const groups = request?.groups === undefined ? undefined : textList(request.groups, 'groups')
    uses.push({ codes: list, groups })
    const handles = list.map((code) => handleFor(code, groups))
    return single ? handles[0] : Object.freeze(handles)
  }) as OrivonUse
  return { use, uses, calls }
}
