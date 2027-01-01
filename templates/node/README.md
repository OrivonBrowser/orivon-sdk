# {{name}}

A Node.js project that runs in the visitor's tab, built into a site by `orivon-sdk` and the plugin `orivon-node-wasm`. Its
id is `{{id}}`.

| File | What it holds |
|---|---|
| `server.js` | the program, an ordinary Node.js server: `node server.js` runs it on your computer |
| `public/` | what the program serves |
| `orivon.json` | the project file; the plugin's options are under `plugins["orivon-node-wasm"]` |

The site's page is the plugin's: it starts the program, shows what it prints, and shows its pages once it listens. For a page of your own, write
`"framework": "html"` in `orivon.json` and the page in `site/`, and start the program with `import { spawnNode } from 'orivon-node'`.

```bash
npm install
npx orivon-sdk build      # dist-orivon/ holds the site
npx orivon-sdk preview    # serves that site on your computer: open the address in Orivon
npx orivon-sdk start      # both in one command: run it again after a change of the program
```

## What the plugin does

**Every visitor can read all that ships**: keep no password or key in the folder.

It ships the folder as it is, `node_modules` included, and leaves out `.git`, every `.env*` file, what `orivon.ignore`
names (a file, or `orivon.ignore` in `package.json`, read as `.npmignore` is), the build tools and machine code. What
runs is the `start` script of `package.json`, as `npm start` runs it, else `main`, `server.js` or `index.js`. A shell, `npm` and
`npx` are there for the program. What it writes is kept in the site's own storage between visits.

## Options

| Option | Meaning |
|---|---|
| `connect` | the servers the program connects to, `host:port` separated by commas, `*:*` for any, `none` for none |
| `port` | the port it listens on, where the plugin cannot read it in your code |
| `memory` | a size such as `2GiB`, where it needs more than 1 GiB |
| `args`, `env` | arguments and variables added to the start |
| `udp` | the value of `net.udp` in the manifest, where the program uses UDP |
