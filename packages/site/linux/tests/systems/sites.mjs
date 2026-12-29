// The sites that are opened on every system: how each is made, what is done in its tab, and what shows it answered.
const shot = (name) => ({ type: 'shot', name })
const sleep = (ms) => ({ type: 'sleep', ms })
const key = (name) => ({ type: 'key', key: name })
const type = (text) => ({ type: 'type', text })
const expect = (text) => ({ type: 'expect', text, limit: 30000 })
const settle = { type: 'still', limit: 30000 }

/** A shell in a terminal: a line that draws, then `exit`, which ends the program only if the keys arrived. */
const terminal = [sleep(3000), settle, shot('drawn'), { type: 'click', x: 200, y: 150 }, type('echo $((6*7))'), key('Enter'), sleep(2000), shot('answered'), type('exit 3'), key('Enter'), { type: 'ended', limit: 30000 }]
/** A name typed into the field, then the button after it pressed from the keyboard. */
// No wait for a still picture: a text field's cursor blinks.
const greet = [sleep(5000), shot('drawn'), type('Anna'), key('Tab'), key(' '), expect('Hello, Anna'), sleep(2000), shot('answered')]

/**
 * `template` is a template of the SDK; a site without one is made by projects.mjs. `answer` says what must show that
 * input arrived: `picture` (the two pictures differ), `said` (an `expect` or `ended` step held) or `exit` (the program
 * ended with that code).
 */
export const SITES = [
  { name: 'linux-wayland', template: true, answer: 'said', steps: [settle, shot('drawn'), { type: 'move', x: 200, y: 150 }, { type: 'click', x: 200, y: 150 }, key('a'), expect('key 30'), settle, shot('answered')] },
  { name: 'linux-opengl', template: true, answer: 'picture', steps: [sleep(3000), settle, shot('drawn'), { type: 'move', x: 150, y: 200 }, { type: 'move', x: 450, y: 300 }, sleep(1500), shot('answered')] },
  { name: 'linux-sdl3', template: true, answer: 'said', steps: [sleep(2000), settle, shot('drawn'), { type: 'move', x: 200, y: 150 }, key('a'), expect('key A'), settle, shot('answered')] },
  { name: 'linux-gtk4', template: true, answer: 'said', steps: greet },
  { name: 'linux-qt6', template: true, answer: 'said', steps: greet },
  { name: 'foot', answer: 'exit', exit: 3, steps: terminal },
  { name: 'xterm', answer: 'said', steps: terminal },
  // The cube turns by itself; Escape ends it, which shows the key arrived.
  { name: 'vkcube', answer: 'said', moving: true, webgpu: true, steps: [sleep(6000), shot('drawn'), sleep(4000), shot('answered'), key('Escape'), { type: 'ended', limit: 30000 }] }
]
