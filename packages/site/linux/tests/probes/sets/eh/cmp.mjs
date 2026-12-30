#!/usr/bin/env node
// cmp.mjs <released archive> <new archive>: the files an archive gained and lost, and the files whose size moved by more than a
// tenth and 4 KiB. Every line is a difference some change of the recipes should explain.
import { execFileSync } from 'node:child_process'

const list = (archive) => new Map(execFileSync('tar', ['-tvf', archive], { maxBuffer: 1 << 28 }).toString().split('\n').filter(Boolean)
  .filter((line) => !line.startsWith('d')).map((line) => {
    const [, , size, , , ...rest] = line.split(/\s+/)
    const name = rest.join(' ').split(' -> ')[0].replace(/^\.\//, '')
    return [name, Number(size)]
  }))
const [before, after] = process.argv.slice(2).map(list)
const gone = [...before.keys()].filter((name) => !after.has(name))
const made = [...after.keys()].filter((name) => !before.has(name))
const moved = [...after].filter(([name, size]) => before.has(name) && Math.abs(size - before.get(name)) > Math.max(4096, before.get(name) / 10))
console.log(`files ${before.size} -> ${after.size}, gone ${gone.length}, new ${made.length}, resized ${moved.length}`)
for (const name of gone) console.log(`gone    ${name}`)
for (const name of made) console.log(`new     ${name}`)
for (const [name, size] of moved) console.log(`resized ${name} ${before.get(name)} -> ${size}`)
