// `orivon-sdk release github-ipns`: publishing that GitHub does by itself. The key of the site's address is sent to the
// repository as a secret, after asking; the workflow of OrivonBrowser/orivon-publish is written at the repository's root;
// and the first package is packed and signed here as `release ipns` does it (`release.ts`). Everything that can refuse
// does so before a key is made or sent.
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import type { Parsed } from '../args.ts'
import { problem } from '../findings.ts'
import type { Io } from '../main.ts'
import { projectAt } from '../project.ts'
import type { Project } from '../project.ts'
import { gitOf, githubOf, isRepository, WORKFLOW_PATH } from '../release/github.ts'
import type { Git, Github } from '../release/github.ts'
import { keyPath, keysFolder, writeAtomic } from '../release/keys.ts'
import { PUBLISH_WORKFLOW } from '../release/publish-workflow.ts'
import * as words from '../words.ts'
import { heldKey, keyOfProject, packSite, writePackage } from './release.ts'

/** `path` from the root of the repository, with `/`. */
const fromRoot = (root: string, path: string): string => relative(root, path).split(sep).join('/')

interface Ready {
  project: Project
  shown: string
  git: Git
  /** The folder of `orivon.json` from the root, `''` when it is the root. */
  folder: string
}

/** The project and its repository, or undefined after saying what stops the command. */
function ready (parsed: Parsed, io: Io): Ready | undefined {
  const { project, findings, shown } = projectAt(io.cwd, parsed.values['config'])
  const stop = (sentence: string): undefined => { io.out(words.findingLine(problem(shown, sentence))) }
  if (project === undefined) {
    for (const finding of findings) io.out(words.findingLine(finding))
    return undefined
  }
  const git = gitOf(project.dir, io.env)
  if (git === 'no-git') return stop(words.githubNoGit)
  if (git === 'no-repository') return stop(words.githubNotRepository)
  const folder = fromRoot(realpathSync(git.root), realpathSync(project.dir))
  const file = folder === '' ? words.PROJECT_FILE : `${folder}/${words.PROJECT_FILE}`
  if (git.ignored(file)) return stop(words.githubIgnored)
  const files = [...new Set([...git.projectFiles, file])].sort()
  if (files.length > 1) return stop(words.githubManyProjects(files))
  return { project, shown, git, folder }
}

/** The template's workflow at the repository's root; one that is there and differs is left. False when none could be written. */
function writeWorkflow (io: Io, root: string): boolean {
  const path = join(root, ...WORKFLOW_PATH.split('/'))
  try {
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, PUBLISH_WORKFLOW, { flag: 'wx' })
      io.out(words.githubWorkflowWritten(path))
    } else if (readFileSync(path, 'utf8').replaceAll('\r\n', '\n') === PUBLISH_WORKFLOW) {
      io.out(words.githubWorkflowThere(path))
    } else io.out(words.githubWorkflowDiffers(path))
    return true
  } catch (error) {
    io.out(words.findingLine(problem(path, words.cannotWrite(path, (error as Error).message))))
    return false
  }
}

/** The workflow alone, for a repository of somebody else: GitHub makes the key there after the merge. */
function pullRequest (parsed: Parsed, io: Io): number {
  if (parsed.values['repo'] !== undefined) {
    io.err(words.usageError(words.unknownOption('release github-ipns --pull-request', '--repo')))
    return 2
  }
  const at = ready(parsed, io)
  if (at === undefined) return 1
  const { project, shown, git, folder } = at
  const name = project.settings.ipns
  if (project.file === null || name !== undefined) {
    io.out(words.findingLine(problem(shown, name === undefined ? words.githubNoProjectFile : words.githubPullRequestName(name))))
    return 1
  }
  if (!writeWorkflow(io, git.root)) return 1
  for (const line of words.githubPullRequest) io.out(line)
  io.out('')
  io.out(words.githubPullRequestCommit([folder === '' ? words.PROJECT_FILE : `${folder}/${words.PROJECT_FILE}`, WORKFLOW_PATH]))
  return 0
}

/** Why a new or another key must not go to `repo`: it holds one already, or what it holds cannot be read. */
function refusalOf (github: Github, repo: string, there: boolean, name: string | undefined): string | undefined {
  if (there) return name === undefined ? words.githubSecretUnnamed(repo) : undefined
  const draft = github.keyDraft(repo)
  if (draft === undefined) return undefined
  if (!Array.isArray(draft)) return words.githubReleasesUnread(repo, draft.why)
  if (name === undefined) return words.githubDraftKey(repo)
  return draft.includes(`${name}.key`) ? undefined : words.githubDraftOther(repo, name)
}

/** What is known of the repository: gh when it can be asked, whether the secret is there, and the sentence that says why none is sent. */
interface Secrets { github?: Github, there: boolean, why?: string }

function secretsOf (io: Io, repo: string): Secrets {
  const github = githubOf(io.env)
  if (github === 'missing') return { there: false, why: words.githubNoGh }
  if (github === 'logged-out') return { there: false, why: words.githubLoggedOut }
  const there = github.hasSecret(repo)
  // Secrets that cannot be read are not written either: one that is there would be overwritten, and with it a key.
  return typeof there === 'boolean' ? { github, there } : { github, there: false, why: words.githubRefused(repo, there.why) }
}

export async function runGithub (parsed: Parsed, io: Io): Promise<number> {
  if (parsed.switches.has('pull-request')) return pullRequest(parsed, io)
  const given = parsed.values['repo']
  if (given !== undefined && !isRepository(given)) {
    io.err(words.usageError(words.githubRepoWrong(given)))
    return 2
  }
  const at = ready(parsed, io)
  if (at === undefined) return 1
  const { project, shown, git } = at
  const repo = given ?? git.origin
  if (repo === undefined) {
    io.out(words.findingLine(problem(shown, words.githubNoRemote)))
    return 1
  }
  const name = project.settings.ipns
  const folder = keysFolder(io.cwd, io.env)
  if (name !== undefined && heldKey(io, name, folder, shown) === undefined) return 1
  const secrets = secretsOf(io, repo)
  const { there, github, why: unsent } = secrets
  const refused = github === undefined ? undefined : refusalOf(github, repo, there, name)
  if (refused !== undefined) {
    io.out(words.findingLine(problem(shown, refused)))
    return 1
  }
  const yes = parsed.switches.has('yes')
  if (!there && !yes && (io.ask === undefined || io.scripted === true)) {
    io.err(words.usageError(words.githubNoTerminal))
    return 2
  }

  const packed = await packSite(parsed, io, 'orivon-sdk release github-ipns')
  if (typeof packed === 'number') return packed
  if (!there) {
    for (const line of words.githubWarning(repo)) io.out(line)
    if (name !== undefined) io.out(words.githubOfflineKeyGoes(name))
    if (!yes && !/^\s*y(es)?\s*$/i.test(await io.ask?.(words.githubQuestion) ?? '')) {
      io.out(words.githubDeclined)
      return 1
    }
  }

  const held = keyOfProject(io, packed.project, folder, packed.shown)
  if (held === undefined) return 1
  io.out(held.created ? words.releaseKeyCreated : words.releaseKeyFound)
  const key = (): string => readFileSync(keyPath(folder, held.name)).toString('base64')
  const paste = join(folder, `${held.name}.secret.txt`)
  let sent = there
  if (there) {
    io.out(words.githubSecretThere(repo, held.name))
  } else if (unsent !== undefined || github === undefined) {
    io.out(unsent ?? words.githubNoGh)
  } else {
    const why = github.setSecret(repo, key())
    io.out(why === undefined ? words.githubSecretSet(repo, keyPath(folder, held.name)) : words.githubRefused(repo, why))
    sent = why === undefined
  }
  // The text to paste is a second copy of the key: it is there only while the secret is not.
  if (sent) rmSync(paste, { force: true })
  else writeAtomic(paste, key())

  const workflow = writeWorkflow(io, git.root)
  const written = writePackage(io, packed, folder, held)
  if (written === undefined) return 1
  io.out(words.releaseAdded(packed.cid, held.name))
  io.out(words.releasePackage(written.path))
  io.out('')
  io.out(words.LAUNCH_LINE)
  io.out('')
  if (!sent) for (const line of words.githubByHand(repo, paste)) io.out(line)
  const within = (file: string): string => (at.folder === '' ? file : `${at.folder}/${file}`)
  io.out(words.githubCommit([within(words.PROJECT_FILE), ...(written.ignored.length > 0 ? [within('.gitignore')] : []), ...(workflow ? [WORKFLOW_PATH] : [])]))
  if (at.folder !== '' && project.packageJson !== null && !existsSync(join(git.root, 'package.json'))) io.out(words.githubInstall(at.folder))
  return sent && workflow ? 0 : 1
}
