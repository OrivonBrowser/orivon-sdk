// What `build` says, and what the page fitting says: `fitPage` and `fitTree` make an HTML page fit the policy Orivon
// serves a registered site under (no inline script, no `on...=` attribute), and say what they could not move. A finding
// names its page, so each sentence starts with the line.
import { NOT_IN_ORIVON, atLine as at, counted, shown, sizeOf } from './shared.ts'

export const pageNotUtf8 = `is not valid UTF-8 text, so it was left as written: an inline script or an on... attribute in it ${NOT_IN_ORIVON}`
export const pageBaseOutside = (line: number, href: string): string =>
  `${at(line)}: <base href=${shown(href)}> points outside the site, so no relative address of this page can reach a file of the site: the page was left as written and ${NOT_IN_ORIVON}`
export const pageImportMap = (line: number): string =>
  `${at(line)}: an inline import map ${NOT_IN_ORIVON}: a browser reads an import map from the page only, never from a file, and the policy of a registered site refuses inline scripts, so write the addresses of the modules in full`
export const pageSpeculationRules = (line: number): string =>
  `${at(line)}: inline speculation rules ${NOT_IN_ORIVON}: the policy of a registered site refuses them`
export const pageJavascriptAddress = (line: number, element: string, attribute: string): string =>
  `${at(line)}: the ${attribute} of <${element}> is a javascript: address, which ${NOT_IN_ORIVON}: the policy of a registered site refuses it, so use an event listener`
/** An `on...=` attribute whose code does not compile as the body of a function: a browser fails it alone, when its event comes, and a file that held it would stop the handlers of the page that are code. */
export const pageHandlerNotCode = (line: number, element: string, attribute: string): string =>
  `${at(line)}: the ${attribute} of <${element}> is not code a browser can compile, so no browser runs it as it is written, and it was left where it is: fix its code, or remove the attribute`
/** An `on...=` attribute inside a `<template>` that declares a shadow root: no script copies that template, so nothing moves the attribute. */
export const pageShadowHandler = (line: number, element: string, attribute: string): string =>
  `${at(line)}: the ${attribute} of <${element}> is inside a <template> that declares a shadow root, so it stays where it is written and ${NOT_IN_ORIVON}: no script copies that template, the browser makes its content the shadow tree of the element that holds it while the page is read, and the policy of a registered site refuses the attribute there, so set the handler from a script, with addEventListener`
/** The code of a `<script>` of an inline `<svg>`: `build` moves the scripts of HTML only, and nothing else puts the text in a file. */
export const pageSvgScript = (line: number): string =>
  `${at(line)}: this <script> of an <svg> holds its code in the page, and build moves the scripts of HTML only, so it ${NOT_IN_ORIVON}: the policy of a registered site refuses it, so write the script in a file of the site and name it in the script's href`
/** A script with text inside a `<template>`: a script that copies the template makes a copy that holds it. `address` is the attribute that names a file: `src`, or `href` for a script of an `<svg>`. */
export const pageTemplateScript = (line: number, address: string): string =>
  `${at(line)}: this <script> is inside a <template>, so it stays where it is written, and in a copy of the template it ${NOT_IN_ORIVON}: the policy of a registered site refuses it, so write the script in a file of the site and name it in the script's ${address}`
/** A script whose address is a `data:` address; `attribute` is the one that holds it: `src`, `href` or `xlink:href`. */
export const pageDataScript = (line: number, attribute: string): string =>
  `${at(line)}: the ${attribute} of this <script> is a data: address, which ${NOT_IN_ORIVON}: the policy of a registered site lets in the files of the site only, so write the script in a file of the site and name that file in the ${attribute}`
/** What the page of a frame can hold that the policy of the page that holds the frame refuses, as `pageFrame` names each, and the order it names them in. */
export type FrameThing = 'script' | 'handler' | 'data script' | 'object'
const FRAME_RUNS = { script: 'a script with its text in it', handler: 'an on... attribute', 'data script': 'a script whose src is a data: address' } as const
const FRAME_RUN_ORDER = ['script', 'handler', 'data script'] as const
const FRAME_FILE = "write the frame's page in a file of the site and name it in the src, so that build fits it as any page"
const FRAME_SHOW = 'show the file in an <iframe> or an <img>'
/** `a`, `a and b`, `a, b and c`. */
const listed = (items: readonly string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`)
/**
 * An `<iframe>` whose page is written in the page that holds it, in its `srcdoc` or in a `data:` address of its `src`: that page is under the policy of the page that holds
 * it. `things` is what it holds that the policy refuses, and `inside` whether some of it is in a frame inside it. What runs is told apart from an `<object>` or an `<embed>`,
 * which shows nothing, and each has its own remedy.
 */
export const pageFrame = (line: number, where: 'srcdoc' | 'data', things: readonly FrameThing[], inside: boolean): string => {
  const runs = FRAME_RUN_ORDER.filter((thing) => things.includes(thing)).map((thing) => FRAME_RUNS[thing])
  const shows = things.includes('object')
  const holds = [...(runs.length === 0 ? [] : [`${listed(runs)}, which ${NOT_IN_ORIVON}`]), ...(shows ? ['an <object> or an <embed>, which shows nothing in Orivon, even for a file of the site'] : [])].join(', and ')
  const remedy = [...(runs.length === 0 ? [] : [FRAME_FILE]), ...(shows ? [FRAME_SHOW] : [])].join(', and ')
  return `${at(line)}: the page written in ${where === 'srcdoc' ? 'the srcdoc' : 'the data: address'} of this <iframe>${inside ? ', or of a frame inside it,' : ''} holds ${holds}, since it is under the policy of the page that holds it: ${remedy}`
}
/** An `<iframe>` whose `data:` page held `count` scripts that are files of the site now. */
export const pageFrameMoved = (line: number, count: number): string =>
  `${at(line)}: the ${count === 1 ? 'script' : `${String(count)} scripts`} of the page written in the data: address of this <iframe> ${count === 1 ? 'was moved into a file' : 'were moved into files'} of the site: the frame holds that page in its srcdoc now, sandboxed without allow-same-origin, so it still has no origin`
/** An `<object>` with a `data` or an `<embed>` with a `src`: the policy refuses every one, the site's own files included. */
export const pageObject = (line: number): string =>
  `${at(line)}: this <object> shows nothing in Orivon, and what is written between its tags is shown in its place: the policy of a registered site refuses every <object> and <embed>, the site's own files too, so show the file in an <iframe> or an <img>`
export const pageEmbed = (line: number): string =>
  `${at(line)}: this <embed> shows nothing in Orivon: the policy of a registered site refuses every <object> and <embed>, the site's own files too, so show the file in an <iframe> or an <img>`
/** An `on...=` attribute of `<body>` or `<html>` that the page's text gives no place, and the element that holds it. */
export interface LateHandler {
  /** `body` or `html`. */
  element: string
  /** The attribute's name, such as `onload`. */
  attribute: string
}
/**
 * `on...=` attributes that a browser took from a later tag of the page and gave to the `<body>` or `<html>` it had made already: a second `<body>` or `<html>` tag, or a `<body>`
 * tag written behind content that had opened the body. The parser reports such an attribute with its value and no place in the text, so nothing moves it, and the policy of a
 * registered site refuses it where it stands. The finding names no line, as the attribute has none.
 */
export const pageLateHandlers = (late: readonly LateHandler[]): string => {
  const one = late.length === 1
  const them = one ? 'it' : 'them'
  const named = listed(late.map(({ attribute, element }) => `the ${attribute} of <${element}>`))
  return `${named} ${one ? 'was' : 'were'} written on a later tag of this page (a second <body> or <html> tag, or a <body> tag behind content that had opened the body), so the browser took ${them} from that tag and gave ${them} to the element it had made already, and the page's text has no place for ${them}: ${one ? 'it was' : 'they were'} not moved, and ${one ? 'it' : 'they'} ${NOT_IN_ORIVON}, since the policy of a registered site refuses an on... attribute where it stands, so write ${one ? 'it' : 'each'} on the page's first <body> tag, or <html> tag, ahead of any content`
}
/** An `on...=` attribute the page writes more than once for one element, and the line of the first, the one a browser keeps. */
export interface RepeatedHandler {
  element: string
  attribute: string
  line: number
}
/**
 * `on...=` attributes that the page writes more than once for one element: twice on one tag, or again on a later `<body>` or `<html>` tag. A browser keeps the first and drops the
 * rest, so a build that moved the first and left the text of the next would make the built page read the next as the attribute. The first stays where it is written, which a browser
 * reads as it reads the page, and the policy of a registered site refuses it there.
 */
export const pageRepeatedHandlers = (repeated: readonly RepeatedHandler[]): string => {
  const one = repeated.length === 1
  const named = listed(repeated.map(({ attribute, element, line }) => `the ${attribute} of <${element}> on ${at(line)}`))
  return `${named} ${one ? 'is' : 'are'} written more than once for the same element, on one tag or again on a later <body> or <html> tag: a browser keeps the first and drops the rest, so ${one ? 'it was' : 'they were'} not moved, since the next one would then be the one a browser reads, and ${one ? 'it' : 'they'} ${NOT_IN_ORIVON}, since the policy of a registered site refuses an on... attribute where it stands: remove the others, and build then moves ${one ? 'it' : 'each'}`
}
/**
 * An inline script whose tag writes more than once an attribute that moving the script takes off its tag (`async` and `defer` of a classic script, `integrity` and `nonce` of either).
 * A browser keeps the first copy of each, so a move that took the first off and left the next would make the tag of the moved script read the next: a `defer` that delays a script that
 * ran in place, an `integrity` hash that is not the file's. The script stays in its page as written, which the policy of a registered site refuses.
 */
export const pageRepeatedScriptAttributes = (line: number, attributes: readonly string[]): string => {
  const one = attributes.length === 1
  return `${at(line)}: ${listed(attributes.map((attribute) => `the ${attribute}`))} of this <script> ${one ? 'is' : 'are'} written more than once on its tag: a browser keeps the first copy and drops the rest, so the script was not moved, since moving it takes the first copy off its tag, and the next would then be the one a browser reads, and it ${NOT_IN_ORIVON}, since the policy of a registered site refuses an inline script: remove the other copies, and build then moves it`
}
export const pageUnclosedScript = (line: number): string =>
  `${at(line)}: this <script> is never closed, so no browser runs it and it was left as written: close it with </script>`
export const pageManifestLinkElsewhere = (line: number, href: string): string =>
  `${at(line)}: the orivon-manifest link names ${shown(href)}, which does not resolve to the .well-known/orivon.json at the root of this site, so Orivon would not find the manifest from this page: point it there, or remove it and let the link be written`
export const pageCurrentScript = (line: number): string =>
  `${at(line)}: this script reads document.currentScript: it still names the script element, which now has a src and no text`
export const pageImportMeta = (line: number): string =>
  `${at(line)}: this script reads import.meta: import.meta.url now names the file the script was moved to, not the page`
/** The early file: what `build` made of the `on...=` attributes of a page. `count` is the attributes moved. */
export const pageEarlyMoved = (count: number, file: string): string =>
  `${String(count)} on... attribute${count === 1 ? ' was' : 's were'} moved into ${file}, which sets ${count === 1 ? "it as the element's event handler" : 'them as the event handlers of their elements'} as the page is read, before its next script runs, and on a copy a script puts in the page when that script ends: this, event, the result and this.onload = null work; the attribute's scope (document, the form, the element as bare names) does not, and the attribute is gone (getAttribute and a selector on it find none, removeAttribute takes nothing off); an onorivon attribute in HTML a script puts in the page runs this page's handler of that value, so HTML the site did not write goes through a sanitizer first`
/** How many of the attributes the early file holds were inside a `<template>`: what a copy of the template does with them. */
export const pageTemplateRows = (count: number): string =>
  `${String(count)} of the moved on... attributes ${count === 1 ? 'is' : 'are'} inside a <template>: a copy that a script puts in the page runs ${count === 1 ? 'it' : 'them'}, and a copy put inside a shadow tree runs ${count === 1 ? 'it' : 'them'} only for an event that leaves an open tree`
export const pageMetaPolicyPatched = (line: number): string =>
  `${at(line)}: the script-src of this meta policy had no 'self', which would refuse the files the scripts were moved to, so 'self' was added`
export const pageMetaPolicyStrictDynamic = (line: number): string =>
  `${at(line)}: the script-src of this meta policy has 'strict-dynamic', which ignores 'self', so the files the scripts were moved to are refused by it: remove the policy from the page`
export const pageMetaPolicyUnpatched = (line: number): string =>
  `${at(line)}: the script-src of this meta policy has no 'self' and could not be edited where it is written, so the files the scripts were moved to are refused by it: add 'self' to it`
export const pageMetaPolicyVisitor = (line: number, directives: readonly string[], shows: readonly string[]): string =>
  `${at(line)}: the ${directives.join(' and the ')} of this meta policy ${directives.length === 1 ? 'has' : 'have'} no 'self', so the visitor page placed in this page shows ${shows.join(' and ')}: the policy was left as written, add 'self' to ${directives.length === 1 ? 'it' : 'each'}`
/** The page loads the script that the text placed would load: placing it again would run it twice. */
export const pageVisitorTwice = (line: number, script: string): string =>
  `${at(line)}: this page already loads ${script}, the script of the visitor page, so placing the visitor page in it again would run it twice: take its tags out of the page, or set gate to "off" in orivon.json`
/** The finding is about the file that holds the name; nothing is written, so no page refers to a file that is not its own. */
export const pageFileTaken = 'has other content, and fitting the pages of this site would write a file of this name: nothing was written; rename this file'

// `orivon-sdk build`: each sentence that follows a file name (`problem dist: ...`) says what is wrong with that file, and the others stand alone.
export const buildNone = (site: string): string => `orivon.json has no build, so ${shown(site)} is the site as it is and there is nothing to build: orivon-sdk hash declares it`
export const buildRunning = (command: string): string => `> ${command}`
export const buildCommandFailed = (command: string, status: number): string => `build.command ${shown(command)} exited with ${String(status)}, so nothing was copied: fix what it printed above, then run orivon-sdk build again`
export const buildCommandSignal = (command: string, signal: string): string => `build.command ${shown(command)} was ended by ${signal}, so nothing was copied: run orivon-sdk build again`
export const buildCommandNotStarted = (command: string, reason: string): string => `build.command ${shown(command)} could not be started: ${reason}`
export const buildNoOutput = 'is not a folder, so the build command wrote nothing there: set build.output in orivon.json to the folder it writes'
export const buildNoOutputNoRun = 'is not a folder, and --no-run runs no command: build the site first, or run orivon-sdk build without --no-run'
export const buildNoEntry = (entry: string): string => `holds no ${shown(entry)}, the entry page the manifest names: set entry in orivon.json, or build.output to the folder the build writes`
export const buildManifestReplaced = 'was replaced by the manifest orivon-sdk build composes from orivon.json at the root of the project: a copy in a folder the build reads from, such as public/, is never read'
export const buildCopied = (output: string, site: string, files: number): string => `Copied ${output} to ${site}: ${counted(files, 'file')}`
/** The finding is about the output folder: its `.gz` and `.br` copies of files it also holds are not shipped. */
export const buildPrecompressedTwins = (files: number): string =>
  `${counted(files, 'pre-compressed file')} (.gz, .br) left out, each beside its plain file, which is shipped: a gateway hands a file back as it is, never inflated`
/** The finding is about a `.gz` or `.br` file with no plain file beside it, which is shipped; `plain` is the name of the file it would be a copy of. */
export const buildPrecompressedAlone = (plain: string): string =>
  `kept as it is, with no ${shown(plain)} beside it: a gateway hands a file back as it is, so a page that fetches it gets compressed bytes (ship ${shown(plain)} for a page that reads text)`
/** The finding is about the output folder: the source maps it holds are not shipped, and the key that ships them. */
export const buildSourceMapsLeftOut = (maps: number, bytes: number): string =>
  `${counted(maps, 'source map')} (${sizeOf(bytes)}) left out, a script that names one works without it and keeps the line that names it: set keepSourceMaps to true in orivon.json to ship them`
export const buildNoPages = 'The output holds no HTML page, so no page was prepared'
export const buildAllFit = (pages: number): string => `${pages === 1 ? 'The page already fits' : `All ${String(pages)} pages already fit`}, with the link to the manifest written`
export const buildPrepared = (pages: number, scripts: number, handlers: number): string => {
  const moved = [
    ...(scripts === 0 ? [] : [`inline scripts moved into ${counted(scripts, 'file')}`]),
    ...(handlers === 0 ? [] : [`on... attributes moved into ${counted(handlers, 'file')}`])
  ]
  return `Prepared ${counted(pages, 'page')}: ${moved.length === 0 ? 'nothing to move, the link to the manifest written' : moved.join(' and ')}`
}

// What `build` says of the visitor page it places in each page, and of a folder it would write it in that already holds something else.
export const buildVisitor = (pages: number, mode: string): string => `Visitor page on ${counted(pages, 'page')} (mode ${mode}): a browser that is not Orivon is told what this site needs`
/** The finding is about the output's `orivon-gate` folder, which `build` writes the visitor page into and never over a file of the developer's. */
export const buildVisitorTaken = 'has other content than the visitor page, which orivon-sdk build writes into a folder of this name in the site and never over a file of yours: rename this folder, or set gate to "off" in orivon.json to place no visitor page'

// What a command that reads the built site says when the site was not built from this project as it stands. The file is the record `build` writes.
export const buildFirst = 'is missing, so nothing says the out folder was built from this project as it stands: run orivon-sdk build first'
export const buildRecordUnreadable = (reason: string): string => `is not a record orivon-sdk build wrote (${reason}): run orivon-sdk build again`
export const buildUnfinished = 'says the last orivon-sdk build put the out folder in place and did not finish: run orivon-sdk build again'
/** The finding is about the out folder, which `build` removes to put the built site in its place: it removes only a folder a build made. */
export const buildSiteNotBuilt = (record: string): string => `holds files and no orivon-sdk build made it (${record} does not name it): build replaces this folder with the built site, so move it away or remove it, or name another out in orivon.json`
export const buildManifestSource = 'manifest from orivon.json, package.json and the plugins (another version of orivon-sdk changes it too)'
export const buildOutputFolder = (name: string): string => `build output ${name}`
export const buildGateMode = 'gate mode in orivon.json'
export const buildGateAddress = 'gate address in orivon.json'
export const buildGateMount = 'gate mount in orivon.json'
export const buildGateFiles = 'visitor page files of orivon-site'
export const buildGateText = 'gate title or description in orivon.json'
export const buildGatePictures = 'gate icon or background picture'
export const visitorPictureLarge = (key: string, bytes: number): string =>
  `${key} is ${(bytes / 1024 / 1024).toFixed(1)} MiB, more than 1 MiB: every visitor whose browser is not Orivon downloads it before the visitor page is whole, so a smaller picture shows sooner`
export const buildChanged = (what: readonly string[]): string => `the ${what.join(' and the ')} changed since orivon-sdk build made the out folder: run orivon-sdk build again`
