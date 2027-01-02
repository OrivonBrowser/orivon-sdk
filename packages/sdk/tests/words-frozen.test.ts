// A sentence a developer reads is not edited by moving it: the help text and a few long messages, each written out in
// full, so a change to a file under src/words/ that alters one shows here as a changed sentence and nowhere else.
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'

const HELP = [
  'usage: orivon-sdk <command> [options]',
  '',
  '  init <dir> --template <name> [--<question> <answer>]... [--yes]                                write a new project from a template, hashed and ready to check; each question has a flag, --yes asks nothing',
  '  init [--build <command>] [--output <folder>] [--dev <command>] [--dev-url <address>] [--yes]   add Orivon to the project in this folder: detect its framework and write orivon.json',
  '  init [--framework <name>] [--lang <ts|js>] [--yes]                                             in a folder that holds no project, write a new Web3site from a framework template and install it',
  '  init --desktop [--framework <name>] [--lang <ts|js>] [--dry-run] [--yes]                       add a desktop app to the Web3site in this folder, or write a new Web3site with one; --dry-run names what it would write and writes nothing',
  '  build [--no-run] [--full] [--config <path>]                                                    run the project\'s build command, copy its output to <out>, fit its pages and declare the bundle; --no-run builds from an output already there',
  '  check [--target <commit|version>] [--score-hints] [--config <path>]                            read the manifest the way the browser does and say what it refuses',
  '  doctor [--config <path>]                                                                       check this computer and this project folder',
  '  hash [--check] [--config <path>]                                                               write assets[], the hash of each module and the ddoc from the site folder; --check writes nothing and fails when any is stale',
  '  pack [--kubo] [--config <path>]                                                                write the site folder as a CAR file and print its CID and pkg-hash',
  '  release github-ipns [--yes] [--repo <owner/name>] [--pull-request] [--config <path>]           set up publishing by GitHub, with a key kept online by GitHub, and write the first file to upload',
  '  release ipns [--config <path>]                                                                 build and pack the site, sign it under the project\'s IPNS name and write the one file to upload',
  '  listing [--interactions-id <n>] [--config <path>]                                              write the Store listing draft for the packed bundle and say whether the Store\'s reader accepts it',
  '  test [--live] [--code <CODE>] [--entry <id>] [--config <path>]                                 run the official vectors of each code a page integration declares, through the browser\'s own host and runner',
  '  start [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]                            keep the hash fresh and say where to load the folder in Orivon, or proxy your dev server',
  '  dev [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]                              the older name for start',
  '  linux <setup|libs|env|pkg-config|data|record|native> [...]                                     the compiler, C library and libraries for a build of one\'s own of a Linux program',
  '  preview [--port <n>] [--quiet] [--config <path>]                                               serve the site folder on 127.0.0.1 and answer each path the way Orivon answers an installed site',
  '',
  '  --version, -v                                                                                  print the SDK version and the Orivon it is synced to',
  '',
  'exit codes: 0 nothing found, 1 problems found, 2 the command line was wrong'
].join('\n')

describe('the sentences the command line prints', () => {
  it('prints the help text as it always read', () => {
    expect(words.HELP).toBe(HELP)
  })

  it('words the long messages of check, pack and listing as they always read', () => {
    expect(words.namespaceEngineFirst('integrations[0].namespace', '.box')).toBe('integrations[0].namespace ".box" is a name that the internet\'s DNS answers: the browser puts a resolver of it below its own engine row, where it is never asked until the person moves it above')
    expect(words.feedStale('integrations[0]', 'ipfs://bafyold', 1, [{ path: 'feed.json', cid: 'bafynew' }])).toBe('integrations[0].feed is "ipfs://bafyold", and feed.json, the feed file of this folder, is ipfs://bafynew, as ipfs add --cid-version 1 prints it: set feed to the one you publish, then run orivon-sdk hash')
    expect(words.listingReproduce('https://github.com/acme/names.git', '1.2.3', 'names', '0.0.0', 'bafycid', 'sha256:ab')).toBe('git clone --branch v1.2.3 https://github.com/acme/names.git names && cd names && npx orivon-cli@0.0.0 hash && npx orivon-cli@0.0.0 pack  # CID bafycid, pkg-hash sha256:ab')
  })

  it('words what check says of a capabilities key the browser would refuse the manifest for, and of an Orivon that records none', () => {
    expect(words.capabilityKeyUnknown('capabilities.net.https.connectt', ['connect'], 'the targeted Orivon at d5f674039 (no release)')).toBe('capabilities.net.https.connectt is not a key the targeted Orivon at d5f674039 (no release) reads there (it reads "connect"): it refuses the whole manifest')
    expect(words.capabilityKeyUnknown('capabilities.secrets.all', [], 'the targeted Orivon 0.1.0')).toBe('capabilities.secrets.all is not a key the targeted Orivon 0.1.0 reads there (it reads none): it refuses the whole manifest')
    expect(words.capabilityKeysNotRecorded('the targeted Orivon 0.1.0')).toBe('capabilities: the targeted Orivon 0.1.0 was synced before the keys it reads inside capabilities were recorded, so none is checked: check against a later Orivon with --target')
  })

  it('words what check says of the pages of a site that will not run in Orivon, for a folder as written and for one a build wrote, as it always will', () => {
    expect(words.pageInlineScript(5, 'run()', false)).toBe("line 5: this inline script, \"run()\", will not run in Orivon: a registered site's pages run scripts from the site's own files only, and a script written in the page is not one: move it into a file of the site and load it with <script src>")
    expect(words.pageInlineScript(5, 'run()', true)).toBe("line 5: this inline script, \"run()\", will not run in Orivon: a registered site's pages run scripts from the site's own files only, and orivon-sdk build moves it into a file of the site, so this folder was changed after the build: run orivon-sdk build again")
    expect(words.pageHandlerAttribute(8, 'button', 'onclick', false)).toBe("line 8: the onclick attribute of <button> will not run in Orivon: a registered site's pages run scripts from the site's own files only, and a handler written in the page is not one: attach it from a file of the site with addEventListener(\"click\", ...)")
    expect(words.pageHandlerAttribute(8, 'button', 'onclick', true)).toBe("line 8: the onclick attribute of <button> will not run in Orivon: a registered site's pages run scripts from the site's own files only, and orivon-sdk build moves it into a file of the site, so this folder was changed after the build: run orivon-sdk build again")
    expect(words.pageRemoteScript(7, 'https://cdn.example/lib.js')).toBe("line 7: this script is loaded from another host, \"https://cdn.example/lib.js\", so it will not run in Orivon: a registered site's pages run scripts from the site's own files only: save the file in the site and load it from there")
    expect(words.pageNoManifestLink('<link rel="orivon-manifest" href="../.well-known/orivon.json">')).toBe("has no <link rel=\"orivon-manifest\" href=\"../.well-known/orivon.json\">: Orivon reads a site's manifest only after it sees that link in a page, so when a visitor opens the site at this page it is an ordinary web page and nothing the manifest declares is asked for: add the link to the <head>")
    expect(words.pageMore(27)).toBe('and 27 more of this kind on this page')
    expect(words.pagesNoManifestLinkMore(1)).toBe('and 1 more page with no orivon-manifest link')
    expect(words.pagesNoManifestLinkMore(12)).toBe('and 12 more pages with no orivon-manifest link')
    expect(words.pagePolicyNotRecorded('the targeted Orivon 0.1.0')).toBe('pages: the targeted Orivon 0.1.0 was synced before the script sources it serves a site\'s pages with were recorded, so no page is checked for a script that will not run in Orivon: check against a later Orivon with --target')
  })

  it('words the closing line of check and the steps of dev as they always read', () => {
    expect(words.closing(true)).toBe('The browser\'s install plan runs more checks: turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder..., to see its verdict.')
    expect(words.devFromSource('names', 'site')).toEqual([
      '1. Clone https://github.com/OrivonBrowser/orivon-mvp and run npm ci there.',
      '2. In a clone of https://github.com/OrivonBrowser/orivon-ports, save the recipe as apps/names/recipe.json, copy site to apps/names/site/ (a copy, never a link: the ports tool writes into that folder), and run: node src/cli.ts run names',
      '3. In the Orivon clone, start the browser with ORIVON_ETH_NAMES_FILE set to the out/names.json of the ports clone, run npm run dev, and open names.eth.',
      '4. After an edit, copy site to apps/names/site/ again and run the command of step 2 again.'
    ])
  })

  it('words the three lines init prints of a framework\'s settings as they always will: what writes a static site, the one sentence of addresses, and the routing', () => {
    expect(words.initStaticLine('set output: \'export\' in next.config.*')).toBe('For a static site: set output: \'export\' in next.config.*.')
    expect(words.initAddressesLine(words.ADDRESSES_FROM_ROOT)).toBe('Addresses: Orivon, a name and a subdomain gateway serve a site at the root of an address, where addresses written from the root (/assets/app.js) find their files at every depth; to open the site under a path such as a gateway\'s /ipfs/<cid>/ as well, see section Opening under a path of docs/site-frameworks.md of the SDK.')
    expect(words.initRoutingLine('each page is its own HTML file')).toBe('Routing: each page is its own HTML file.')
    expect(words.initRepeatableLine('set generateBuildId in next.config.*')).toBe('Repeatable builds: set generateBuildId in next.config.*.')
    expect(words.initUnconfirmed('Angular')).toBe('What is said above of Angular itself is not confirmed against the current documentation of Angular: check it there before you rely on it.')
  })

  it('words what check says of a site that works in some places only, as it always will', () => {
    const fromRoot = 'the site opens at the root of an address, as it does in Orivon, under a name and at a subdomain gateway, and not under a path such as a gateway\'s /ipfs/<cid>/ (section Opening under a path of docs/site-frameworks.md of the SDK says what opening it there takes)'
    const multiPage = 'each page is its own HTML file; the Orivon this SDK is synced to answers a folder of an installed site with its own index.html (/about/ answers about/index.html, and /about moves to /about/), which no release of Orivon does yet: a release answers an address with no file extension with the entry page, so until one has the rule reach the other pages by client-side navigation, or open the site by ipfs:// or a name, which serve a folder\'s index.html'
    expect(words.reachFromRoot('/a.png', 7)).toBe(`this site writes its addresses from the root, the first, "/a.png", on line 7: ${fromRoot}`)
    expect(words.reachFromRootBase('/', 5)).toBe(`this site writes its addresses from the root, the first, <base href="/">, on line 5: ${fromRoot}`)
    expect(words.reachEntryRelative('./assets/app.js', 9)).toBe('the entry page loads its own scripts or style sheets by relative addresses, the first, "./assets/app.js", on line 9: an address of more than one part with no file of its own, such as /inbox/42, is answered with this page, which then asks for those files below that address (/inbox/assets/app.js) and gets none, so they do not load there; written from the root (/assets/app.js) they load at every depth (section Addresses of scripts and style sheets of docs/site-routing.md of the SDK)')
    const nothingTells = 'the entry page loads no script or style sheet of its own through a tag or an @import, so the addresses build wrote into it (the two script tags that name orivon-gate/, the link to the manifest, the files its inline scripts moved into) are relative: an address of more than one part with no file of its own, such as /inbox/42, is answered with this page, which then asks for those files below that address (/inbox/orivon-gate/core.js) and gets none, so they do not load there; <base href="/"> as the first thing in <head> says the site stands at the root of its address, and build then writes them from the root (section Addresses of scripts and style sheets of docs/site-routing.md of the SDK)'
    expect(words.reachEntryNothingTells).toBe(nothingTells)
    expect(words.reachEntryNothingTellsAt(0)).toBe(nothingTells)
    expect(words.reachEntryNothingTellsAt(1)).toBe(nothingTells.replace('more than one part', 'more than 2 parts').replace('/inbox/42', '/inbox/a/42'))
    expect(words.reachEntryNothingTellsAt(3)).toBe(nothingTells.replace('more than one part', 'more than 4 parts').replace('/inbox/42', '/inbox/a/a/a/42'))
    expect(words.reachPages(2, ['about/index.html', 'docs/index.html'])).toBe(`2 pages stand in folders (about/index.html, docs/index.html): ${multiPage}`)
    expect(words.reachPages(5, ['a/index.html', 'b/index.html', 'c/index.html'])).toBe(`5 pages stand in folders (a/index.html, b/index.html, c/index.html, and 2 more): ${multiPage}`)
    expect(words.reachOtherHost(['netlify.toml', 'CNAME'])).toBe('netlify.toml, CNAME are written for another host: nothing in Orivon or on IPFS reads them, so a redirect, a header or a rewrite written there does not happen')
    expect(words.reachRedirects).toBe('_redirects is not read by Orivon, which answers an address with no file by itself; the specification of the file says a gateway that serves the site at a subdomain or a name reads it and one that serves it under a path does not, so a rule there, such as /* /index.html 200, decides what a visitor in another browser gets for an address with no file (section Deep links in another browser of docs/site-publishing.md of the SDK)')
    expect(words.reachTwins(2, 'app.js.gz')).toBe('2 files are a .gz or .br copy of a file beside them (the first, app.js.gz): nothing serves them, and they count toward the bundle\'s size')
    expect(words.reachSourceMaps(300, 1000, 64 * 1024 * 1024)).toBe('source maps (.map files) are 300 of the 1000 bytes of this bundle, more than a quarter: every visitor who installs the site downloads them, and one file may hold 64 MiB at most')
    expect(words.reachUndeclaredServer('cdn.example.com:443', 9)).toBe('line 9: loads from the server cdn.example.com:443, which capabilities.net.https.connect of the manifest does not declare: Orivon refuses a request to a server the manifest does not declare, so it does not load; add "cdn.example.com:443" to it')
    expect(words.reachNeverFromServer('fonts.example.net:443', 4, 'style sheet')).toBe('line 4: a style sheet loads from the server fonts.example.net:443, and Orivon serves an installed site\'s scripts, style sheets and frames from its own files only, whatever capabilities.net declares: it will not load, so put the file in the site folder')
    expect(words.reachMoreServers(3)).toBe('3 more servers are named in the pages and style sheets of this site, and the same rules hold for them')
    expect(words.reachScriptHosts(['api.example.com', 'live.example.com'], 2)).toBe('scripts of this site hold addresses at the start of a string (api.example.com, live.example.com, and 2 more) and the manifest declares no net: Orivon refuses a fetch to a server the manifest does not declare, so declare each server the site fetches from in capabilities.net.https.connect; a host the site never fetches from needs nothing')
  })

  it('words what check says of a page that loads a file the site folder does not hold, as it always will', () => {
    const answers = 'an installed site answers only the files it holds, so'
    const read = 'a relative address is read from the folder of its page, or from the one its <base href> names'
    expect(words.reachMissingFile(7, './_next/static/chunks/main.js', 'about/_next/static/chunks/main.js', 'script')).toBe(
      `line 7: this page loads "./_next/static/chunks/main.js", which is "about/_next/static/chunks/main.js" in the site folder, and no such file is there: ${answers} the script will not load and nothing it does will happen; ${read}`
    )
    expect(words.reachMissingFile(4, 'theme.css', 'docs/theme.css', 'style sheet')).toBe(
      `line 4: this page loads "theme.css", which is "docs/theme.css" in the site folder, and no such file is there: ${answers} the style sheet will not load and the page will show without its styles; ${read}`
    )
    expect(words.reachMissingFile(2, '../../x.js', undefined, 'script')).toBe(
      `line 2: this page loads "../../x.js", which is outside the site, and no file of the site is there: ${answers} the script will not load and nothing it does will happen; ${read}`
    )
    expect(words.reachMissingMorePages(1)).toBe('and 1 more page loads a file the site folder does not hold')
    expect(words.reachMissingMorePages(197)).toBe('and 197 more pages load files the site folder does not hold')
  })

  it('words what the commands say of a project that is a Web3site, and of an id that names no package, as they always will', () => {
    expect(words.testNoIntegrations).toBe('this project has no integration to test: its manifest declares none')
    expect(words.testNoUsableIntegrations).toBe('the manifest declares integrations and none of them has an id to test: run orivon-sdk check')
    expect(words.siteSummary([], 0, 0)).toBe('the manifest, the files and the capability keys checked · 0 problems, 0 warnings')
    expect(words.siteSummary(['ETH_0_1', 'IPFS_0_1'], 1, 2)).toBe('the manifest, the files and the capability keys checked · ETH_0_1, IPFS_0_1 · 1 problem, 2 warnings')
    expect(words.SITE_CLOSING).toBe('The browser\'s install plan runs more checks when the site is added in Orivon.')
    expect(words.listingNoIntegrations).toBe('the Store lists integrations and this manifest declares none: a Web3site is published as the folder orivon-sdk pack writes, at the ipfs:// address of the CID it prints')
    expect(words.devSiteFolder('site', 4780)).toBe('this Web3site has no integration to load: serve site from this computer with any static file server, for instance python3 -m http.server 4780 --bind 127.0.0.1 --directory site, and open http://127.0.0.1:4780/ in Orivon, which asks once and lets the page use what its manifest declares until Orivon closes')
    expect(words.idLength(256, 255)).toBe('id must be 1-255 characters, got 256')
    expect(words.ID_UNSAFE).toBe('id contains an unsafe character (a control code, bidi override or zero-width character)')
    expect(words.ID_BLANK).toBe('id must contain a non-whitespace character')
    expect(words.idSurrogate('a\ud800')).toBe('id contains an unpaired UTF-16 surrogate: "a\\ud800"')
    expect(words.doctorRuntimeSame('site/vendor/orivon-integration.js')).toBe('site/vendor/orivon-integration.js is the SDK\'s own copy')
    expect(words.doctorRuntimeDiffers('dist/vendor/orivon-integration.js')).toBe('dist/vendor/orivon-integration.js differs from the SDK\'s own copy: copy it again')
  })

  it('words what the page fitting says of a page, line by line, as it always will', () => {
    expect(words.pageNotUtf8).toBe('is not valid UTF-8 text, so it was left as written: an inline script or an on... attribute in it will not run in Orivon')
    expect(words.pageBaseOutside(3, 'https://cdn.example.com/')).toBe('line 3: <base href="https://cdn.example.com/"> points outside the site, so no relative address of this page can reach a file of the site: the page was left as written and will not run in Orivon')
    expect(words.pageImportMap(2)).toBe('line 2: an inline import map will not run in Orivon: a browser reads an import map from the page only, never from a file, and the policy of a registered site refuses inline scripts, so write the addresses of the modules in full')
    expect(words.pageSpeculationRules(4)).toBe('line 4: inline speculation rules will not run in Orivon: the policy of a registered site refuses them')
    expect(words.pageJavascriptAddress(5, 'a', 'href')).toBe('line 5: the href of <a> is a javascript: address, which will not run in Orivon: the policy of a registered site refuses it, so use an event listener')
    expect(words.pageHandlerNotCode(5, 'button', 'onclick')).toBe('line 5: the onclick of <button> is not code a browser can compile, so no browser runs it as it is written, and it was left where it is: fix its code, or remove the attribute')
    expect(words.pageShadowHandler(4, 'button', 'onclick')).toBe('line 4: the onclick of <button> is inside a <template> that declares a shadow root, so it stays where it is written and will not run in Orivon: no script copies that template, the browser makes its content the shadow tree of the element that holds it while the page is read, and the policy of a registered site refuses the attribute there, so set the handler from a script, with addEventListener')
    expect(words.pageLateHandlers([{ element: 'body', attribute: 'onload' }])).toBe("the onload of <body> was written on a later tag of this page (a second <body> or <html> tag, or a <body> tag behind content that had opened the body), so the browser took it from that tag and gave it to the element it had made already, and the page's text has no place for it: it was not moved, and it will not run in Orivon, since the policy of a registered site refuses an on... attribute where it stands, so write it on the page's first <body> tag, or <html> tag, ahead of any content")
    expect(words.pageLateHandlers([{ element: 'html', attribute: 'onclick' }, { element: 'body', attribute: 'onload' }])).toBe("the onclick of <html> and the onload of <body> were written on a later tag of this page (a second <body> or <html> tag, or a <body> tag behind content that had opened the body), so the browser took them from that tag and gave them to the element it had made already, and the page's text has no place for them: they were not moved, and they will not run in Orivon, since the policy of a registered site refuses an on... attribute where it stands, so write each on the page's first <body> tag, or <html> tag, ahead of any content")
    expect(words.pageSvgScript(4)).toBe('line 4: this <script> of an <svg> holds its code in the page, and build moves the scripts of HTML only, so it will not run in Orivon: the policy of a registered site refuses it, so write the script in a file of the site and name it in the script\'s href')
    expect(words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 12 }])).toBe("the onclick of <button> on line 12 is written more than once for the same element, on one tag or again on a later <body> or <html> tag: a browser keeps the first and drops the rest, so it was not moved, since the next one would then be the one a browser reads, and it will not run in Orivon, since the policy of a registered site refuses an on... attribute where it stands: remove the others, and build then moves it")
    expect(words.pageRepeatedHandlers([{ element: 'body', attribute: 'onload', line: 3 }, { element: 'input', attribute: 'onchange', line: 9 }])).toBe("the onload of <body> on line 3 and the onchange of <input> on line 9 are written more than once for the same element, on one tag or again on a later <body> or <html> tag: a browser keeps the first and drops the rest, so they were not moved, since the next one would then be the one a browser reads, and they will not run in Orivon, since the policy of a registered site refuses an on... attribute where it stands: remove the others, and build then moves each")
    expect(words.pageRepeatedScriptAttributes(8, ['defer'])).toBe('line 8: the defer of this <script> is written more than once on its tag: a browser keeps the first copy and drops the rest, so the script was not moved, since moving it takes the first copy off its tag, and the next would then be the one a browser reads, and it will not run in Orivon, since the policy of a registered site refuses an inline script: remove the other copies, and build then moves it')
    expect(words.pageRepeatedScriptAttributes(3, ['async', 'integrity'])).toBe('line 3: the async and the integrity of this <script> are written more than once on its tag: a browser keeps the first copy and drops the rest, so the script was not moved, since moving it takes the first copy off its tag, and the next would then be the one a browser reads, and it will not run in Orivon, since the policy of a registered site refuses an inline script: remove the other copies, and build then moves it')
    expect(words.pageTemplateScript(4, 'src')).toBe('line 4: this <script> is inside a <template>, so it stays where it is written, and in a copy of the template it will not run in Orivon: the policy of a registered site refuses it, so write the script in a file of the site and name it in the script\'s src')
    expect(words.pageTemplateScript(4, 'href')).toBe('line 4: this <script> is inside a <template>, so it stays where it is written, and in a copy of the template it will not run in Orivon: the policy of a registered site refuses it, so write the script in a file of the site and name it in the script\'s href')
    expect(words.pageDataScript(4, 'src')).toBe('line 4: the src of this <script> is a data: address, which will not run in Orivon: the policy of a registered site lets in the files of the site only, so write the script in a file of the site and name that file in the src')
    expect(words.pageDataScript(4, 'xlink:href')).toBe('line 4: the xlink:href of this <script> is a data: address, which will not run in Orivon: the policy of a registered site lets in the files of the site only, so write the script in a file of the site and name that file in the xlink:href')
    expect(words.pageFrame(4, 'srcdoc', ['script'], false)).toBe('line 4: the page written in the srcdoc of this <iframe> holds a script with its text in it, which will not run in Orivon, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page')
    expect(words.pageFrame(4, 'srcdoc', ['handler'], false)).toBe('line 4: the page written in the srcdoc of this <iframe> holds an on... attribute, which will not run in Orivon, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page')
    expect(words.pageFrame(4, 'srcdoc', ['script', 'handler'], false)).toBe('line 4: the page written in the srcdoc of this <iframe> holds a script with its text in it and an on... attribute, which will not run in Orivon, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page')
    expect(words.pageFrame(4, 'data', ['script'], false)).toBe('line 4: the page written in the data: address of this <iframe> holds a script with its text in it, which will not run in Orivon, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page')
    expect(words.pageFrame(4, 'srcdoc', ['handler'], true)).toBe('line 4: the page written in the srcdoc of this <iframe>, or of a frame inside it, holds an on... attribute, which will not run in Orivon, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page')
    expect(words.pageFrame(4, 'srcdoc', ['script', 'handler', 'data script'], false)).toBe('line 4: the page written in the srcdoc of this <iframe> holds a script with its text in it, an on... attribute and a script whose src is a data: address, which will not run in Orivon, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page')
    expect(words.pageFrame(4, 'srcdoc', ['object'], false)).toBe('line 4: the page written in the srcdoc of this <iframe> holds an <object> or an <embed>, which shows nothing in Orivon, even for a file of the site, since it is under the policy of the page that holds it: show the file in an <iframe> or an <img>')
    expect(words.pageFrame(4, 'data', ['data script', 'object'], true)).toBe('line 4: the page written in the data: address of this <iframe>, or of a frame inside it, holds a script whose src is a data: address, which will not run in Orivon, and an <object> or an <embed>, which shows nothing in Orivon, even for a file of the site, since it is under the policy of the page that holds it: write the frame\'s page in a file of the site and name it in the src, so that build fits it as any page, and show the file in an <iframe> or an <img>')
    expect(words.pageObject(4)).toBe('line 4: this <object> shows nothing in Orivon, and what is written between its tags is shown in its place: the policy of a registered site refuses every <object> and <embed>, the site\'s own files too, so show the file in an <iframe> or an <img>')
    expect(words.pageEmbed(4)).toBe('line 4: this <embed> shows nothing in Orivon: the policy of a registered site refuses every <object> and <embed>, the site\'s own files too, so show the file in an <iframe> or an <img>')
    expect(words.pageUnclosedScript(6)).toBe('line 6: this <script> is never closed, so no browser runs it and it was left as written: close it with </script>')
    expect(words.pageManifestLinkElsewhere(7, '/other.json')).toBe('line 7: the orivon-manifest link names "/other.json", which does not resolve to the .well-known/orivon.json at the root of this site, so Orivon would not find the manifest from this page: point it there, or remove it and let the link be written')
    expect(words.pageCurrentScript(8)).toBe('line 8: this script reads document.currentScript: it still names the script element, which now has a src and no text')
    expect(words.pageImportMeta(9)).toBe('line 9: this script reads import.meta: import.meta.url now names the file the script was moved to, not the page')
    expect(words.pageEarlyMoved(1, 'index.early.x.js')).toBe('1 on... attribute was moved into index.early.x.js, which sets it as the element\'s event handler as the page is read, before its next script runs, and on a copy a script puts in the page when that script ends: this, event, the result and this.onload = null work; the attribute\'s scope (document, the form, the element as bare names) does not, and the attribute is gone (getAttribute and a selector on it find none, removeAttribute takes nothing off); an onorivon attribute in HTML a script puts in the page runs this page\'s handler of that value, so HTML the site did not write goes through a sanitizer first')
    expect(words.pageEarlyMoved(2, 'index.early.x.js')).toBe('2 on... attributes were moved into index.early.x.js, which sets them as the event handlers of their elements as the page is read, before its next script runs, and on a copy a script puts in the page when that script ends: this, event, the result and this.onload = null work; the attribute\'s scope (document, the form, the element as bare names) does not, and the attribute is gone (getAttribute and a selector on it find none, removeAttribute takes nothing off); an onorivon attribute in HTML a script puts in the page runs this page\'s handler of that value, so HTML the site did not write goes through a sanitizer first')
    expect(words.pageTemplateRows(1)).toBe('1 of the moved on... attributes is inside a <template>: a copy that a script puts in the page runs it, and a copy put inside a shadow tree runs it only for an event that leaves an open tree')
    expect(words.pageTemplateRows(3)).toBe('3 of the moved on... attributes are inside a <template>: a copy that a script puts in the page runs them, and a copy put inside a shadow tree runs them only for an event that leaves an open tree')
    expect(words.pageMetaPolicyPatched(10)).toBe('line 10: the script-src of this meta policy had no \'self\', which would refuse the files the scripts were moved to, so \'self\' was added')
    expect(words.pageMetaPolicyStrictDynamic(11)).toBe('line 11: the script-src of this meta policy has \'strict-dynamic\', which ignores \'self\', so the files the scripts were moved to are refused by it: remove the policy from the page')
    expect(words.pageMetaPolicyUnpatched(12)).toBe('line 12: the script-src of this meta policy has no \'self\' and could not be edited where it is written, so the files the scripts were moved to are refused by it: add \'self\' to it')
    expect(words.pageFileTaken).toBe('has other content, and fitting the pages of this site would write a file of this name: nothing was written; rename this file')
  })

  it('words what the proxy to a dev server says in the log and to a browser, as it always will', () => {
    const AS_IT_CAME = 'so it was sent as it came: an inline script or an on... attribute in it will not run in Orivon'
    expect(words.devProxyNotHttp('https://localhost:5173')).toBe('the dev server at "https://localhost:5173" is not an http address, and the proxy that puts its pages under Orivon\'s policy speaks http only in this version: run the dev server without https')
    expect(words.devProxyUnreached('localhost:5173', 'ECONNREFUSED')).toBe('the dev server at localhost:5173 did not answer: ECONNREFUSED')
    expect(words.devProxyAnswers('localhost:5173')).toBe('the dev server at localhost:5173 answers again')
    expect(words.devProxyNoManifest).toBe('this project has no manifest to answer with: its orivon.json could not be read, or is refused')
    expect(words.devProxyManifestFailed('EACCES')).toBe('the manifest of this project could not be composed from orivon.json: EACCES')
    expect(words.devProxyFailed('boom')).toBe('the proxy failed on this request: boom')
    expect(words.devProxyEncodingUnknown('zstd')).toBe(`has a "zstd" compression the proxy does not decode, ${AS_IT_CAME}`)
    expect(words.devProxyDecodeFailed('gzip')).toBe(`could not be decoded from its "gzip" compression, ${AS_IT_CAME}`)
    expect(words.devProxyNotAPage).toBe(`has a control character, U+2028 or U+2029 in its address, which no page of a site has, ${AS_IT_CAME}`)
    expect(words.devProxyFitFailed('boom')).toBe(`could not be fitted (boom), ${AS_IT_CAME}`)
    const ANSWERS_ONLY = 'the proxy to the dev server answers only requests addressed to 127.0.0.1 or localhost'
    expect(words.devProxyForeignHost('evil.example:4780')).toBe(`refused a request addressed to "evil.example:4780": ${ANSWERS_ONLY}, so a page of another site whose name has been pointed at this computer cannot reach the dev server through it`)
    expect(words.devProxyNoHost).toBe(`refused a request that names no host: ${ANSWERS_ONLY}`)
    expect(words.devProxyForeignOrigin('http://evil.example')).toBe('refused a WebSocket opened from "http://evil.example": the proxy to the dev server connects a WebSocket only for a page of its own, whose origin is http:// with 127.0.0.1 or localhost and the proxy\'s own port, or for a client that sends no origin')
    expect(words.devProxyCrossSite('no-cors')).toBe('refused a request from a page of another site that was not opening a page (its fetch mode is "no-cors"): the proxy to the dev server answers a page of another site only when it opens a page, so nothing else that page sends reaches the dev server')
    expect(words.devProxyCrossSite('')).toBe('refused a request from a page of another site that was not opening a page (it names no fetch mode): the proxy to the dev server answers a page of another site only when it opens a page, so nothing else that page sends reaches the dev server')
    expect(words.devProxyTooLarge(16 * 1024 * 1024)).toBe(`is more than 16 MiB, as much of a page as the proxy holds to fit it, ${AS_IT_CAME}`)
    expect(words.devProxyUnwritable('localhost:5173', 200, 'ERR_INVALID_CHAR')).toBe('the dev server at localhost:5173 answered 200, but the proxy could not write that answer to the browser (ERR_INVALID_CHAR), so a 502 is sent in its place')
    expect(words.devProxyClosedWhileSending('localhost:5173', 'EPIPE')).toBe('the dev server at localhost:5173 closed the connection while the body of a request was being sent (EPIPE), so a 502 is sent in its place: if the dev server answered before it read the body (a 413 for a body that is too large), that answer was lost with the connection')
    expect(words.devProxyFindingsCapped(50)).toBe('the proxy has printed findings for 50 pages, so it prints no more for other pages in this run')
    expect(words.devProxyFindingsCapped(1)).toBe('the proxy has printed findings for 1 page, so it prints no more for other pages in this run')
    expect(words.devProxyKindCapped('host', 10)).toBe('the proxy has printed 10 lines about requests addressed to a name that is not a loopback one, or to none, one for each different value, so it prints no more of that kind in this run')
    expect(words.devProxyKindCapped('origin', 10)).toBe('the proxy has printed 10 lines about WebSockets opened from another origin, one for each different value, so it prints no more of that kind in this run')
    expect(words.devProxyKindCapped('mode', 10)).toBe('the proxy has printed 10 lines about requests of another site\'s page that did not open a page, one for each different value, so it prints no more of that kind in this run')
    expect(words.devProxyKindCapped('unwritable', 10)).toBe('the proxy has printed 10 lines about answers of the dev server that it could not write to the browser, one for each different value, so it prints no more of that kind in this run')
    expect(words.devProxyKindCapped('closed', 10)).toBe('the proxy has printed 10 lines about connections of the dev server that closed while the body of a request was being sent, one for each different value, so it prints no more of that kind in this run')
    expect(words.devProxyNearFindingsCapped(20)).toBe('the proxy has printed findings for 20 pages that something other than your own site\'s page or you asked for (a page on another port of this computer, a client that sends no fetch metadata), so it prints no more for those in this run')
    expect(words.devProxyReachCapped('localhost:5173', 20)).toBe('the dev server at localhost:5173 has been found not answering 20 times in this run, so the proxy prints no more about whether it answers')
    expect(words.devProxyReachCapped('localhost:5173', 1)).toBe('the dev server at localhost:5173 has been found not answering 1 time in this run, so the proxy prints no more about whether it answers')
    expect(words.devProxyNearReachCapped('localhost:5173', 20)).toBe('the dev server at localhost:5173 has been found not answering 20 times by requests other than your own site\'s page or you (a page on another port of this computer, a client that sends no fetch metadata), so the proxy prints no more about whether it answers to those in this run')
    expect(words.devProxyNearReachCapped('localhost:5173', 1)).toBe('the dev server at localhost:5173 has been found not answering 1 time by requests other than your own site\'s page or you (a page on another port of this computer, a client that sends no fetch metadata), so the proxy prints no more about whether it answers to those in this run')
    expect(words.devProxyPageFindingsCapped('/blog/post', 20, 100)).toBe('/blog/post has 100 more findings than the 20 the proxy prints for a page, so it prints no more for that page in this run')
    expect(words.devProxyPageFindingsCapped('/blog/post', 20, 1)).toBe('/blog/post has 1 more finding than the 20 the proxy prints for a page, so it prints no more for that page in this run')
    expect(words.requestTarget('/about/')).toBe('/about/')
    expect(words.requestTarget(`/${'a'.repeat(120)}`)).toBe(`/${'a'.repeat(99)}...(121 chars)`)
    expect(words.requestTarget('/a\u0000\u00e9 b')).toBe('/a<U+0000><U+00E9> b')
  })

  it('words what start says of a start the project writes, by what serves the project without it', () => {
    expect(words.startOwnCommand('app')).toEqual([
      "If that crashes, try removing 'start' from orivon.json and keeping only 'build': it might just be that the start script is not compatible with orivon-sdk.",
      "Alternatively, create or use a 'start' script compatible with Orivon: one that only serves the page, without opening Electron."
    ])
    expect(words.startOwnCommand('site')).toEqual([
      "If that crashes, try removing 'start' from orivon.json and keeping only 'build': it might just be that the start script is not compatible with orivon-sdk.",
      "Alternatively, create or use a 'start' script compatible with Orivon: one that only serves the site."
    ])
    expect(words.startOwnCommand('app-no-build')[0]).toContain("removing 'start' from orivon.json and writing 'build' instead, the command that builds the page:")
    expect(words.startOwnCommand('framework')[0]).toContain("removing 'start' from orivon.json: it might")
  })

  it('words what dev says in a project with a build, and what stops it, as it always will', () => {
    expect(words.devStarting('vite')).toBe('Starting your dev server: vite')
    expect(words.devAnswersAt('http://localhost:5173')).toBe('Your dev server answers at http://localhost:5173')
    expect(words.devStops(true)).toBe('Ctrl+C stops this proxy and your dev server.')
    expect(words.devStops(false)).toBe('Ctrl+C stops this proxy and leaves your dev server running.')
    expect(words.devWaiting('http://localhost:5173')).toBe('Still waiting for a dev server at http://localhost:5173: start.url in orivon.json names that address, so your dev server must answer there, or start.url must name where it does. Ctrl+C stops.')
    expect(words.devWaitingForCommand('vite', 'http://localhost:5173')).toBe('Still waiting for start.command "vite" to listen at http://localhost:5173: it is still running, and a first start can take a while. If it serves at another address, set start.url in orivon.json to that address. Ctrl+C stops.')
    expect(words.devServerEnded(3)).toBe('Your dev server exited with 3, so the proxy is closed.')
    expect(words.devServerSignalled('SIGKILL')).toBe('Your dev server was ended by SIGKILL, so the proxy is closed.')
    expect(words.devNoDevSection).toBe('orivon.json has a build and no start: add start.command, the command that starts your dev server, and start.url, the address it answers at (orivon-sdk init writes both for the framework it detects); orivon-sdk build and then orivon-sdk preview need no dev server')
    expect(words.devPortInUse(4780)).toBe('port 4780 on 127.0.0.1 is in use, so nothing was started: stop what holds it, or set port in orivon.json to another (Orivon keeps a site\'s grant for its address, so a changed port asks again)')
    expect(words.devAddressTaken('http://localhost:5173')).toBe('something already answers at http://localhost:5173, so nothing was started: stop it, or run orivon-sdk dev --no-run when it is your own dev server (a dev server started now would move to another port, and the proxy would serve what already answers there as your site)')
    expect(words.devListenFailed(4780, 'EACCES')).toBe('cannot listen on 127.0.0.1:4780: EACCES')
    expect(words.devServerNotStarted('vite', 'spawn /bin/sh ENOENT')).toBe('start.command "vite" could not be started: spawn /bin/sh ENOENT')
    expect(words.devServerEndedFirst('vite', 3, 'http://localhost:5173')).toBe('start.command "vite" exited with 3 before anything answered at http://localhost:5173: fix what it printed above, then run orivon-sdk dev again')
    expect(words.devServerSignalledFirst('vite', 'SIGKILL', 'http://localhost:5173')).toBe('start.command "vite" was ended by SIGKILL before anything answered at http://localhost:5173: run orivon-sdk dev again')
    expect(words.devFlagWithBuild('--recipe')).toBe('--recipe is for a project with no build, whose folder dev loads in Orivon: a project with a build runs its dev server instead')
    expect(words.devFlagNeedsBuild('--no-run')).toBe('--no-run is for a project with a build, whose dev server dev starts: this project has none')
  })

  it('words what preview says to a request addressed to another name, as it always will', () => {
    const ANSWERS_ONLY = 'preview answers only requests addressed to 127.0.0.1 or localhost'
    expect(words.previewForeignHost('evil.example:4781')).toBe(`refused a request addressed to "evil.example:4781": ${ANSWERS_ONLY}, so a page of another site whose name has been pointed at this computer cannot read a site that is not published yet through it`)
    expect(words.previewNoHost).toBe(`refused a request that names no host: ${ANSWERS_ONLY}`)
    expect(words.previewCrossSite('no-cors')).toBe('refused a request from a page of another site that was not opening a page (its fetch mode is "no-cors"): preview answers a page of another site only when it opens a page, so nothing else that page sends reaches a site that is not published yet')
    expect(words.previewCrossSite('')).toBe('refused a request from a page of another site that was not opening a page (it names no fetch mode): preview answers a page of another site only when it opens a page, so nothing else that page sends reaches a site that is not published yet')
  })

  it('words what build says and what the commands that read its site say of a stale tree, as it always will', () => {
    expect(words.buildNone('site')).toBe('orivon.json has no build, so "site" is the site as it is and there is nothing to build: orivon-sdk hash declares it')
    expect(words.buildRunning('vite build')).toBe('> vite build')
    expect(words.buildCommandFailed('vite build', 3)).toBe('build.command "vite build" exited with 3, so nothing was copied: fix what it printed above, then run orivon-sdk build again')
    expect(words.buildCommandSignal('vite build', 'SIGKILL')).toBe('build.command "vite build" was ended by SIGKILL, so nothing was copied: run orivon-sdk build again')
    expect(words.buildCommandNotStarted('vite build', 'spawn /bin/sh ENOENT')).toBe('build.command "vite build" could not be started: spawn /bin/sh ENOENT')
    expect(words.buildNoOutput).toBe('is not a folder, so the build command wrote nothing there: set build.output in orivon.json to the folder it writes')
    expect(words.buildNoOutputNoRun).toBe('is not a folder, and --no-run runs no command: build the site first, or run orivon-sdk build without --no-run')
    expect(words.buildNoEntry('index.html')).toBe('holds no "index.html", the entry page the manifest names: set entry in orivon.json, or build.output to the folder the build writes')
    expect(words.projectAssets).toBe('has assets, which orivon-sdk hash writes from the files of the site: remove assets from orivon.json')
    expect(words.buildManifestReplaced).toBe('was replaced by the manifest orivon-sdk build composes from orivon.json at the root of the project: a copy in a folder the build reads from, such as public/, is never read')
    expect(words.buildCopied('build', 'dist', 14)).toBe('Copied build to dist: 14 files')
    expect(words.buildCopied('dist', 'dist', 1)).toBe('Copied dist to dist: 1 file')
    expect(words.buildNoPages).toBe('The output holds no HTML page, so no page was prepared')
    expect(words.buildAllFit(1)).toBe('The page already fits, with the link to the manifest written')
    expect(words.buildAllFit(4)).toBe('All 4 pages already fit, with the link to the manifest written')
    expect(words.buildPrepared(1, 2, 0)).toBe('Prepared 1 page: inline scripts moved into 2 files')
    expect(words.buildPrepared(3, 1, 1)).toBe('Prepared 3 pages: inline scripts moved into 1 file and on... attributes moved into 1 file')
    expect(words.buildPrepared(2, 0, 0)).toBe('Prepared 2 pages: nothing to move, the link to the manifest written')
    expect(words.buildFirst).toBe('is missing, so nothing says the out folder was built from this project as it stands: run orivon-sdk build first')
    expect(words.buildRecordUnreadable('it is not JSON')).toBe('is not a record orivon-sdk build wrote (it is not JSON): run orivon-sdk build again')
    expect(words.buildUnfinished).toBe('says the last orivon-sdk build put the out folder in place and did not finish: run orivon-sdk build again')
    expect(words.buildSiteNotBuilt('.orivon/build.json')).toBe('holds files and no orivon-sdk build made it (.orivon/build.json does not name it): build replaces this folder with the built site, so move it away or remove it, or name another out in orivon.json')
    expect(words.buildChanged([words.buildOutputFolder('dist')])).toBe('the build output dist changed since orivon-sdk build made the out folder: run orivon-sdk build again')
    expect(words.projectOutInOutput('dist/pack', 'dist')).toBe('out "dist/pack" is inside build.output "dist": the built site would be written into the folder it is built from, so set out to a folder beside the output')
  })

  it('words what build says of the visitor page, and what the project file and check say of it, as it always will', () => {
    expect(words.buildVisitor(3, 'page')).toBe('Visitor page on 3 pages (mode page): a browser that is not Orivon is told what this site needs')
    expect(words.buildVisitor(1, 'card')).toBe('Visitor page on 1 page (mode card): a browser that is not Orivon is told what this site needs')
    expect(words.buildVisitorTaken).toBe('has other content than the visitor page, which orivon-sdk build writes into a folder of this name in the site and never over a file of yours: rename this folder, or set gate to "off" in orivon.json to place no visitor page')
    expect(words.pageVisitorTwice(3, 'orivon-gate/gate.js')).toBe('line 3: this page already loads orivon-gate/gate.js, the script of the visitor page, so placing the visitor page in it again would run it twice: take its tags out of the page, or set gate to "off" in orivon.json')
    expect(words.pageMetaPolicyVisitor(4, ['style-src'], ['unstyled'])).toBe('line 4: the style-src of this meta policy has no \'self\', so the visitor page placed in this page shows unstyled: the policy was left as written, add \'self\' to it')
    expect(words.buildChanged([words.buildGateMode, words.buildGateAddress, words.buildGateMount, words.buildGateFiles])).toBe('the gate mode in orivon.json and the gate address in orivon.json and the gate mount in orivon.json and the visitor page files of orivon-site changed since orivon-sdk build made the out folder: run orivon-sdk build again')
    expect(words.projectGateAddress('mysite.com')).toBe('gate.address must be a .eth name, ipfs://<name> or ipns://<name>, with nothing after the name, since the visitor page hands it to Orivon: got "mysite.com"')
    expect(words.projectGateMount('repo')).toBe('gate.mount must be the path the site is served under on an ordinary host: it starts with "/" and holds no "?" or "#", such as "/repo", got "repo"')
    expect(words.projectGateUnchecked('ENOENT')).toBe('gate.address and gate.mount cannot be checked, since the visitor page\'s script could not be read from orivon-site: ENOENT')
    expect(words.reachVisitorNoAddress).toBe('gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon: write one in orivon.json, as "gate": { "address": "mysite.eth" }, with the .eth name or the ipfs:// or ipns:// address the site is published at (a visitor on a gateway or an .eth gateway needs none)')
    expect(words.pageNoVisitor('<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script>')).toBe('has no visitor page: a visitor whose browser is not Orivon is shown this page as it is, and a Web3site cannot work there: put <script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script> in its <head>, ahead of its first script or style sheet, the text of orivon-gate/noscript.html first in its <body>, and the seven files of the gate/ folder of orivon-site in the site folder as orivon-gate/ (the site template does all of it); "gate": "off" in orivon.json says you want none')
    expect(words.pagesNoVisitorMore(1)).toBe('and 1 more page with no visitor page')
    expect(words.pagesNoVisitorMore(4)).toBe('and 4 more pages with no visitor page')
    expect(words.reachVisitorFileMissing('orivon-gate/gate.css')).toBe('loads the visitor page, whose seven files are copied together from the gate/ folder of orivon-site, and orivon-gate/gate.css is not in the site folder: copy it again from there')
    expect(words.doctorVisitorSame('site/orivon-gate')).toBe('site/orivon-gate/ holds the SDK\'s own copy of its seven files')
    expect(words.doctorVisitorDiffers('site/orivon-gate', ['gate.js'], [], false)).toBe('site/orivon-gate/: gate.js differs from the SDK\'s own copy: copy the seven files again from the gate/ folder of orivon-site')
    expect(words.doctorVisitorDiffers('dist/orivon-gate', ['core.js', 'gate.js', 'gate.css'], ['noscript.html'], true)).toBe('dist/orivon-gate/: core.js, gate.js and gate.css differ from the SDK\'s own copy and noscript.html is missing: run orivon-sdk build again')
    expect(words.initVisitorCopied('public/orivon-gate')).toBe('copied the visitor page\'s seven files into public/orivon-gate/')
    expect(words.initVisitorTags('public', '<tags>')).toEqual([
      'add these two tags to the <head> of each page of public/, ahead of its first script or style sheet, and the text of public/orivon-gate/noscript.html first in its <body> (init edits no page):',
      '  <tags>',
      'a page in a folder takes one ../ before orivon-gate for each folder; orivon-sdk check names each page that has none of it, and "gate": "off" in orivon.json says you want none'
    ])
    expect(words.initBuildLine('vite build', 'dist')).toBe('build: vite build writes dist')
    expect(words.initBuildLine('npm run build', 'dist', { name: 'build', runs: 'vite build' })).toBe('build: npm run build writes dist (your package.json script "build", which runs vite build)')
    expect(words.initDevLine('pnpm run dev', 'http://localhost:5173', { name: 'dev', runs: 'vite' })).toBe('start: pnpm run dev serves http://localhost:5173 (your package.json script "dev", which runs vite)')
    expect(words.initVisitorTaken).toBe('has other content than the visitor page, which init copies into a folder of this name in the site and never over a file of yours: rename this folder, then run init again')
  })
})

describe('the sentences preview prints', () => {
  it('words the first lines, the line of a request and the problems as they always read', () => {
    expect(words.previewServing('dist', 'http://127.0.0.1:4781', 'Orivon at e45fe72ce (no release)')).toBe('Serving dist at http://127.0.0.1:4781 the way Orivon at e45fe72ce (no release) answers an installed site')
    expect(words.previewOpen).toBe('Open that address in Orivon. Ctrl+C stops it.')
    expect(words.previewNot).toBe('It answers paths and nothing more: it does not pin a copy of the site, run an update, or send the policy header that Orivon adds itself to a loopback address that holds a grant.')
    expect(words.previewRequest('GET', '/about/', 200, 'about/index.html')).toBe('GET /about/  200  about/index.html')
    expect(words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute)).toBe('GET /inbox/42  200  index.html (the entry: no file at this path)')
    expect(words.previewRequest('GET', '/', 200, 'index.html', words.previewWhyRoot)).toBe('GET /  200  index.html (the entry)')
    expect(words.previewRequest('GET', '/', 302, 'app/index.html', words.previewWhyMoved)).toBe('GET /  302  app/index.html (the entry is in a folder: the address moves there)')
    expect(words.previewRequest('GET', '/about/', 200, 'about/index.html', words.previewWhyFolder)).toBe('GET /about/  200  about/index.html (the folder\'s own index.html)')
    expect(words.previewRequest('GET', '/about', 302, 'about/index.html', words.previewWhyFolderMoved)).toBe('GET /about  302  about/index.html (a folder: the address moves to the one with a closing slash)')
    expect(words.previewRequest('GET', '/missing.js', 404)).toBe('GET /missing.js  404')
    expect(words.previewRequest('POST', '/', 405)).toBe('POST /  405')
    expect(words.previewRequest('GET', '/a\u0000\u00e9b', 404)).toBe('GET /a<U+0000><U+00E9>b  404')
    expect(words.previewRequest('GET', `/${'a'.repeat(120)}`, 404)).toBe(`GET /${'a'.repeat(99)}...(121 chars)  404`)
    expect(words.previewRelativeFiles('assets/app.js')).toBe('note: the file asked for is not in the site, but assets/app.js is. A page answered at an address of more than one part (a route such as /inbox/42) that writes its own files relative to itself asks for them below that address, where the site holds none, and shows nothing. Write the page\'s own files from the root (/assets/app.js); docs/site-routing.md says more')
    expect(words.previewRelativeBuilt('index.inline.0123456789ab.js')).toBe('note: the file asked for is not in the site, but index.inline.0123456789ab.js is, and build wrote it: build writes its files relative to the page when the page\'s own scripts and style sheets are relative or it loads none. A page answered at an address of more than one part (a route such as /inbox/42) asks for a relative file below that address, where the site holds none, and shows nothing. With the page\'s own files written from the root, or <base href="/"> as the first thing in <head>, build writes its files from the root; docs/site-routing.md says more')
    expect(words.previewPortInUse(4781)).toBe('port 4781 on 127.0.0.1 is in use, so nothing was started: stop what holds it, or give another with --port (Orivon keeps a site\'s grant for its address, so a changed port asks again)')
    expect(words.previewPortInvalid('80')).toBe('--port is "80", which is not a whole number from 1024 to 65535')
    expect(words.previewListenFailed(4781, 'EACCES')).toBe('cannot listen on 127.0.0.1:4781: EACCES')
    expect(words.previewDenied('not in the pinned asset set')).toBe('Orivon: not in the pinned asset set')
    expect(words.previewGone).toBe('the file is no longer in the site folder')
    expect(words.previewLinked).toBe('the file is now a symbolic link, which the folder held none of when it was read')
    expect(words.previewOutside).toBe('the file is no longer inside the site folder')
  })
})
