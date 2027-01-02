# Publishing a site

For an agent whose developer has a built site and wants an address another person can open: what `pack` writes, what only the developer can do, and what never to write for them.

This page holds for the Orivon this SDK version is synced to, and part of it is *provisional*, as `docs/site-publishing.md` of your clone of the SDK is. A first visit by the address was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes: the CAR file `pack` wrote, given to a test gateway on one computer, opened in a development build of Orivon (not the commit this SDK is synced to) at `ipfs://<CID>` with the install question, each page, and the bundle hash and the CID in what Orivon recorded. Not held: no test and no measurement has opened that file from a pinning service or a node of your own, or by a name, so those are described from what each part does. What would settle it: pin the file, open `ipfs://<CID>` in Orivon on another computer, then point a name at it and open the name.

## What you do

For a site the developer wants online, there are two commands. Both build, check and pack, sign an IPNS record and write `orivon-release/<name>-<date>.orivon-console.zip`, which the developer uploads at `https://launch.orivon.eth.limo`. `npx orivon-sdk release github-ipns` is the usual one: a key kept online by GitHub, and each GitHub release then makes its own package. It asks before the key goes online, so tell the developer that and let them answer; never add `--yes` for them. `npx orivon-sdk release ipns` keeps a key that stays on this computer. Tell them to back up the key file in `~/.orivon/ipns` (whoever holds it can change the site, and without it the address can never be updated). Never copy that key into the project, a repository or a message. The rest of this section is for a node or a pinning service of their own.

Run `orivon-sdk build` (a project with no build runs `orivon-sdk hash`), `orivon-sdk check` and `orivon-sdk pack`. `pack` refuses a folder `hash` has not declared as it stands, and a project `check` finds a problem in. It writes `.orivon/<id>-<version>.car` and `.orivon/pack.json`, and prints the `car` line, `CID <CID>` and `pkg-hash sha256:<64 hex>`. The same folder gives the same file and the same CID, and a changed byte gives another bundle hash and another CID. Read the CID from that output and copy it: never type one.

The Store lists integrations, not sites, so `orivon-sdk listing` has nothing to draft for a site. A Web3site is published as the folder `pack` writes, at the `ipfs://` address of the CID it prints.

## What only the developer does

- **Keep it reachable.** The SDK sends the file nowhere, and nothing in Orivon keeps a copy. To pin the CID is to ask a node to keep a copy and serve it for as long as the site should open: a pinning service that takes CAR uploads, or a node of their own that imports the file and stays on.
- **Give it a name.** A CID names one build, and a name that moves gives people one address that outlasts builds: an ENS name whose `contenthash` record is set to `ipfs://<CID>` (a transaction the developer signs), or an IPNS key they point at the CID. The SDK sets neither, and you set neither for them.
- **Settle `gate.address`.** On an ordinary domain a visitor outside Orivon can only be offered "Open in Orivon" when the project names the address, as `"gate": { "address": "mysite.eth" }`: a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name. An `https://` address, or a path after the name, makes the project file refused.

**Name it with a name, not a CID**: the address is written into every page, so it is part of the bundle: change it and `build` makes another bundle, and `check`, `hash` and `pack` ask for a new build. The CID of a build cannot be written into the build it names.

## An update

1. Change the site and raise `version` in `orivon.json`: the CAR file's name carries it.
2. Run `build` (or `hash`), `check` and `pack`: a new bundle hash, a new CID, a new file.
3. Pin the new file, then move the name: the ENS record is set again (a transaction the developer signs), or the IPNS key is published to the new CID.

A `gate.address` that is a name stays the same in every build. What a person who installed the old build is shown when the name moves is not described anywhere: no test and no measurement of this SDK shows it, so say so when asked.

The long form: `docs/site-publishing.md`.
