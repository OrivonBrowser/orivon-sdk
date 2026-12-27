# Publishing with one command

For a developer with a site who wants it online: what `release ipns` writes, and the key you have to keep.

```
npx orivon-sdk release ipns
```

It builds the site when the project has a build, declares and packs it as `build` and `pack` do, signs a new IPNS record for the new CID under your project's IPNS name, and writes one file, `orivon-release/<name>-<date>.orivon-console.zip`. It stops, in the same words, wherever `check` or `pack` would stop. The first time it makes the key:

```
IPNS Key created
CID <CID> added to ipns://k51...
Package path: /path/to/project/orivon-release/<name>-<date>.orivon-console.zip

Open https://launch.orivon.eth.limo to host your package and domain for free!
```

Later runs print `IPNS Key found` in place of the first line. Upload the file at [launch.orivon.eth.limo](https://launch.orivon.eth.limo), type the name you want and confirm one transaction in your wallet: the page registers the name, points it at your IPNS name, and Orivon hosts the site for free. A later package of the same project replaces the site there with no transaction. *Provisional*: that page is not part of this repository, and no test here reaches it; what it takes (200 MiB at most) may change.

- **An IPNS name** (`k51...`) is an address that stays while the content behind it changes: each release signs a record that says which CID the name points at now. The record is good for ten years, and each one has a sequence number one above the last.
- **The package** is a ZIP in the format Orivon Console writes and reads (`orivon-console/1`): the site's CAR, the signed record and a list of both. It holds no private key, so it is safe to send.
- **`orivon.json`** gets `"ipns": "k51..."`, the name and nothing more. Commit it with the project. A project with no `orivon.json` gets one that holds that alone.

## Keep the key

The key is outside the project, so deleting the folder, `git clean` or a public repository neither loses nor leaks it: `~/.orivon/ipns/k51....key`, in the form `ipfs key export` writes (`ipfs key import` reads it), and beside it `k51....json`, which says what the last record was. `ORIVON_KEYS_DIR` names another folder, for CI.

- **Back up the key file.** Losing it means the address can never be updated again.
- **Whoever holds it can change your site.** Treat it as a password: never commit it or send it.
- **On another computer**, copy both files first. `release` stops when the project names a key the computer does not hold, and never makes a new one in its place, since the address would change. With the key and no `.json`, the record takes the time in seconds as its sequence, which is above any count of releases, and the command says so.

The folder `orivon-release/` is at the root of your project, where a file picker shows it. It is never part of the site, and where the project has a `.gitignore`, `release` adds it there. An update is the same command again.

This page holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)).

---

[All docs](../README.md#documentation) · For a node of your own: [Publishing a site](site-publishing.md)
