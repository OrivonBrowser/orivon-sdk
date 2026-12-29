// Which pkg-config names a header belongs to, and how a program writes it.
const under = {
  EGL: 'egl', KHR: 'egl', GLES2: 'glesv2', GLES3: 'glesv2', GL: 'gl', SDL3: 'sdl3', alsa: 'alsa', 'at-spi-2.0': 'atspi-2',
  'at-spi2-atk': 'atk-bridge-2.0', 'atk-1.0': 'atk', cairo: 'cairo cairo-gobject cairo-script-interpreter', 'dbus-1.0': 'dbus-1', epoxy: 'epoxy',
  fontconfig: 'fontconfig', freetype2: 'freetype2', fribidi: 'fribidi', 'gail-3.0': 'gail-3.0', 'gdk-pixbuf-2.0': 'gdk-pixbuf-2.0',
  'gio-unix-2.0': 'gio-unix-2.0', 'glib-2.0': 'glib-2.0 gobject-2.0 gio-2.0 gmodule-2.0 girepository-2.0 gio-unix-2.0', 'graphene-1.0': 'graphene-gobject-1.0',
  'gsettings-desktop-schemas': 'gsettings-desktop-schemas glib-2.0', 'gtk-3.0': 'gtk+-3.0 gtk+-unix-print-3.0 gtk+-wayland-3.0', 'gtk-4.0': 'gtk4 gtk4-unix-print gtk4-wayland',
  harfbuzz: 'harfbuzz harfbuzz-gobject harfbuzz-subset', libdrm: 'libdrm', 'libxml2': 'libxml-2.0', 'pango-1.0': 'pango pangocairo pangoft2 pangofc pangoot',
  'pixman-1': 'pixman-1', pulse: 'libpulse libpulse-simple', webp: 'libwebp libwebpdemux libwebpmux libwebpdecoder libsharpyuv',
  X11: 'x11 xt xaw7 xmu xpm xext xrender xi xrandr xinerama xcursor xfixes xdamage xcomposite xtst sm ice xft x11-xcb xkbfile xfont2 xau xdmcp xproto',
  Xm: 'x11 xt xext', xcb: 'xcb xcb-aux xcb-atom xcb-event xcb-ewmh xcb-icccm xcb-image xcb-keysyms xcb-renderutil xcb-cursor xcb-util xcb-shm xcb-render xcb-xkb xcb-xinput',
  xkbcommon: 'xkbcommon xkbcommon-x11', vulkan: 'vulkan', vk_video: 'vulkan', 'libpng16': 'libpng16', libxcvt: 'libxcvt'
}
const top = [
  [/^wayland-egl/, 'wayland-egl egl'], [/^wayland-cursor/, 'wayland-cursor'], [/^wayland-server/, 'wayland-server'], [/^wayland-/, 'wayland-client'],
  [/^png/, 'libpng'], [/^j(config|error|morecfg|peglib)/, 'libjpeg'], [/^tiff/, 'libtiff-4'], [/^(zlib|zconf)/, 'zlib'], [/^expat/, 'expat'],
  [/^pcre2posix/, 'libpcre2-posix'], [/^pcre2/, 'libpcre2-8'], [/^sndfile/, 'sndfile'], [/^asoundlib/, 'alsa'], [/^xf86drm|^libsync/, 'libdrm'],
  [/^(curses|ncurses|term|termcap|unctrl|eti|form|menu|panel)/, 'ncursesw formw menuw panelw'], [/^md[245]|^ripemd|^rmd160|^sha/, 'libmd'], [/^sys\//, 'libmd']
]

export function owners (h) {
  const slash = h.indexOf('/')
  const dir = slash < 0 ? '' : h.slice(0, slash)
  if (dir === 'SDL2') {
    const add = /^SDL2\/SDL_(image|mixer|ttf|net)\.h$/.exec(h)
    return { pcs: add ? ['sdl2', `SDL2_${add[1]}`] : ['sdl2'], inc: h.slice(5) }
  }
  if (under[dir]) {
    // Where the .pc adds the folder itself to the include path, a program writes the header without it.
    const bare = ['atk-1.0', 'gdk-pixbuf-2.0', 'gio-unix-2.0', 'glib-2.0', 'graphene-1.0', 'gtk-3.0', 'gtk-4.0', 'pango-1.0', 'at-spi-2.0', 'at-spi2-atk', 'gail-3.0', 'gsettings-desktop-schemas', 'libxml2', 'dbus-1.0', 'pixman-1', 'freetype2', 'libpng16'].includes(dir)
    let inc = bare ? h.slice(slash + 1) : h
    if (dir === 'fribidi' || dir === 'cairo' || dir === 'harfbuzz') inc = h.slice(slash + 1)
    const pcs = under[dir].split(' ')
    if (/^GL\/(glut|freeglut)/.test(h)) return { pcs: ['glut'], inc }
    if (/^GL\/glu/.test(h)) return { pcs: ['glu'], inc }
    return { pcs, inc }
  }
  const hit = top.find(([re]) => re.test(h))
  return { pcs: hit ? hit[1].split(' ') : [], inc: h, extra: /^jerror|^jpeglib|^jmorecfg/.test(h) ? ['<stdio.h>'] : [] }
}
