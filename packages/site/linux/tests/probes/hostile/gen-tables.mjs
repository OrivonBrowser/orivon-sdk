// Writes tables.h: every Wayland interface the display server knows, with its requests, from the generated protocol files.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
const dir = new URL('../../../src/display/wire/gen/', import.meta.url)
const tables = []
for (const name of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
  const text = readFileSync(new URL(name, dir), 'utf8')
  for (const [, iface, version, body] of text.matchAll(/name: '(\w+)', version: (\d+),\s*requests: \[([\s\S]*?)\n {2}\],\s*events:/g)) {
    const requests = [...body.matchAll(/\['(\w+)', '([^']*)', \[([^\]]*)\]/g)].map(([, n, sig, types]) => ({ n, sig: sig.replaceAll('?', ''), types: [...types.matchAll(/'(\w*)'/g)].map((m) => m[1]) }))
    tables.push({ iface, version: Number(version), requests })
  }
}
const ids = new Map(tables.map((t, i) => [t.iface, i]))
let out = `/* Written by gen-tables.mjs. */\n#define TABLES ${tables.length}\n`
out += 'struct request { const char *name, *sig; short types[6]; };\nstruct table { const char *name; int version, count; const struct request *requests; };\n'
for (const t of tables) out += `static const struct request r_${t.iface}[] = {${t.requests.map((r) => `{"${r.n}","${r.sig}",{${[0, 1, 2, 3, 4, 5].map((i) => r.types[i] ? (ids.get(r.types[i]) ?? -1) : -1).join(',')}}}`).join(',') || '{0}'}};\n`
out += `static const struct table tables[TABLES] = {${tables.map((t) => `{"${t.iface}",${t.version},${t.requests.length},r_${t.iface}}`).join(',')}};\n`
writeFileSync(process.argv[2] ?? 'tables.h', out)
console.log(`${tables.length} interfaces, ${tables.reduce((s, t) => s + t.requests.length, 0)} requests`)
