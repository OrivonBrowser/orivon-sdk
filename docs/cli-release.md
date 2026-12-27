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
orivon-sdk release ipns [--config <path>]
```

> build and pack the site, sign it under the project's IPNS name and write the one file to upload

- **Writes:** `orivon-release/<name>-<date>.orivon-console.zip`, and what `build` or `hash` writes. The first run makes the IPNS key in `~/.orivon/ipns` (`ORIVON_KEYS_DIR` names another folder) and writes `ipns` into `orivon.json`. It adds `orivon-release/` to a `.gitignore` the project has.
- **Exit 1:** what stops `build` or `pack`, or a project whose `ipns` names a key this computer does not hold.
- **Exit 2:** a target other than `ipns`, or none.
- **Keep the key file:** [site-release.md](site-release.md#keep-the-key).

---

[All docs](../README.md#documentation) · [The command line](cli.md)
