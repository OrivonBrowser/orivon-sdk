# Publishing an integration

For an agent that prepares an integration for the Orivon Store, this page says what can be done in the project and what only the person can do, and what to hand over.

It holds for this SDK version and the Store reader it carries. The long form is [`docs/publishing.md`](https://github.com/Sp3rick/orivon-sdk/blob/main/docs/publishing.md).

## What the agent does

1. Make `check`, `test` and `hash --check` pass ([testing.md](testing.md)).
2. Fill `listing` in `orivon-sdk.json` with what the person gives: `title`, `description`, `git`, `license`, `changelog`, `picture`, `screenshots`. Never invent a repository address, a license or a picture. Ask for what is missing.
3. Raise `version` in the manifest for any change since the last listing; run `hash`.
4. Run `orivon-sdk pack`, then `orivon-sdk listing`. `listing` says whether the Store's own reader accepts the draft; when it refuses, it names the field. Fix the field, not the reader.
5. Tell the person to commit, tag `v<version>` and push the tag, because the draft's `reproduce` line checks that tag out.

## What only the person does

- A public git host and the push of the tag.
- An Orivon ID name (`<label>.v<N>.orivonid.eth`), and a wallet that owns it.
- Becoming a publisher: one `approve` of the fee and one `register`, in the Store's publish page, each a transaction the person signs.
- Choosing where the listing lives (IPNS on their node, Swarm, or EthFS), and keeping the bundle reachable.

Never sign, never ask for a key or a seed, never state a fee: the publish page reads the fee from the contract and shows it. Never write a Store address of your own: this SDK version states no public URL for the Store.

## What to hand over

Say, in plain words:

- the CID and `pkg-hash` that `pack` printed, and the path of `out/listing.draft.json`;
- that the bundle must stay pinned where it can be fetched, or the Store hides the listing;
- that a Web3 Score provider rates a bundle by its hash, so every new version needs a new verdict, and an unrated integration is held at Level 2 ([`docs/getting-judged.md`](https://github.com/Sp3rick/orivon-sdk/blob/main/docs/getting-judged.md));
- that `reproduce` works once the SDK version it names is on npm, and the tag is pushed.

## Do not

- Edit `out/` by hand: it is rewritten by `pack`.
- Paste a draft that `listing` refused, or one made from a different state of the folder: `pack.json` carries the state, and `listing` fails when it differs.
- Promise a Web3 Score level, a listing date or a Store approval: none is the agent's to give.
