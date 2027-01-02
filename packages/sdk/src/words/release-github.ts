// What `release github-ipns` asks and prints.
import { shown } from './shared.ts'

const SECRET = 'ORIVON_IPNS_KEY'
const listed = (items: readonly string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`)

export const githubNoGit = 'release github-ipns needs git, and there is no git on the PATH'
export const githubNotRepository = 'is in no git repository, and GitHub publishes from one: run git init and add the GitHub repository as origin'
export const githubNoRemote = 'is in a repository with no GitHub remote named origin: add one, or name the repository with --repo owner/name'
export const githubRepoWrong = (given: string): string => `--repo takes owner/name, as GitHub writes a repository; got ${shown(given)}`
export const githubNoProjectFile = 'there is no orivon.json, and the workflow builds from one: run orivon-sdk init first'
export const githubIgnored = 'is ignored by git, so the workflow would never see it: take it out of .gitignore'
export const githubManyProjects = (files: readonly string[]): string => `the workflow takes one orivon.json in a repository and stops at more, and this one has: ${files.join(', ')}`
export const githubPullRequestName = (name: string): string =>
  `names ipns://${name}, whose key the other repository does not hold, so its workflow would stop: take ipns out of orivon.json`
export const githubSecretUnnamed = (repo: string): string =>
  `names no IPNS name, and ${repo} already has the secret ${SECRET}: write the name that key is for as ipns, or delete the secret on GitHub. Nothing was made or sent, since a new key would be a new address`
export const githubDraftKey = (repo: string): string =>
  `names no IPNS name, and ${repo} already keeps a signing key that its workflow made, in the draft release orivon-signing-key: write that name as ipns. Nothing was made or sent, since a new key would be a new address`

export const githubDraftOther = (repo: string, name: string): string =>
  `names ipns://${name}, and ${repo} keeps the key of another name, which its workflow made, in the draft release orivon-signing-key: write the name of that key file as ipns. Nothing was sent, since another key would be another address`
export const githubReleasesUnread = (repo: string, why: string): string =>
  `names a key that may not go to ${repo}: its releases cannot be read${why === '' ? '' : ` (${why})`}, so nothing says whether it keeps a key already. Nothing was made or sent`

export const githubNoTerminal = 'release github-ipns puts a key online and asks first, and there is no terminal to ask in: add --yes to answer it. No key was made and nothing was sent'
export const githubWarning = (repo: string): readonly string[] => [
  "This puts the key of your site's address ONLINE.",
  `GitHub keeps it as the secret ${SECRET} of ${repo}, and the workflows there sign each release with it.`,
  `Whoever can change the workflows of ${repo} can use it.`,
  'The workflow calls code of OrivonBrowser/orivon-publish by a tag that its owner can move, and that code gets the key too (docs/site-release.md says how to keep to code you have read).',
  'To keep a key that stays on this computer, use orivon-sdk release ipns instead.'
]
export const githubOfflineKeyGoes = (name: string): string => `The key this project already has, of ipns://${name}, is the one that goes online.`
export const githubQuestion = 'Put the key online, on GitHub? [y/N] '
export const githubDeclined = 'No key was made and nothing was sent.'

export const githubSecretSet = (repo: string, path: string): string =>
  `Secret ${SECRET} set in ${repo}: the key is now ONLINE, kept by GitHub. The copy in ${path} stays on this computer and is the only one that can be read back: GitHub shows a secret to nobody, its owner included.`
export const githubSecretThere = (repo: string, name: string): string =>
  `Secret ${SECRET} is in ${repo} already: left as it is. Nobody can read it back, so it was not compared with the key of ipns://${name}.`
export const githubNoGh = "GitHub's command line, gh, is not installed (https://cli.github.com): the key was not sent, and the setup is not finished."
export const githubLoggedOut = "GitHub's command line, gh, is not logged in to github.com (gh auth login): the key was not sent, and the setup is not finished."
export const githubRefused = (repo: string, why: string): string =>
  `gh may not write the secrets of ${repo}${why === '' ? '' : ` (${why})`}: the key was not sent, and the setup is not finished.`

export const githubWorkflowWritten = (path: string): string => `Workflow written: ${path}`
export const githubWorkflowThere = (path: string): string => `Workflow there already: ${path}`
export const githubWorkflowDiffers = (path: string): string =>
  `Workflow left as it is: ${path} differs from the template's (https://github.com/OrivonBrowser/orivon-publish). It has to pass the secret ${SECRET} on, as the template's does.`

export const githubByHand = (repo: string, file: string): readonly string[] => [
  "Send the key by hand, which puts your site's key ONLINE:",
  `  1. Open https://github.com/${repo}/settings/secrets/actions/new`,
  `  2. Name: ${SECRET}`,
  `  3. Secret: the text of ${file} (readable by you alone). Delete that file afterwards.`,
  'A repository that has already published this way keeps a key, in the draft release orivon-signing-key: it must not get another, which would be another address.'
]
export const githubCommit = (files: readonly string[]): string =>
  `Left to do: commit ${listed(files)}, and push. From then on each GitHub release makes its own package, with no command.`
export const githubInstall = (folder: string): string =>
  `The workflow installs packages at the root of the repository, which has no package.json: for the ones in ${folder}, add a with: block under uses: in the workflow, holding install: cd ${folder} && npm ci`
export const githubPullRequest: readonly string[] = [
  'No key was made and nothing was signed here, so there is no .zip yet.',
  'Once your pull request is merged, GitHub makes a key at the first release it builds, and that key is kept ONLINE, in that repository, by GitHub, in a draft release that those who can write there see. Every release then gets its own package.'
]
export const githubPullRequestCommit = (files: readonly string[]): string => `Left to do: commit ${listed(files)}, and open the pull request.`
