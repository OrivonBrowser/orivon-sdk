#!/bin/bash
# sascha.sh <name of the list> <samples...>: the samples of $O/sascha-wasm in Orivon, one browser for all, each given the files
# its Linux run opened (sascha-ref.sh first). Out: $O/tab/s/<name>/.
. "$(dirname "$0")/lib.sh"
list=$1; shift
todo=(); for n in "$@"; do [ -f "$O/tab/s/$n/result.json" ] || todo+=("$n"); done   # one that ran is kept: delete its folder to run it again
[ ${#todo[@]} != 0 ] || exit 0
set -- "${todo[@]}"
mkdir -p "$O/tab/s" "$O/sites"
node - "$O" "$S" "$@" <<'JS' > "$O/$list.json"
const [o, s, ...names] = process.argv.slice(2)
const { existsSync, cpSync, readFileSync, mkdirSync, copyFileSync, rmSync, writeFileSync } = require('node:fs')
const { join, dirname } = require('node:path')
writeFileSync(join(o, 'sample.json'), JSON.stringify([{ type: 'sleep', ms: 7000 }, { type: 'shot', name: 'first' }]))
const runs = names.map((n) => {
  const files = join(o, 'sites', n)
  rmSync(files, { recursive: true, force: true }); mkdirSync(files, { recursive: true })
  for (const f of readFileSync(join(o, 'ref/s', `${n}.files`), 'utf8').split('\n').filter(Boolean)) {
    const rel = f.slice(s.length + '/sascha/'.length).replace(/^assets\//, '')
    mkdirSync(dirname(join(files, rel)), { recursive: true }); copyFileSync(f, join(files, rel))
  }
  // every shader of the sample: the Linux run may not have reached the last one in its few seconds
  for (const d of ['base', n]) if (existsSync(join(s, 'sascha/shaders/glsl', d))) cpSync(join(s, 'sascha/shaders/glsl', d), join(files, 'shaders/glsl', d), { recursive: true })
  return { program: join(o, 'sascha-wasm/bin', n), files, args: ['-w', '800', '-h', '600'], size: '800x600', script: join(o, 'sample.json'), out: join(o, 'tab/s', n), timeout: 90 }
})
console.log(JSON.stringify(runs, null, 1))
JS
chmod -R a+rwX "$O/sites" "$O/tab"
OTIME=${OTIME:-1500} bash "$here/../../run-one.sh" --many "$O/$list.json" > "$O/$list.log" 2>&1
grep '^{"exit' "$O/$list.log" | sed 's/"shots"[^}]*"out"/"out"/'
