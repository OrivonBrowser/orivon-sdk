// The sites that are opened on every system, programs for Linux and Node.js projects: how each is made, what is done in its tab, and what shows it answered.
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const shot = (name) => ({ type: 'shot', name })
const sleep = (ms) => ({ type: 'sleep', ms })
const key = (name) => ({ type: 'key', key: name })
const type = (text) => ({ type: 'type', text })
const expect = (text) => ({ type: 'expect', text, limit: 30000 })
const settle = { type: 'still', limit: 30000 }

/**
 * The cell after "$ " on a line of the terminal, where the cursor stands once the shell has written its prompt there. Both
 * terminals have the same cells, 6 or 7 pixels by 13. Before the shell writes, that cell is empty: the cursor is on the
 * line's first one, and what is typed is echoed from there.
 */
const prompt = (name, line) => ({ type: 'drawn', name, x: 12, y: 3 + 13 * line, width: 10, height: 9, limit: 20000 })
/**
 * A shell in a terminal: its prompt, a line that it answers and the prompt after that, each waited for, so that a run says
 * whether the shell was late or never came. Then `exit`, which ends the program only if the keys arrived.
 */
const terminal = [prompt('prompt', 0), settle, shot('drawn'), { type: 'click', x: 200, y: 150 }, type('echo $((6*7))'), key('Enter'), prompt('answer', 2), sleep(500), shot('answered'), type('exit 3'), key('Enter'), { type: 'ended', limit: 30000 }]
/** A name typed into the field, then the button after it pressed from the keyboard. */
// No wait for a still picture: a text field's cursor blinks.
const greet = [sleep(5000), shot('drawn'), type('Anna'), key('Tab'), key(' '), expect('Hello, Anna'), sleep(2000), shot('answered')]

/**
 * A server of Node.js in the tab: its page stands over the plugin's once it listens. The first visit takes the whole of
 * Node.js from the site and compiles it, which a slow computer needs minutes for.
 */
const serves = (text) => [shot('tab'), { type: 'served', name: 'answer', text, limit: 240_000 }]

/**
 * `template` is a template of the SDK; a site without one is made by projects.mjs. `answer` says what must show that
 * input arrived: `picture` (the two pictures differ), `said` (an `expect` or `ended` step held) or `exit` (the program
 * ended with that code). `node`: a Node.js project, which has the plugin's page in place of a window; `seconds` is how long
 * its whole run may take, 180 unless it says another.
 */
export const SITES = [
  { name: 'linux-wayland', template: true, answer: 'said', steps: [settle, shot('drawn'), { type: 'move', x: 200, y: 150 }, { type: 'click', x: 200, y: 150 }, key('a'), expect('key 30'), settle, shot('answered')] },
  { name: 'linux-opengl', template: true, answer: 'picture', steps: [sleep(3000), settle, shot('drawn'), { type: 'move', x: 150, y: 200 }, { type: 'move', x: 450, y: 300 }, sleep(1500), shot('answered')] },
  { name: 'linux-sdl3', template: true, answer: 'said', steps: [sleep(2000), settle, shot('drawn'), { type: 'move', x: 200, y: 150 }, key('a'), expect('key A'), settle, shot('answered')] },
  { name: 'linux-gtk4', template: true, answer: 'said', steps: greet },
  { name: 'linux-qt6', template: true, answer: 'said', steps: greet },
  { name: 'node', template: true, node: true, answer: 'said', seconds: 330, steps: serves('served by your Node.js program') },
  { name: 'express-sh', node: true, answer: 'said', seconds: 330, steps: serves('on linux, sh says 42') },
  { name: 'foot', answer: 'exit', exit: 3, steps: terminal },
  { name: 'xterm', answer: 'said', steps: terminal },
  // The cube turns by itself; Escape ends it, which shows the key arrived.
  { name: 'vkcube', answer: 'said', moving: true, webgpu: true, steps: [sleep(6000), shot('drawn'), sleep(4000), shot('answered'), key('Escape'), { type: 'ended', limit: 30000 }] }
]

/** The folder of a made site below its project: a Node.js project's `dist/` may be its own. */
export const builtAt = (project) => ['dist', 'dist-orivon'].map((name) => join(project, name)).find((folder) => existsSync(join(folder, '.well-known/orivon.json')))
