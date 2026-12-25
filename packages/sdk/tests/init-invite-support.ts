// What `init` writes for the visitor page of a project that has no title, description or icon of its own, which the specs of `init` expect
// beside what each is about: the gate of orivon.json, the two pictures and the line it prints.
import * as words from '../src/words.ts'

export const VISITOR_LINE = 'To open it you need a browser that supports its advanced capabilities.'
export const INVITE_FOLDER = '.orivon/visitor-page'
/** The two pictures of a project with no icon of its own: the visitor page's own, as init copies them. */
export const INVITE_FILES = [`${INVITE_FOLDER}/background.svg`, `${INVITE_FOLDER}/icon.svg`]
/** The lines of .gitignore that ignore the working folder but the visitor page's pictures. */
export const STATE_IGNORE = '.orivon/*\n!.orivon/visitor-page/\n'

/** The gate init writes for a project titled `title`, with `description` and no icon of its own unless given. */
export const invited = (title: string, description = VISITOR_LINE, icon = `${INVITE_FOLDER}/icon.svg`): Record<string, string> =>
  ({ title, description, icon, background: `${INVITE_FOLDER}/background.svg` })

/** The line init prints once it wrote the four and the two pictures. */
export const INVITE_LINE = words.initVisitorInvite(['title', 'description', 'icon', 'background'], INVITE_FOLDER, false)

/** `project`, an orivon.json init wrote, without the gate it adds for the visitor page; throws where that gate does not hold the four. */
export function withoutInvite<T extends Record<string, unknown>> (project: T): Omit<T, 'gate'> {
  const { gate, ...rest } = project
  const keys = typeof gate === 'object' && gate !== null ? Object.keys(gate) : []
  if (!['title', 'description', 'icon', 'background'].every((key) => keys.includes(key))) throw new Error(`orivon.json has no gate with the four of the visitor page: ${JSON.stringify(gate)}`)
  return rest
}

/** The text of an orivon.json init wrote, as it would read without the gate it adds for the visitor page. */
export const textWithoutInvite = (text: string): string => `${JSON.stringify(withoutInvite(JSON.parse(text) as Record<string, unknown>), null, 2)}\n`
