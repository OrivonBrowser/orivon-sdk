// What `init` reads of a server project: the line that starts it, its port, the files it reads by path.
import { describe, expect, it } from 'vitest'
import { guessPort, readServerCode, serverStart, startLine } from '../src/server/detect.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { temporary } from './bundle-support.ts'
import { PACKAGE, serverProject } from './server-support.ts'

describe('the start line', () => {
  it.each([
    ['bare bin/server.js', 'bin/server.js'],
    ['./node_modules/.bin/bare bin/server.js', 'bin/server.js'],
    ['npx bare ./server.js', 'server.js']
  ])('%s is a server run with bare', (command, run) => {
    expect(startLine(command)).toMatchObject({ runner: 'bare', run })
  })

  it('keeps the variables and the arguments', () => {
    expect(startLine('A=1 B="two words" bare s.js --open x')).toEqual({ runner: 'bare', run: 's.js', args: ['--open', 'x'], env: { A: '1', B: 'two words' } })
  })

  it.each(['bare a.js && bare b.js', 'bare a.js | tee log', 'bare --inspect a.js', 'bare', 'vite', 'electron .', 'bare ../out.js', 'sh start.sh'])('%s is not one file run with bare', (command) => {
    expect(startLine(command)).toBeUndefined()
  })

  it('needs the file to be there', () => {
    expect(serverStart(temporary(), PACKAGE)).toBeUndefined()
    expect(serverStart(serverProject(), PACKAGE)?.run).toBe('bin/server.js')
  })
})

describe('the port', () => {
  const guess = (files: Record<string, string>): unknown => guessPort(writeFiles(temporary(), files))

  it('is the first local address of README.md', () => {
    expect(guess({ 'README.md': 'See https://example.org:9000 then http://localhost:3000/ and http://127.0.0.1:4000' })).toEqual({ port: 3000, from: 'readme' })
    expect(guess({ 'README.md': 'Listens on localhost:5173.' })).toEqual({ port: 5173, from: 'readme' })
  })

  it('else what the Dockerfile exposes, and never a port no page is served on', () => {
    expect(guess({ 'README.md': 'http://localhost:80/', Dockerfile: 'FROM x\nEXPOSE 8123 8443\n' })).toEqual({ port: 8123, from: 'dockerfile' })
    expect(guess({ 'README.md': 'no address' })).toBeUndefined()
  })
})

describe('the server code', () => {
  it('reads the folder a path beside import.meta.url or a join from the working folder names, once', () => {
    expect(readServerCode(serverProject(), 'bin/server.js')).toEqual({ files: ['web/assets'], connects: true, serves: true, web: true })
  })

  it('takes a file by its whole path, __dirname, a list of paths, and no code, no missing path, nothing of node_modules', () => {
    const dir = serverProject({
      'bin/server.js': [
        "import '../src/more.js'",
        "const a = new URL('../web/version.txt', import.meta.url)",
        "const b = new URL('./worker.js', import.meta.url)",
        "const c = new URL('../nowhere/x', import.meta.url)",
        "const d = new URL('../node_modules/x/y.bin', import.meta.url)"
      ].join('\n'),
      'src/more.js': "const path = require('path')\npath.join(__dirname, '..', 'data', 'words')\njoin(storage, 'tls.crt')\nfor (const rel of ['../extra/a.bin']) new URL(rel, import.meta.url)\n",
      'web/version.txt': '1',
      'bin/worker.js': '',
      'node_modules/x/y.bin': '',
      'data/words/en.txt': '',
      'extra/a.bin': '',
      'tls.crt': ''
    })
    expect(readServerCode(dir, 'bin/server.js')).toMatchObject({ files: ['data/words', 'extra/a.bin', 'web/version.txt'], connects: false })
  })

  it.each(['node:https', 'net', 'bare-tls', 'bare-http1'])('a load of %s is a network client', (name) => {
    const dir = serverProject({ 'bin/server.js': `import x from '${name}'\n` })
    expect(readServerCode(dir, 'bin/server.js').connects).toBe(true)
  })
})
