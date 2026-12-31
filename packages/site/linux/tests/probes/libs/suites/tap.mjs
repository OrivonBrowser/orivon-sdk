// tap.mjs <out folder of glib.sh>: one line a test program from its result.json and TAP output.
import { existsSync, readFileSync } from 'node:fs'

const [out] = process.argv.slice(2)
for (const line of readFileSync(`${out}/list`, 'utf8').trim().split('\n')) {
  const [dir, test] = line.split(' ')
  const run = { out: `${out}/run/${dir}-${test}` }
  if (!existsSync(`${out}/${dir}-${test}.wasm`)) continue
  const id = `${dir}/${test}`
  if (!existsSync(`${run.out}/result.json`)) { console.log(`not ok ${id} not run`); continue }
  const { exit, error } = JSON.parse(readFileSync(`${run.out}/result.json`, 'utf8'))
  const text = existsSync(`${run.out}/output.txt`) ? readFileSync(`${run.out}/output.txt`, 'utf8') : ''
  const passed = (text.match(/^ok \d+/gm) ?? []).length
  // A comment tells what a test's own child printed, which may be the failure it was made for.
  const failed = text.split('\n').filter((l) => !l.startsWith('#') && !l.startsWith('    #') && /^(not ok|Bail out!)|ERROR:|CRITICAL/.test(l))
  // The runner's own trouble closing a tab of a list is not the program's.
  if (exit?.code === 0 && (error === null || error === 'the tab did not close') && !failed.some((l) => !l.includes('# TODO'))) console.log(`ok ${id} ${passed}`)
  else console.log(`not ok ${id} passed=${passed} exit=${exit?.signal ?? exit?.code}${error && error !== 'the tab did not close' ? ` ${error}` : ''} ${(failed[0] ?? text.trim().split('\n').pop() ?? '').slice(0, 200)}`)
}
