# Security

## Reporting

Report a vulnerability through a private security advisory on this repository's GitHub page. Please
do not open a public issue for an unfixed vulnerability, and do not send one by email: the advisory
form is the one channel this repository reads for it.

A vulnerability in the Orivon browser itself belongs in the browser's own security policy, not here.

## What this repository is, in security terms

This repository's tools read a folder the developer points them at, hash it, pack it and write
files beside it. The command line has no code yet, so today the exposed surface is the repository's
guards, which read files under one directory and run nothing.

What the repository does about leaks of its own: `npm run check:no-secrets` refuses a provider
token, a private key block, a wallet key or a seed phrase in any text file, and
`npm run check:public-words` refuses a word that names something not public in the published pages.
