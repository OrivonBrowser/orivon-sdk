# Publishing with one command

For a developer with a site who wants it online: the two ways `release` publishes it, and where the key of its address lives.

| | `release github-ipns` | `release ipns` |
|---|---|---|
| The key | A key kept online by GitHub | A key that stays on this computer |
| For | Most projects: one on GitHub that makes releases | Who wants the key on no server, and releases by hand |
| Where the key lives | A secret of your GitHub repository, and a copy in `~/.orivon/ipns` | `~/.orivon/ipns` alone |
| Each later release | A GitHub release: its package is made by itself | Run the command, then upload the file |
| Who can change the site | Whoever holds the copy, and whoever can change the repository's workflows | Whoever holds the key file |

Both build the site when the project has a build, declare and pack it as `build` and `pack` do, sign an IPNS record for the new CID and write `orivon-release/<name>-<date>.orivon-console.zip`. Both stop wherever `check` or `pack` would stop.

## A key kept online by GitHub

```
npx orivon-sdk release github-ipns
```

The project is in a git repository whose `origin` is on GitHub (or `--repo owner/name` names it), with one `orivon.json`. The command says what will happen and asks before a key goes online: No unless you say yes. `--yes` answers it; with no terminal and no `--yes` it ends with 2 and makes and sends nothing. Then it:

1. makes the project's key, or takes the one it has, and sends it with GitHub's command line, [`gh`](https://cli.github.com), as the secret `ORIVON_IPNS_KEY`;
2. writes `.github/workflows/orivon.yml` at the root of the repository, the file of [orivon-publish](https://github.com/OrivonBrowser/orivon-publish) as it is. One that is there and differs is left;
3. writes the `.zip`, to upload now.

Commit `orivon.json` and the workflow, and push. Run again, it gives a fresh `.zip`, sends no key and changes neither file.

When `gh` is missing, is not logged in or may not write secrets there, the workflow and the `.zip` are still written, the command ends with 1 and says what to paste into GitHub, and from which file.

A repository that has published through the workflow without a key of yours keeps the one it made, in the draft release `orivon-signing-key`. The command sends no other one there, since another key is another address, and stops when it cannot read the releases.

The workflow is a few lines that call `publish.yml` of orivon-publish by the tag `v1`. Its owner can move that tag, and what it then holds signs with your key. To keep to code you have read, copy [`publish.yml`](https://github.com/OrivonBrowser/orivon-publish/blob/v1/.github/workflows/publish.yml) into `.github/workflows/` and write `uses: ./.github/workflows/publish.yml`, or put a commit's full hash in place of `@v1`.

For an app of somebody else, `release github-ipns --pull-request` writes the workflow alone, for a pull request. It makes no key: once the request is merged, GitHub makes one and keeps it online, in that repository.

## A key that stays on this computer

```
npx orivon-sdk release ipns
```

The first time it makes the key:

```
IPNS Key created
CID <CID> added to ipns://k51...
Package path: /path/to/project/orivon-release/<name>-<date>.orivon-console.zip

Open https://launch.orivon.eth.limo to host your package and domain for free!
```

Later runs print `IPNS Key found` in place of the first line.

## The file

Upload it at [launch.orivon.eth.limo](https://launch.orivon.eth.limo), type the name you want and confirm one transaction in your wallet: the page registers the name, points it at your IPNS name, and Orivon hosts the site for free. A later package of the same project replaces the site there with no transaction. *Provisional*: that page is not part of this repository, and no test here reaches it; what it takes (200 MiB at most) may change.

- **An IPNS name** (`k51...`) is an address that stays while the content behind it changes: each release signs a record that says which CID the name points at now. The record is good for ten years. Its sequence number is the time in seconds, or one above the last when that is greater, so a release here and one on GitHub follow each other.
- **The package** is a ZIP in the format Orivon Console writes and reads (`orivon-console/1`): the site's CAR, the signed record and a list of both. It holds no private key, so it is safe to send.
- **`orivon.json`** gets `"ipns": "k51..."`, the name and nothing more. Commit it with the project. A project with no `orivon.json` gets one that holds that alone.

## Keep the key

The copy on your computer is outside the project, so deleting the folder, `git clean` or a public repository neither loses nor leaks it: `~/.orivon/ipns/k51....key`, in the form `ipfs key export` writes (`ipfs key import` reads it), and beside it `k51....json`, which says what the last record was. `ORIVON_KEYS_DIR` names another folder.

- **Back up the key file.** Losing it means no computer can sign for the address, and GitHub shows a secret to nobody, its owner included.
- **Whoever holds it can change your site.** Treat it as a password: never commit it or send it.
- **On another computer**, copy both files first. `release` stops when the project names a key the computer does not hold, and never makes a new one in its place, since the address would change.

The folder `orivon-release/` is at the root of your project, where a file picker shows it. It is never part of the site, and where the project has a `.gitignore`, `release` adds it there.

This page holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)).

---

[All docs](../README.md#documentation) · For a node of your own: [Publishing a site](site-publishing.md)
