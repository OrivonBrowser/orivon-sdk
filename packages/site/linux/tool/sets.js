// The sets of prebuilt libraries a developer adds. Each is one archive: what its recipes install over the sets it needs.
// `components` are the sources in it, each with its licence; `recipe` names the file of libs/ that pins the source.
const lgpl = 'LGPL-2.1-or-later'
/** @param {string} recipe @param {string} licence @param {string} [notice] the source file that states it, where no licence file does */
const c = (recipe, licence, notice) => ({ recipe, licence, notice })

export const SETS = {
  base: {
    about: 'Wayland, GLib, Cairo, Pango and what they stand on: what a plain Wayland program needs, and the toolkits',
    kinds: ['fork', 'eh'], needs: [], data: ['share/glib-2.0/schemas', 'share/icons', 'share/mime', 'share/X11/xkb'],
    components: [
      c('zlib', 'Zlib'), c('expat', 'MIT'), c('libpng', 'libpng-2.0'), c('libjpeg-turbo', 'IJG AND BSD-3-Clause AND Zlib'),
      c('pcre2', 'BSD-3-Clause'), c('glib', lgpl), c('dbus', 'AFL-2.1 OR GPL-2.0-or-later'), c('wayland', 'MIT'),
      c('wayland-protocols', 'MIT'), c('xkeyboard-config', 'MIT'), c('xkbcommon', 'MIT'), c('freetype', 'FTL OR GPL-2.0-only'),
      c('pixman', 'MIT'), c('fontconfig', 'MIT'), c('fribidi', lgpl), c('harfbuzz', 'MIT'), c('cairo', 'LGPL-2.1-only OR MPL-1.1'),
      c('pango', 'LGPL-2.0-or-later'), c('tiff', 'libtiff'), c('libwebp', 'BSD-3-Clause'), c('gdk-pixbuf', lgpl),
      c('graphene', 'MIT'), c('libepoxy', 'MIT'), c('libxml2', 'MIT'), c('atk', 'LGPL-2.1-or-later'),
      c('sqlite', 'blessing (public domain)', 'sqlite3.c'), c('utf8proc', 'MIT'), c('hunspell', 'LGPL-2.1-or-later OR MPL-1.1'), c('libdecor', 'MIT'),
      c('shared-mime-info', 'GPL-2.0-or-later (data)'), c('hicolor-icon-theme', 'GPL-2.0-or-later (data)'),
      c('adwaita-icon-theme', 'LGPL-3.0-only OR CC-BY-SA-3.0 (data)'), c('gsettings-desktop-schemas', 'LGPL-2.1-or-later')
    ]
  },
  gl: {
    about: 'libEGL, libGLESv2 and libwayland-egl over the display', kinds: ['fork', 'eh'], needs: ['base'], data: [],
    components: []
  },
  libgl: {
    about: 'libGL (OpenGL 2.1 by gl4es, with EGL), GLU and GLUT (freeglut), for programs that draw with desktop OpenGL', kinds: ['fork', 'eh'], needs: ['base', 'gl'], data: [],
    components: [c('gl4es', 'MIT'), c('glu', 'SGI-B-2.0 AND MIT', 'src/libutil/project.c'), c('freeglut', 'MIT')]
  },
  vulkan: {
    about: 'libvulkan and its headers, over the display', kinds: ['fork', 'eh'], needs: ['base'], data: [],
    components: [c('vulkan-headers', 'Apache-2.0 OR MIT')]
  },
  icu: {
    about: 'ICU: characters, locales, collation, dates and numbers, with its data linked into the program', kinds: ['fork', 'eh'], needs: ['base'], data: [],
    components: [c('icu', 'Unicode-3.0')]
  },
  x11: {
    about: 'libX11, libxcb, the X toolkit, Athena and Motif widgets; the X server that runs their programs comes with the package', kinds: ['fork'], needs: ['base'], data: ['share/X11/locale'],
    components: ['xorgproto', 'xtrans', 'xcb-proto', 'libXau', 'libXdmcp', 'libxcb', 'libX11', 'libXext', 'libXrender', 'libXfixes', 'libXdamage', 'libXcomposite', 'libXrandr', 'libXi', 'libXcursor', 'libXinerama', 'libXft', 'libICE', 'libSM', 'libXt', 'libXmu', 'libXpm', 'libXaw', 'libxkbfile', 'libfontenc', 'libXfont2', 'libXtst', 'libmd', 'xbitmaps', 'xcb-util', 'xcb-util-renderutil', 'xcb-util-image', 'xcb-util-keysyms', 'xcb-util-wm', 'xcb-util-cursor', 'libxcvt', 'libdrm', 'libxshmfence', 'ncurses', 'xkbcomp', 'xwayland'].map((name) => c(name, 'MIT and X11 (the texts beside this file)', { 'xcb-util-keysyms': 'keysyms/keysyms.c', libdrm: 'xf86drm.h' }[name]))
      .concat(c('motif', 'LGPL-2.1-or-later'))
  },
  sdl3: {
    about: 'SDL 3 with Wayland video, OpenGL ES (and desktop OpenGL with libgl) and PulseAudio sound', kinds: ['fork'], needs: ['base', 'gl'], data: [],
    components: [c('sdl3', 'Zlib'), c('pulse', 'LGPL-2.1-or-later (libpulse, alsa-lib and libsndfile)')]
  },
  gtk4: {
    about: 'GTK 4 with the Wayland backend, drawing with Cairo or OpenGL ES', kinds: ['fork'], needs: ['base', 'gl'],
    data: ['share/glib-2.0/schemas', 'share/icons', 'share/mime'],
    components: [c('gtk4', lgpl), c('librsvg', `${lgpl}; its Rust crates have licences of their own, among them MPL-2.0 (share/licenses/librsvg/)`)],
    // The .pc file GTK writes names no private requirement, and a static program needs them all on its link line.
    privately: { 'gtk4.pc': ['Requires.private: pixbufloader-svg wayland-client wayland-egl egl glesv2 epoxy xkbcommon libpng16 libtiff-4 libjpeg fontconfig freetype2 harfbuzz harfbuzz-subset pangoft2 cairo-script-interpreter gmodule-2.0', 'Libs.private: -lm'] }
  },
  sdl2: {
    about: 'SDL 2 with Wayland video, OpenGL ES (and desktop OpenGL with libgl) and PulseAudio sound', kinds: ['fork'], needs: ['base', 'gl'], data: [],
    components: [c('sdl2', 'Zlib'), c('sdl2-image', 'Zlib'), c('sdl2-ttf', 'Zlib'), c('sdl2-mixer', 'Zlib'), c('sdl2-net', 'Zlib'), c('pulse', 'LGPL-2.1-or-later (libpulse, alsa-lib and libsndfile)')]
  },
  gtk3: {
    about: 'GTK 3 with the Wayland backend', kinds: ['fork'], needs: ['base', 'gl'],
    data: ['share/glib-2.0/schemas', 'share/icons', 'share/mime'],
    components: [c('gtk3', lgpl), c('librsvg', `${lgpl}; its Rust crates have licences of their own, among them MPL-2.0 (share/licenses/librsvg/)`)]
  },
  qt6: {
    about: 'Qt 6 (Core, Gui, Widgets, Qt Quick, Controls, SQL with SQLite, SVG, Network with TLS and the Wayland platform), with the moc, rcc and uic of this computer (linux-x64)',
    kinds: ['eh'], needs: ['base', 'gl'], data: [],
    components: [c('qtbase', 'LGPL-3.0-only'), c('qtdeclarative', 'LGPL-3.0-only'), c('qtsvg', 'LGPL-3.0-only'), c('qtimageformats', 'LGPL-3.0-only'), c('libwebp', 'BSD-3-Clause'), c('qtshadertools', 'GPL-3.0-only (qsb, run while building)'), c('qtwayland', 'LGPL-3.0-only'), c('qttools', 'GPL-3.0-only (lrelease, run while building)'), c('openssl', 'Apache-2.0')]
  }
}

/** By the name a build asks for, pkg-config's or CMake's, the set that holds it. */
export const PROVIDES = {
  'gtk4': 'gtk4', 'gtk+-3.0': 'gtk3', 'gtk+-wayland-3.0': 'gtk3', 'gdk-3.0': 'gtk3', 'gtk+-unix-print-3.0': 'gtk3', sdl2: 'sdl2', SDL2: 'sdl2', SDL2_image: 'sdl2', SDL2_ttf: 'sdl2', SDL2_mixer: 'sdl2', SDL2_net: 'sdl2', sdl3: 'sdl3', SDL3: 'sdl3', alsa: 'sdl3', libpulse: 'sdl3', 'libpulse-simple': 'sdl3',
  Qt6: 'qt6', Qt6Widgets: 'qt6', Qt6Core: 'qt6', Qt6Gui: 'qt6', Qt6Qml: 'qt6', Qt6Quick: 'qt6', Qt6Svg: 'qt6', egl: 'gl', glesv2: 'gl', 'wayland-egl': 'gl', OpenGL: 'libgl', gl: 'libgl', glut: 'libgl', GLUT: 'libgl', glu: 'libgl', GLU: 'libgl', vulkan: 'vulkan', Vulkan: 'vulkan', x11: 'x11', X11: 'x11', xcb: 'x11', xt: 'x11', xaw7: 'x11', xmu: 'x11', xext: 'x11', xpm: 'x11', xft: 'x11', xrender: 'x11', xrandr: 'x11', xi: 'x11', xinerama: 'x11', xcursor: 'x11', xfixes: 'x11', sm: 'x11', ice: 'x11', Xm: 'x11',
  sqlite3: 'base', SQLite3: 'base', hunspell: 'base', libutf8proc: 'base', 'libdecor-0': 'base', 'icu-uc': 'icu', 'icu-i18n': 'icu', 'icu-io': 'icu', ICU: 'icu',
  'wayland-client': 'base', 'glib-2.0': 'base', 'gio-2.0': 'base', cairo: 'base', pango: 'base', pangocairo: 'base', 'dbus-1': 'base', zlib: 'base', libpng: 'base', libjpeg: 'base', libturbojpeg: 'base'
}

/** The sets `names` stand on, in the order they are unpacked. */
export function withNeeds (names) {
  const order = []
  const add = (name) => {
    const set = SETS[name]
    if (set === undefined) throw new Error(`there is no set "${name}": ${Object.keys(SETS).join(', ')}`)
    set.needs.forEach(add)
    if (!order.includes(name)) order.push(name)
  }
  names.forEach(add)
  return order
}

export const archiveName = (set, kind) => `orivon-linux-libs-${set}-${kind}.tar.xz`
