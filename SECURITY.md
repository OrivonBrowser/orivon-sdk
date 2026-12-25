# Security

## Reporting

Report a vulnerability through a private security advisory on this repository's GitHub page. Please
do not open a public issue for an unfixed vulnerability, and do not send one by email: the advisory
form is the one channel this repository reads for it.

A vulnerability in the Orivon browser itself belongs in the browser's own security policy, not here.

## What this repository is, in security terms

This repository's tools read a folder the developer points them at, hash it, pack it and write
files beside it. The command line starts two programs: `orivon-sdk build` runs the command written
as `build.command` in the project's `orivon.json`, as written and with the developer's rights,
so run it only in a project whose `orivon.json` you trust as you trust its `package.json`
scripts; and `pack --kubo` runs `ipfs` from the PATH. Reading `gate` in `orivon.json`, the command
line also runs one script of its own package, `gate/core.js` of `orivon-site`, in a `node:vm` realm that holds a
fake document and nothing else, to ask which address and mount the visitor page would take. The repository's guards
read files under one directory and run nothing.

The command line makes one request of its own: a package installed from npm, with a person at the terminal and outside
CI, asks `https://registry.npmjs.org` for the `latest` version of `orivon-sdk` at most once a day, sending nothing about
the developer or the project, and keeps the answer in the user's cache folder. It prints that answer only when it is a
plain version, so the registry cannot write a control sequence to the terminal. A clone never asks, and
`ORIVON_SDK_NO_UPDATE_CHECK` turns it off ([docs/versioning.md](docs/versioning.md#updating-the-sdk)).

What the repository does about leaks of its own: `npm run check:no-secrets` refuses a provider
token, a private key block, a wallet key or a seed phrase in any text file.
