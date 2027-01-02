# A Bare program with no window

For a developer whose program runs under [Bare](https://github.com/holepunchto/bare) in a terminal, and who wants it to open in Orivon as a site: a command, a full-screen program, or a service other peers reach.

The project is one whose `package.json` has `bare` run one file, in `start` (`"start": "bare bin.mjs --no-updates"`) or in `bin`, and which has no pages of its own. Its page is a terminal with the program in it. You change no code and write no page.

```bash
npm install -D orivon-sdk orivon-bare-wasm
npx orivon-sdk init
npx orivon-sdk start
npx orivon-sdk build
```

The [plugin](plugins.md) `orivon-bare-wasm`, 0.3.0 or later, runs the program as WebAssembly (*provisional*). A program that serves web pages is [a server with its own pages](site-server.md), a desktop app is [an Electron app](site-electron.md), and one written in C is [a Linux program](site-linux.md).

## What `init` writes

It reads `package.json` and the program's own code, writes `orivon.json`, and prints what it found. The only file of yours it edits is `.gitignore`.

```json
{
  "terminal": { "run": "bin.mjs", "with": "bare", "kind": "command", "args": ["--no-updates"] }
}
```

| Key of `terminal` | Meaning |
|---|---|
| `run` | The file the program starts from, from the folder of `orivon.json`. |
| `with` | What runs it: `bare`. |
| `kind` | What its page is: `command`, `screen` or `service`. Left out: `command`. |
| `args`, `env` | The arguments and variables your `start` line gives it. |
| `files` | Files and folders it reads by path while it runs. |

A project has `terminal` or one of `server`, `electron`, `framework`, `site`, `build`, `start` and `linux`, never both.

**The program.** `start` where it runs one file with `bare`; else the program of `bin` that has the package's name, or the first, if its first line is `#!/usr/bin/env bare`, or if it has no such line and the project lists `bare` or `bare-runtime`. A site has one program: `init` names the others.

**The kind** is the one question `init` asks at a terminal; `--kind` answers it. The guess is `screen` where the code loads a package such as `bare-tui` or switches to the terminal's second screen, `service` where it makes a server or joins a swarm with `server: true`, and else `command`.

**The files.** As for [a server](site-server.md#what-init-writes): `init` lists what the code names by a written path. Read the list and correct it. What a file loads with `import`, `require`, `require.resolve` or `require.asset` is in the program's bundle and needs no listing.

**Connections.** The plugin asks for the UDP that Hyperswarm and HyperDHT need, and for the servers and ports your own code writes out. An address worked out while the program runs, such as one a person types, is a warning that names the place: write it under `capabilities.net.tcp` in `orivon.json` (`"connect": ["*:*"]` is any server).

## In the browser

| `kind` | The page |
|---|---|
| `command` | A line with its arguments above the terminal. It starts when the page opens; when it ends, what it printed stays, the line can be changed, and Enter runs it again. |
| `screen` | The whole tab while it runs. When it ends, the line comes up with a button that starts it again. |
| `service` | The terminal, under a line that says it runs. One tab of the site runs it, since its files are locked while it does; another tab says so, and starts it when the first closes. |

**Arguments in the address.** `?args=` holds a whole line of arguments in place of `terminal.args`: `https://notes.example/?args=--message%20%22two%20words%22`. Any page can link to such an address, so the line is shown and waits for Enter. The line is split into words as a shell splits them, quotes and `\` included; variables, patterns, pipes and redirections are not read and reach the program as they are written.

**The terminal** is [xterm.js](https://xtermjs.org): 256 and full colours, the mouse, and a size that follows the tab. Ctrl+C copies where text is selected and is the program's where none is; Ctrl+V pastes. The keys a browser keeps for itself, such as Ctrl+W, Ctrl+T and Ctrl+N, do not reach the program.

**Stop** sends the program `SIGTERM`; if it has not ended after 5 seconds the button ends it.

**Its files** are the site's own, kept between visits: the working folder is `/orivon/app`, the home folder the same, and temporary files go to `/orivon/app/tmp`. The program sees none of the person's own files, and the page gives them no way to take one out.

## What a site does not do

- **The program ends with its tab.** It runs on in a hidden tab, and nothing of a site runs while no tab shows it. Closing the tab gives the program no signal. A program in a tab starts no daemon either: the call of `bare-daemon` throws, and the rest of the program runs. To stay reachable, keep the tab open or run the program natively on a computer that is on.
- **It installs and updates nothing.** There is no `pear` command in a site, and no `Pear` global. `pear-runtime`'s updater finds no installed program to replace: a site changes when you publish it again. Start the program with `--no-updates` where it has the option.
- **It starts no native program.** A program starts another copy of itself, a thread or a worker of its own.

## For who writes a plugin

*Provisional.* A plugin that runs such programs answers `terminals` from its [`setup`](plugins.md#setupapp), as another answers `servers`: by the name `with` takes, the file of a module whose default export is `start(options)`. `options` holds what [a server's](plugins.md#a-module-that-runs-a-server) does and `terminal`, its `{ columns, rows }`. The answer has a server's `onOutput`, `onExit` and `stop`, which takes a signal here, and:

| Member | What it does |
|---|---|
| `write(text)` | Gives the program what the person types |
| `resize(columns, rows)` | Tells it of a new size |
| `pause()`, `resume()` | Hold what it prints while the page is behind, and let it go on |

What the program shows comes as `stdout`. The types are `TerminalStart` and `RunningTerminal` of `orivon-sdk/plugin`.

---

[All docs](../README.md#documentation) · See also: [Plugins](plugins.md), [A server with its own pages](site-server.md), [`init` in a folder](site-init.md)
