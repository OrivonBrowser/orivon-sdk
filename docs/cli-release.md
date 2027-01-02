# The command line: publishing

For a developer or a script that publishes a site or packs a bundle: `pack` and `release`, beside the commands in [cli.md](cli.md).

## `pack`

```
orivon-sdk pack [--kubo] [--config <path>]
```

> write the site folder as a CAR file and print its CID and pkg-hash

- **Writes:** `.orivon/<package>-<version>.car` and `.orivon/pack.json`. It prints the CID and the package hash.
- **`--kubo`:** also asks Kubo for the CID.
- **Exit 1:** `hash --check` would fail, `check` finds a problem in the project (the line says to run it), or Kubo computes another CID (nothing is written).

## `release`

```
orivon-sdk release github-ipns [--yes] [--repo <owner/name>] [--pull-request] [--config <path>]
```

> set up publishing by GitHub, with a key kept online by GitHub, and write the first file to upload

- **Writes:** what `release ipns` writes, `.github/workflows/orivon.yml` at the root of the git repository, and the secret `ORIVON_IPNS_KEY` of the GitHub repository, through `gh`. With `--pull-request`, the workflow alone.
- **`--yes`:** answers the question that puts the key online. **`--repo`:** the repository, when `origin` is not it.
- **Exit 1:** No to the question; what stops `release ipns`; no git repository or GitHub remote; more than one `orivon.json`; a secret there while `ipns` is not; a signing key of the workflow for another name, or releases that cannot be read; or a secret that could not be sent, with the workflow and the `.zip` written.
- **Exit 2:** no terminal to ask in and no `--yes`, or a `--repo` that is not `owner/name`.

```
orivon-sdk release ipns [--config <path>]
```

> build and pack the site, sign it under the project's IPNS name and write the one file to upload

- **Writes:** `orivon-release/<name>-<date>.orivon-console.zip`, and what `build` or `hash` writes. The first run makes the IPNS key in `~/.orivon/ipns` (`ORIVON_KEYS_DIR` names another folder) and writes `ipns` into `orivon.json`. It adds `orivon-release/` to a `.gitignore` the project has.
- **Exit 1:** what stops `build` or `pack`, or a project whose `ipns` names a key this computer does not hold.
- **Exit 2:** a target other than the two, or none.
- **Keep the key file:** [site-release.md](site-release.md#keep-the-key).

---

[All docs](../README.md#documentation) · [The command line](cli.md)
