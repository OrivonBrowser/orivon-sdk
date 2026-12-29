// The programs that are not templates, each laid out as a developer's project: its released source, pinned by SHA-256,
// and the `linux` block that builds it from the released kit and library sets alone.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LINUX = fileURLToPath(new URL('../../', import.meta.url))
const ubuntu = (name, version) => `http://archive.ubuntu.com/ubuntu/pool/universe/${name[0]}/${name}/${name}_${version}.orig.tar.gz`
const khronos = 'vulkan-sdk-1.3.275.0'

const SOURCES = {
  foot: { url: ubuntu('foot', '1.16.2'), sha256: '7a83df6705e1d5ea4b2eaef667b0137cbabb178d713900882425e427b1587fb2' },
  fcft: { url: ubuntu('fcft', '3.1.8'), sha256: '9a1e62394ddc3694d460d43574bc401543feea9659639069a508368edf18c825' },
  tllist: { url: ubuntu('tllist', '1.1.0'), sha256: '85d33ecfa67b47ddf9586fda37b74d6f09c5b630275efdda6ab9d044e5da0ac2' },
  xterm: { url: ubuntu('xterm', '390'), sha256: '75117c3cc5174a09c425ef106e69404d72f5ef05e03a5da00aaf15792d6f9c0f' },
  vkcube: { url: `https://codeload.github.com/KhronosGroup/Vulkan-Tools/tar.gz/refs/tags/${khronos}`, sha256: 'a1c876a6c2882e365141942641a38e0a7bfa6684a7dcedbb0066a20c06625bd0' },
  volk: { url: `https://codeload.github.com/zeux/volk/tar.gz/refs/tags/${khronos}`, sha256: 'b68d24e139190e49e5eafd72894f6e85c80472b8745bddc6ef91d6bf339df813' }
}

/** An archive's bytes, asked for again where the server drops the line. */
async function download (url, tries = 5) {
  for (let tried = 1; ; tried++) {
    try {
      const answer = await fetch(url, { signal: AbortSignal.timeout(600_000) })
      if (!answer.ok) throw new Error(`the server answered ${answer.status}`)
      return Buffer.from(await answer.arrayBuffer())
    } catch (error) {
      if (tried >= tries) throw new Error(`${url}: ${error.cause?.message ?? error.message}`, { cause: error })
      await new Promise((resolve) => { setTimeout(resolve, tried * 3000) })
    }
  }
}

/** The release `name`, checked, unpacked into `into`. */
async function unpack (name, into, downloads) {
  const { url, sha256 } = SOURCES[name]
  const bytes = await download(url)
  const found = createHash('sha256').update(bytes).digest('hex')
  if (found !== sha256) throw new Error(`${url} is not the pinned archive: ${found}`)
  mkdirSync(downloads, { recursive: true })
  writeFileSync(join(downloads, `${name}.tar.gz`), bytes)
  mkdirSync(into, { recursive: true })
  execFileSync('tar', ['xzf', join(downloads, `${name}.tar.gz`), '--strip-components=1', '-C', into])
}

const project = (dir, name, linux) => {
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name, version: '1.0.0', private: true, type: 'module' }, null, 2)}\n`)
  writeFileSync(join(dir, 'orivon.json'), `${JSON.stringify({ linux }, null, 2)}\n`)
}
const SHELL = { SHELL: '/bin/sh', LANG: 'C.UTF-8' }

export const PROJECTS = {
  /** A Meson project: foot, with the two libraries of its own as Meson subprojects. */
  async foot ({ dir, downloads }) {
    await unpack('foot', dir, downloads)
    for (const name of ['fcft', 'tllist']) await unpack(name, join(dir, 'subprojects', name), downloads)
    const configure = ['-Ddocs=disabled', '-Dterminfo=disabled', '-Dutmp-backend=none', '-Dthemes=false', '-Dtests=false', '-Dwerror=false',
      '-Dgrapheme-clustering=disabled', '-Dfcft:docs=disabled', '-Dfcft:grapheme-shaping=disabled', '-Dfcft:run-shaping=disabled']
    project(dir, 'foot', { env: SHELL, build: { libs: ['base'], kind: 'fork', program: 'foot', configure } })
  },

  /** A configure script: xterm over the X sets, with the one patch the SDK's own recipe applies. */
  async xterm ({ dir, downloads, sdk }) {
    await unpack('xterm', dir, downloads)
    const patches = join(LINUX, 'libs/patches/xterm')
    for (const name of readdirSync(patches)) execFileSync('patch', ['-s', '-p1', '-d', dir, '-i', join(patches, name)])
    // It relinks once for each library to see whether it is needed, which takes minutes with fork().
    writeFileSync(join(dir, 'plink.sh'), '#!/bin/sh\nexec "$@"\n')
    sdk(['linux', 'libs', 'add', 'x11', '--kind', 'fork'])
    const libs = sdk(['linux', 'pkg-config', '--libs', 'xaw7', 'xmu', 'xft', 'fontconfig', 'xinerama', 'xpm', 'tinfow'], { ORIVON_BUILD: 'fork' }).trim()
    const configure = ['CPPFLAGS=-DHAVE_GRANTPT_PTY_ISATTY=1 -D_POSIX_SOURCE -D_GNU_SOURCE', `LIBS=${libs}`, '--enable-wide-chars', '--enable-256-color',
      '--disable-setuid', '--disable-setgid', '--without-utempter', '--enable-freetype', '--with-terminal-type=xterm-256color',
      '--with-app-defaults=/orivon/app/share/X11/app-defaults']
    // The X server of a site has no `misc-fixed` font, which xterm asks for by default: the server's own `fixed` is named.
    project(dir, 'xterm', { args: ['-fn', 'fixed'], env: SHELL, build: { libs: ['x11'], kind: 'fork', program: 'xterm', configure } })
  },

  /** A Makefile: vkcube of Vulkan-Tools with volk, which opens libvulkan.so.1 as on Linux. */
  async vkcube ({ dir, downloads }) {
    await unpack('vkcube', dir, downloads)
    await unpack('volk', join(dir, 'volk'), downloads)
    copyFileSync(join(LINUX, 'programs/linked/vulkan-dlopen.c'), join(dir, 'vulkan-dlopen.c'))
    copyFileSync(fileURLToPath(new URL('./vkcube/Makefile', import.meta.url)), join(dir, 'Makefile'))
    // The release's own CMake project is not what is built here, and would be taken before the Makefile.
    rmSync(join(dir, 'CMakeLists.txt'))
    project(dir, 'vkcube', { args: ['--suppress_popups'], build: { libs: ['vulkan'], kind: 'fork', program: 'vkcube' } })
  }
}
