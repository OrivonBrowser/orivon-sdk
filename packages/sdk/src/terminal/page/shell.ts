// The page and the style of a terminal program, as text: `build` writes them beside the page's bundle. The elements named here are
// those `launch.ts` looks for.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { TerminalKind } from '../settings.ts'

const escaped = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

export const terminalPage = (name: string, kind: TerminalKind, script: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(name)}</title>
<link rel="stylesheet" href="launcher.css">
</head>
<body data-kind="${kind}">
<form id="bar"${kind === 'screen' ? ' hidden' : ''}>
<label id="name" for="line">${escaped(name)}</label>
<input id="line" type="text" placeholder="arguments" autocomplete="off" autocapitalize="off" spellcheck="false">
<button id="run" type="submit">Run</button>
<button id="stop" type="button" hidden>Stop</button>
<p id="status" role="status">Starting...</p>
</form>
<main id="terminal" aria-label="${escaped(name)}"></main>
<script type="module" src="${escaped(script)}"></script>
</body>
</html>
`

const STYLE = `:root { color-scheme: dark; font: 14px/1.4 system-ui, sans-serif }
html, body { margin: 0; height: 100% }
body { display: flex; flex-direction: column; background: #101216; color: #e8eaed }
#bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 12px; border-bottom: 1px solid #343a43; background: #1a1d23 }
#bar[hidden], #bar [hidden] { display: none }
#name { font-weight: 600 }
#line { flex: 1 1 240px; min-width: 0; box-sizing: border-box; padding: 5px 8px; border: 1px solid #5d6673; border-radius: 4px; background: #101216; color: inherit; font: 13px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace }
#line:read-only { border-style: dashed; color: #aeb5bf }
#bar button { padding: 5px 16px; border: 1px solid #5d6673; border-radius: 4px; background: #2b3038; color: inherit; font: inherit }
#bar button:hover { background: #3a414c }
#bar :focus-visible { outline: 2px solid #8ab4f8; outline-offset: 1px }
#status { flex: 1 1 100%; margin: 0; color: #c3c9d1; font-size: 13px }
#terminal { flex: 1 1 0; min-height: 0; padding: 6px 0 0 8px; overflow: hidden }
/* A row is as high as its font says, and a font such as DejaVu draws the underscore just below that. */
#terminal .xterm-rows > div { overflow-x: clip !important; overflow-y: visible !important }
`

/** The page's style, and that of the terminal's own package. */
export const terminalStyle = (): string => `${readFileSync(createRequire(import.meta.url).resolve('@xterm/xterm/css/xterm.css'), 'utf8')}\n${STYLE}`
