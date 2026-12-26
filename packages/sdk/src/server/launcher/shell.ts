// The page and the style of the launcher, as text: `build` writes them beside the launcher's bundle. The elements named
// here are those `launch.ts` looks for.
const escaped = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

export const shellPage = (name: string, script: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(name)}</title>
<link rel="stylesheet" href="launcher.css">
</head>
<body>
<div id="stage"></div>
<main id="cover">
<p id="status" role="status">Starting...</p>
<pre id="output" hidden></pre>
<button id="restart" type="button" hidden>Restart</button>
</main>
<ul id="notices"></ul>
<script type="module" src="${escaped(script)}"></script>
</body>
</html>
`

export const SHELL_STYLE = `:root { color-scheme: light dark; font: 15px/1.5 system-ui, sans-serif }
html, body { margin: 0; height: 100% }
#stage, #stage webview { display: flex; width: 100%; height: 100% }
#cover { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; box-sizing: border-box; background: Canvas; color: CanvasText }
#cover[hidden], #cover [hidden] { display: none }
#output { max-width: 100%; max-height: 50%; overflow: auto; margin: 0; padding: 12px; border: 1px solid GrayText; border-radius: 6px; font-size: 12px; white-space: pre-wrap }
#restart { font: inherit; padding: 4px 16px }
#notices { position: fixed; right: 12px; bottom: 12px; max-width: 360px; margin: 0; padding: 0; list-style: none }
#notices li { margin-top: 8px; padding: 8px 12px; border: 1px solid GrayText; border-radius: 6px; background: Canvas; color: CanvasText; cursor: pointer }
`
