// The build of this project: a page with one inline script, a stylesheet and an icon, written to build/.
import { mkdirSync, writeFileSync } from 'node:fs'

mkdirSync('build/assets', { recursive: true })
const head = '<meta charset="utf-8">\n<title>Built</title>\n<link rel="stylesheet" href="./assets/app.css">'
const body = '<div id="app"></div>\n<script>document.getElementById("app").textContent = "built"</script>'
writeFileSync('build/index.html', `<!doctype html>\n<html>\n<head>\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`)
writeFileSync('build/assets/app.css', 'body { margin: 0 }\n')
writeFileSync('build/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>\n')
