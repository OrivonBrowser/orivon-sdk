// The check that runs before the command line loads, in plain JavaScript: a Node too old to strip types cannot read the
// TypeScript command line at all, so this file and `orivon-sdk.js` are the only ones it can load. Its one line is written here
// and not in `src/words.ts` because `words.ts` is TypeScript.

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)/

/** The `[major, minor, patch]` of a version such as `v22.12.0`, or undefined when the text is not one. */
function parts (text) {
  const found = VERSION.exec(text)
  return found === null ? undefined : [Number(found[1]), Number(found[2]), Number(found[3])]
}

/** One plain line when `found` (a Node version) is older than `wanted` (an `engines` range of the form `>=22.18.0`), and undefined otherwise. */
export function refusal (found, wanted) {
  const have = parts(found)
  const need = parts(wanted.replace(/^>=\s*/, ''))
  if (have === undefined || need === undefined) return undefined
  const older = have[0] !== need[0] ? have[0] < need[0] : have[1] !== need[1] ? have[1] < need[1] : have[2] < need[2]
  return older ? `orivon-sdk needs Node ${need.join('.')} or newer; this is Node ${have.join('.')}.` : undefined
}
