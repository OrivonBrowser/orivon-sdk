// claims.mjs <gl-commands.txt> <results.txt> > claims.tsv: one line a function of OpenGL 1.0 to 2.1. gl-commands.txt holds
// "version name" lines taken from the Khronos gl.xml; results.txt holds the lines run.sh printed. A function is judged by
// the cases whose code calls it, after the preprocessor.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const [list, results] = process.argv.slice(2)
const dir = join(dirname(fileURLToPath(import.meta.url)), 'gl')
const verdict = new Map()
for (const line of readFileSync(results, 'utf8').split('\n')) {
  const found = line.match(/^(ok|not ok) (\S+\/\S+)(.*)$/)
  if (found) verdict.set(found[2], { ok: found[1] === 'ok', why: found[3].trim() })
}

const calls = new Map()
for (const file of readdirSync(dir).filter((name) => name.endsWith('.c'))) {
  const probe = file.slice(0, -2)
  // The program's own lines alone: what the headers declare is not a call.
  const out = execFileSync('gcc', ['-E', join(dir, file)], { encoding: 'utf8', maxBuffer: 1 << 26 })
  let mine = false
  const own = []
  for (const line of out.split('\n')) {
    const marker = line.match(/^# \d+ "([^"]*)"/)
    if (marker) mine = marker[1].endsWith(file)
    else if (mine) own.push(line)
  }
  const code = own.join('\n')
  const functions = new Map()
  for (const found of code.matchAll(/static void (\w+) \([^)]*\)\s*\{/g)) {
    let depth = 1; let at = found.index + found[0].length
    for (; depth > 0 && at < code.length; at++) depth += code[at] === '{' ? 1 : code[at] === '}' ? -1 : 0
    functions.set(found[1], code.slice(found.index, at))
  }
  const reach = (name, seen = new Set()) => {
    if (seen.has(name) || !functions.has(name)) return ''
    seen.add(name)
    const body = functions.get(name)
    return body + [...body.matchAll(/\b(\w+) \(/g)].map((m) => reach(m[1], seen)).join('')
  }
  for (const found of code.matchAll(/\{ "(\w+)", (\w+) \}/g)) {
    for (const call of reach(found[2]).matchAll(/\b(gl[A-Z]\w*)\b/g)) {
      if (!calls.has(call[1])) calls.set(call[1], new Set())
      calls.get(call[1]).add(`${probe}/${found[1]}`)
    }
  }
}

console.log('id\tpart\tmust do\tprobe\tstatus\tevidence\twhere')
for (const line of readFileSync(list, 'utf8').trim().split('\n')) {
  const [version, name] = line.split(' ')
  const cases = [...(calls.get(name) ?? [])]
  const judged = cases.filter((id) => verdict.has(id))
  const bad = judged.filter((id) => !verdict.get(id).ok)
  const status = judged.length === 0 ? 'NOTRUN' : bad.length === 0 ? 'PASS' : 'FAIL'
  const evidence = status === 'FAIL' ? `${bad[0]}: ${verdict.get(bad[0]).why.slice(0, 140)}` : judged.slice(0, 3).join(' ')
  console.log([name, `GL ${version}`, 'as Mesa', judged[0] ?? '-', status, evidence || '-', 'Orivon'].join('\t'))
}
