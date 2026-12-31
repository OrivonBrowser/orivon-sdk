#!/usr/bin/env node
// downloads.mjs <folder of archives> <release address> [--kit-from <address>] [--keep]: writes downloads.json, what a
// package accepts, from the files of a folder. With --keep, names the folder lacks keep their entries, and the release they are at.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const AT = fileURLToPath(new URL('../../downloads.json', import.meta.url))
const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'kit-from': { type: 'string' }, keep: { type: 'boolean' }, out: { type: 'string' } } })
const [folder, from] = positionals
if (folder === undefined || from === undefined) {
  console.error('usage: downloads.mjs <folder of archives> <release address> [--kit-from <address>] [--keep]')
  process.exit(2)
}
const names = readdirSync(folder).filter((name) => /^(orivon-wasix-.*\.tar\.xz|orivon-linux-(libs|runtime).*\.tar\.xz|orivon-linux-sources-.*\.tar)$/.test(name)).sort()
const files = Object.fromEntries(names.map((name) => {
  const bytes = readFileSync(join(folder, name))
  return [name, { sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }]
}))
const out = values.out ?? AT
const address = from.replace(/\/?$/, '/')
const old = values.keep === true ? JSON.parse(readFileSync(out, 'utf8')) : { files: {} }
const before = Object.fromEntries(Object.entries(old.files).map(([name, entry]) => {
  const at = entry.from ?? old.from
  return [name, name.startsWith('orivon-wasix-') || at === address ? entry : { ...entry, from: at }]
}))
writeFileSync(out, `${JSON.stringify({ from: address, ...(values['kit-from'] === undefined ? (old.kit === undefined ? {} : { kit: old.kit }) : { kit: { from: values['kit-from'].replace(/\/?$/, '/') } }), files: { ...before, ...files } }, null, 2)}\n`)
console.log(`downloads.json: ${names.length} files`)
