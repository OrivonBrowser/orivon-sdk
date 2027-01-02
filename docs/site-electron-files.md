# The files an Electron app reads

For a developer whose Electron app is a Web3site, who wants to know which of its files travel with it.

In a tab the app's folder holds what was packed with the Web3site and nothing else, so a file the code reads and nothing packed fails with `ENOENT`. `build` and `start` pack two things: what [`electron.files`](site-electron.md) lists, and what they find the code reading.

## What is found

`build` reads the main process, the preload, each process and the scripts of each page, after `electron.build` ran. A file of the project is packed as if `files` named it when a call of `fs` reads it by a path the code writes out: `readFile`, `readFileSync`, `createReadStream`, `copyFile`, `existsSync`, or `readdir` of a folder, which takes the folder's files. The path is read as the app would see it installed, through constants of other files, functions, and the lists the names come from (`DEFAULTS.forEach((one) => readFileSync(join(STATIC, one.torrent)))` gives each torrent). The app's `package.json` goes with them, as [a copy](#packagejson). The build says each find at the line that reads it:

```
hint src/main/poTokenGenerator.js:141: reads "dist/botGuardScript.js", packed as if electron.files listed it
```

## What is never packed by itself

Anybody can read a Web3site, so a file that may be private stays out. The build warns with its name, the line that reads it and why; list it in `files` if it is meant to be public.

- A dotfile, or `.env` in any form of the name (`config.env`, `env.local`).
- A key by its name (`.pem`, `.key`, `.p12`, `.pfx`, `.jks`, `id_rsa*` and the like), and a file with a private key or a token written in it.
- Settings kept to one machine, by their names: `credentials*.json`, `secrets*`, `token*.json`, `local.json`, `*.local.*`, the files of a `secrets/` folder, and the config of electron-builder or Forge.
- A database, a log or a backup (`.sqlite`, `.db`, `.log`, `.bak`).
- A file git ignores, unless the app's own build wrote it: with `electron.build`, a file below the folder of the pages or the folder of `package.json`'s `main` is taken for the build's, where that folder is not the project's own and git ignores it or holds nothing of it but dotfiles. Outside a git repository no file is judged this way.
- A file read only where the app is not packaged (`if (!app.isPackaged)`, `electron-is-dev`, `NODE_ENV` other than "production").

Also out: anything outside the project, a symbolic link, a file of `node_modules` or of a folder the SDK writes.

Nothing is packed where the manifest declares no `fs`, which is what `capabilities` of `orivon.json` and what is detected come to: the app could read none of it. The build warns with the files that are read and left out.

Past 800 files or 32 MiB nothing of the finds is packed but `package.json`. A warning names the folders that hold most of them: list what the app needs in `files`.

## package.json

A project's `package.json` says how the app is built and published, passwords and tokens among it. What is packed is a copy with `name`, `productName`, `version`, `description`, `main`, `type`, `author`, `homepage`, `license`, `repository`, `bugs`, `dependencies`, `engines` and `keywords`, and any other member the code reads by name from the file, less what is named for a secret. A URL loses what stands before its host. A copy in which a token is still written is not packed. The build says what was left out. A `package.json` that `files` lists is packed as it is.

## What is warned

- **A name the code works out as it runs**, such as `join(__dirname, 'locales', language + '.json')`: the warning names the folder and the line. Add the folder to `files`.
- **A file that is not there**, unless the code asks with `existsSync` or reads it inside a `try`.

A path built any other way that `build` cannot follow is not warned: list those in `files`. A read inside a package of `node_modules` is not looked for.

The first start of an app that packs files waits until the person allows the Web3site to keep files, and writes them into its private folder before the main process runs.
